import mongoose from 'mongoose';
import Payment from '../models/Payment.model.js';
import Booking, { IBooking } from '../models/Booking.model.js';
import Reservation from '../models/Reservation.model.js';
import { bookingService } from './booking.service.js';
import Coupon from '../models/Coupon.model.js';
import User from '../models/User.model.js';
import WalletTransaction from '../models/WalletTransaction.model.js';
import { stripeService, ISavedCard } from './stripe.service.js';
import { calendarService } from './calendar.service.js';
import { notifyWalletTopUp } from './notification.service.js';
import { AppError } from '../utils/AppError.js';
import logger from '../utils/logger.js';

export const paymentService = {
  async createPaymentIntent(
    patientId: string,
    id: string,
    saveCard?: boolean
  ): Promise<{ clientSecret: string | null; paymentId: string; walletAmountUsed: number; stripeAmount: number; booking?: IBooking | null }> {
    const reservation = await Reservation.findById(id);

    if (reservation) {
      // 1. Process slot reservation checkout flow
      if (reservation.userId.toString() !== patientId) {
        throw new AppError('Forbidden: Reservation does not belong to you', 403);
      }

      if (reservation.status !== 'ACTIVE') {
        throw new AppError(`Reservation is not ACTIVE (current status: ${reservation.status})`, 400);
      }

      if (Date.now() > reservation.expiresAt.getTime() + 5 * 60 * 1000) {
        reservation.status = 'EXPIRED';
        await reservation.save();
        throw new AppError('Reservation has expired. Please select the slot again.', 400);
      }

      const stripeAmount = reservation.finalAmount - reservation.walletAmountUsed;

      if (stripeAmount === 0 || reservation.finalAmount === 0) {
        const existingBypassPayment = await Payment.findOne({
          reservationId: id,
          stripePaymentIntentId: 'bypass_zero_amount',
        });
        if (existingBypassPayment) {
          return {
            clientSecret: null,
            paymentId: existingBypassPayment._id.toString(),
            walletAmountUsed: reservation.walletAmountUsed,
            stripeAmount: 0,
          };
        }

        const payment = new Payment({
          bookingId: null,
          reservationId: reservation._id,
          patientId: reservation.userId,
          amount: 0,
          currency: 'usd',
          method: 'stripe',
          stripePaymentIntentId: 'bypass_zero_amount',
          status: 'succeeded',
          paidAt: new Date(),
        });
        await payment.save();

        const booking = await bookingService.completeReservation(id, payment._id.toString());

        return { clientSecret: null, paymentId: payment._id.toString(), walletAmountUsed: reservation.walletAmountUsed, stripeAmount: 0, booking };
      }

      const existingPayment = await Payment.findOne({ reservationId: id });
      if (existingPayment) {
        if (existingPayment.status === 'succeeded') {
          throw new AppError('Payment already completed for this booking', 400);
        }

        try {
          const stripeIntent = await stripeService.retrievePaymentIntent(
            existingPayment.stripePaymentIntentId
          );

          const patientUser = await User.findById(patientId);
          if (patientUser) {
            const customerId = await stripeService.getOrCreateCustomer(patientId, patientUser.email, patientUser.name);
            await stripeService.updatePaymentIntent(existingPayment.stripePaymentIntentId, {
              customer: customerId,
              setup_future_usage: saveCard ? 'off_session' : undefined,
            });
          }
          
          if (!reservation.paymentIntentId) {
            reservation.paymentIntentId = existingPayment.stripePaymentIntentId;
            reservation.clientSecret = stripeIntent.client_secret;
            await reservation.save();
          }

          return {
            clientSecret: stripeIntent.client_secret,
            paymentId: existingPayment._id.toString(),
            walletAmountUsed: reservation.walletAmountUsed,
            stripeAmount,
          };
        } catch (err) {
          logger.warn('Failed to retrieve existing Stripe PaymentIntent. Creating new one...');
        }
      }

      const amountInCents = Math.round(stripeAmount * 100);
      let intent;
      try {
        const patientUser = await User.findById(patientId);
        let customerId: string | undefined;
        if (patientUser) {
          customerId = await stripeService.getOrCreateCustomer(patientId, patientUser.email, patientUser.name);
        }

        intent = await stripeService.createPaymentIntent(
          amountInCents,
          'usd',
          reservation._id.toString(),
          `reservation_${id}`,
          undefined,
          customerId,
          saveCard
        );
      } catch (err) {
        reservation.status = 'CANCELLED';
        await reservation.save();
        throw err;
      }

      reservation.paymentIntentId = intent.id;
      reservation.clientSecret = intent.client_secret;
      await reservation.save();

      let paymentDoc;
      if (existingPayment) {
        existingPayment.stripePaymentIntentId = intent.id;
        existingPayment.status = 'pending';
        paymentDoc = await existingPayment.save();
      } else {
        paymentDoc = new Payment({
          reservationId: reservation._id,
          patientId: reservation.userId,
          amount: stripeAmount,
          currency: 'usd',
          method: 'stripe',
          stripePaymentIntentId: intent.id,
          status: 'pending',
        });
        await paymentDoc.save();
      }

      return {
        clientSecret: intent.client_secret,
        paymentId: paymentDoc._id.toString(),
        walletAmountUsed: reservation.walletAmountUsed,
        stripeAmount,
      };
    } else {
      // 2. Process standard direct booking flow (lab visits)
      const booking = await Booking.findById(id);
      if (!booking) {
        throw new AppError('Booking or Reservation not found with given ID', 404);
      }

      if (booking.patientId.toString() !== patientId) {
        throw new AppError('Forbidden: Booking does not belong to you', 403);
      }

      if (booking.status !== 'pending_payment') {
        throw new AppError('Booking is not in pending_payment status', 400);
      }

      const patient = await User.findById(patientId);
      if (!patient) {
        throw new AppError('Patient not found', 404);
      }

      const alreadyAppliedWallet = booking.walletAmountUsed > 0;
      const walletCover = alreadyAppliedWallet
        ? booking.walletAmountUsed
        : Math.min(patient.walletBalance, booking.finalAmount);
      const stripeAmount = booking.finalAmount - walletCover;

      if (stripeAmount === 0 || booking.finalAmount === 0) {
        const existingBypassPayment = await Payment.findOne({
          bookingId: id,
          stripePaymentIntentId: 'bypass_zero_amount',
        });
        if (existingBypassPayment) {
          return {
            clientSecret: null,
            paymentId: existingBypassPayment._id.toString(),
            walletAmountUsed: booking.walletAmountUsed,
            stripeAmount: 0,
          };
        }

        if (!alreadyAppliedWallet && walletCover > 0) {
          await paymentService.deductWallet(patient, walletCover, booking);
        }

        const payment = new Payment({
          bookingId: booking._id,
          patientId: booking.patientId,
          amount: 0,
          currency: 'usd',
          method: 'stripe',
          stripePaymentIntentId: 'bypass_zero_amount',
          status: 'succeeded',
          paidAt: new Date(),
        });
        await payment.save();

        if (booking.status === 'pending_payment') {
          booking.status = 'scheduled';
          await booking.save();
        }

        if (booking.couponId) {
          const coupon = await Coupon.findById(booking.couponId);
          if (coupon) {
            coupon.usedCount += 1;
            await coupon.save();
          }
        }

        try {
          await bookingService.syncBookingToCalendar(booking);
        } catch (err) {
          logger.error('Failed to sync to Google Calendar on zero payment:', err);
        }

        return { clientSecret: null, paymentId: payment._id.toString(), walletAmountUsed: walletCover, stripeAmount: 0, booking };
      }

      const existingPayment = await Payment.findOne({ bookingId: id });
      if (existingPayment) {
        if (existingPayment.status === 'succeeded') {
          throw new AppError('Payment already completed for this booking', 400);
        }

        try {
          const stripeIntent = await stripeService.retrievePaymentIntent(
            existingPayment.stripePaymentIntentId
          );

          if (patient) {
            const customerId = await stripeService.getOrCreateCustomer(patient._id.toString(), patient.email, patient.name);
            await stripeService.updatePaymentIntent(existingPayment.stripePaymentIntentId, {
              customer: customerId,
              setup_future_usage: saveCard ? 'off_session' : undefined,
            });
          }

          return {
            clientSecret: stripeIntent.client_secret,
            paymentId: existingPayment._id.toString(),
            walletAmountUsed: booking.walletAmountUsed,
            stripeAmount,
          };
        } catch (err) {
          logger.warn('Failed to retrieve existing Stripe PaymentIntent. Creating new one...');
        }
      }

      if (!alreadyAppliedWallet && walletCover > 0) {
        await paymentService.deductWallet(patient, walletCover, booking);
      }

      const amountInCents = Math.round(stripeAmount * 100);
      let customerId: string | undefined;
      if (patient) {
        customerId = await stripeService.getOrCreateCustomer(patient._id.toString(), patient.email, patient.name);
      }

      const intent = await stripeService.createPaymentIntent(
        amountInCents,
        'usd',
        booking._id.toString(),
        `booking_${id}`,
        undefined,
        customerId,
        saveCard
      );

      let paymentDoc;
      if (existingPayment) {
        existingPayment.stripePaymentIntentId = intent.id;
        existingPayment.status = 'pending';
        paymentDoc = await existingPayment.save();
      } else {
        paymentDoc = new Payment({
          bookingId: booking._id,
          patientId: booking.patientId,
          amount: stripeAmount,
          currency: 'usd',
          method: 'stripe',
          stripePaymentIntentId: intent.id,
          status: 'pending',
        });
        await paymentDoc.save();
      }

      return {
        clientSecret: intent.client_secret,
        paymentId: paymentDoc._id.toString(),
        walletAmountUsed: alreadyAppliedWallet ? booking.walletAmountUsed : walletCover,
        stripeAmount,
      };
    }
  },

  async deductWallet(patient: any, amount: number, booking: IBooking): Promise<void> {
    if (amount <= 0) return;

    await User.findByIdAndUpdate(
      patient._id,
      { $inc: { walletBalance: -amount } },
      { returnDocument: 'after' }
    );

    booking.walletAmountUsed = amount;
    await booking.save();

    const txn = new WalletTransaction({
      userId: patient._id,
      type: 'debit',
      amount,
      reason: 'booking_payment',
      bookingId: booking._id,
      note: `Wallet deducted for booking ${booking._id.toString()}`,
    });
    await txn.save();
  },

  async creditWalletOnCancellation(booking: IBooking, customRefundAmount?: number): Promise<void> {
    const refundAmount = typeof customRefundAmount === 'number' ? customRefundAmount : booking.finalAmount;
    if (refundAmount <= 0) return;

    await User.findByIdAndUpdate(
      booking.patientId,
      { $inc: { walletBalance: refundAmount } },
      { returnDocument: 'after' }
    );

    const txn = new WalletTransaction({
      userId: booking.patientId,
      type: 'credit',
      amount: refundAmount,
      reason: 'cancellation_refund',
      bookingId: booking._id,
      note: `Wallet credited for cancellation of booking ${booking._id.toString()}. Refund amount: $${refundAmount.toFixed(2)} (original cost: $${booking.finalAmount.toFixed(2)})`,
    });
    await txn.save();
  },

  async confirmPayment(patientId: string, paymentIntentId: string): Promise<IBooking> {
    logger.info(`[Confirm Endpoint] confirmPayment request received for Intent: ${paymentIntentId}`);
    const payment = await Payment.findOne({ stripePaymentIntentId: paymentIntentId });
    if (!payment) {
      throw new AppError('Payment record not found', 404);
    }

    if (payment.patientId.toString() !== patientId) {
      throw new AppError('Forbidden: Payment does not belong to you', 403);
    }

    await paymentService.processSuccessfulPayment(paymentIntentId, 'confirm_api');

    // Retry lookup to handle concurrent transaction commit delays (Read Committed isolation)
    let updatedBooking = null;
    const maxRetries = 6;
    const delayMs = 500;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const freshPayment = await Payment.findById(payment._id);
      const bookingId = freshPayment?.bookingId || payment.bookingId;
      const reservationId = freshPayment?.reservationId || payment.reservationId;

      updatedBooking = reservationId
        ? await Booking.findOne({ reservationId })
        : bookingId
          ? await Booking.findById(bookingId)
          : null;

      if (updatedBooking) {
        break;
      }

      if (attempt < maxRetries) {
        logger.info(`[Confirm Endpoint] Booking not found on attempt ${attempt} for Intent ${paymentIntentId}. Retrying in ${delayMs}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (!updatedBooking) {
      throw new AppError('Booking not found', 404);
    }

    return updatedBooking;
  },

  async processSuccessfulPayment(
    paymentIntentId: string,
    source: 'webhook' | 'confirm_api' = 'confirm_api'
  ): Promise<void> {
    const payment = await Payment.findOneAndUpdate(
      { stripePaymentIntentId: paymentIntentId, status: { $in: ['pending', 'failed'] } },
      { $set: { status: 'succeeded', paidAt: new Date() } },
      { returnDocument: 'before' }
    );

    if (!payment) {
      const processedPayment = await Payment.findOne({ stripePaymentIntentId: paymentIntentId });
      if (processedPayment && processedPayment.status === 'succeeded') {
        logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Booking payment already processed (Idempotency Hit) for Intent: ${paymentIntentId}`);
      }
      return;
    }

    const stripeIntent = await stripeService.retrievePaymentIntent(paymentIntentId);
    if (stripeIntent.status !== 'succeeded') {
      logger.warn(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Stripe Intent status is ${stripeIntent.status} (not succeeded) for Intent: ${paymentIntentId}. Reverting payment status to pending.`);
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: paymentIntentId },
        { $set: { status: 'pending', paidAt: null } }
      );
      return;
    }

    // Ensure saved card is attached and default status resolved for customer
    await stripeService.handlePostPaymentCardSave(paymentIntentId);

    if (stripeIntent.metadata && stripeIntent.metadata.action === 'booking_edit') {
      // Handle booking edit payment completion
      const bookingId = stripeIntent.metadata.bookingId;
      const newTestIds = JSON.parse(stripeIntent.metadata.newTestIds);
      const walletAmountUsed = parseFloat(stripeIntent.metadata.walletAmountUsed || '0');

      const updatedBooking = await bookingService.applyBookingEdit(
        bookingId,
        newTestIds,
        walletAmountUsed,
        payment._id.toString()
      );

      payment.bookingId = updatedBooking._id as mongoose.Types.ObjectId;
      await payment.save();
      logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Booking edit payment processed successfully for Booking: ${bookingId}`);
    } else if (payment.reservationId) {
      // 1. Promote reservation
      const booking = await bookingService.completeReservation(payment.reservationId!.toString(), payment._id.toString());
      payment.bookingId = booking._id as mongoose.Types.ObjectId;
      await payment.save();
    } else if (payment.bookingId) {
      // 2. Direct standard booking confirmation
      const booking = await Booking.findById(payment.bookingId);
      if (booking) {
        if (booking.couponId) {
          const coupon = await Coupon.findById(booking.couponId);
          if (coupon) {
            coupon.usedCount += 1;
            await coupon.save();
          }
        }
        if (booking.status === 'pending_payment') {
          booking.status = 'scheduled';
          await booking.save();
        }
        try {
          await bookingService.syncBookingToCalendar(booking);
        } catch (err) {
          logger.error('Failed to sync to Google Calendar:', err);
        }
      }
    }

    logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] processSuccessfulPayment completed successfully for Intent: ${paymentIntentId}`);
  },

  async processSuccessfulTopUp(
    paymentIntentId: string,
    source: 'webhook' | 'confirm_api' = 'confirm_api'
  ): Promise<{ walletBalance: number; creditAmount: number }> {
    const payment = await Payment.findOneAndUpdate(
      { stripePaymentIntentId: paymentIntentId, status: { $in: ['pending', 'failed'] } },
      { $set: { status: 'succeeded', paidAt: new Date() } },
      { returnDocument: 'before' }
    );

    if (!payment) {
      const processedPayment = await Payment.findOne({ stripePaymentIntentId: paymentIntentId });
      if (processedPayment && processedPayment.status === 'succeeded') {
        logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Top-up already processed (Idempotency Hit) for Intent: ${paymentIntentId}`);
        const user = await User.findById(processedPayment.patientId).select('walletBalance');
        return {
          walletBalance: user?.walletBalance ?? 0,
          creditAmount: processedPayment.amount,
        };
      }
      throw new AppError('Payment record not found or not in pending/failed state', 404);
    }

    const stripeIntent = await stripeService.retrievePaymentIntent(paymentIntentId);
    if (stripeIntent.status !== 'succeeded') {
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: paymentIntentId },
        { $set: { status: 'pending', paidAt: null } }
      );
      throw new AppError('Stripe payment has not succeeded', 400);
    }

    const creditAmount = payment.amount;

    const updatedUser = await User.findByIdAndUpdate(
      payment.patientId,
      { $inc: { walletBalance: creditAmount } },
      { returnDocument: 'after', select: 'walletBalance' }
    );
    if (!updatedUser) {
      throw new AppError('User not found', 404);
    }

    await WalletTransaction.create({
      userId: payment.patientId,
      type: 'credit',
      amount: creditAmount,
      reason: 'wallet_topup',
      note: paymentIntentId,
    });

    notifyWalletTopUp(payment.patientId.toString(), creditAmount).catch((err) => {
      logger.error('Failed to notify patient of top-up:', err);
    });

    logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Top-up processed successfully for Intent: ${paymentIntentId}. Added $${creditAmount.toFixed(2)} to wallet.`);
    return {
      walletBalance: updatedUser.walletBalance,
      creditAmount,
    };
  },

  async getSavedCards(userId: string): Promise<ISavedCard[]> {
    const user = await User.findById(userId);
    if (!user || !user.stripeCustomerId) {
      return [];
    }
    return await stripeService.listSavedCards(user.stripeCustomerId);
  },

  async createSetupIntent(userId: string): Promise<{ clientSecret: string | null; id: string }> {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }
    const customerId = await stripeService.getOrCreateCustomer(userId, user.email, user.name);
    const setupIntent = await stripeService.createSetupIntent(customerId);
    return {
      clientSecret: setupIntent.client_secret,
      id: setupIntent.id,
    };
  },

  async setDefaultCard(userId: string, paymentMethodId: string): Promise<void> {
    const user = await User.findById(userId);
    if (!user || !user.stripeCustomerId) {
      throw new AppError('No payment account found for this user', 404);
    }
    await stripeService.setDefaultCard(user.stripeCustomerId, paymentMethodId);
  },

  async detachCard(userId: string, paymentMethodId: string): Promise<{ nextDefaultCardId: string | null }> {
    const user = await User.findById(userId);
    if (!user || !user.stripeCustomerId) {
      throw new AppError('No payment account found for this user', 404);
    }
    return await stripeService.detachCard(user.stripeCustomerId, paymentMethodId);
  },
};
