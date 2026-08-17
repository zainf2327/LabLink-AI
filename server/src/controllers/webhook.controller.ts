import { Request, Response } from 'express';
import Stripe from 'stripe';
import { stripeConfig } from '../config/stripe.js';
import { paymentService } from '../services/payment.service.js';
import { subscriptionService } from '../services/subscription.service.js';
import Payment from '../models/Payment.model.js';
import logger from '../utils/logger.js';


export const stripeWebhookHandler = async (req: Request, res: Response): Promise<void> => {
  const sig = req.headers['stripe-signature'];
  const endpointSecret = stripeConfig.webhookSecret;
  let event: Stripe.Event;

  if (!stripeConfig.secretKey) {
    logger.warn('Stripe secret key is missing, ignoring webhook.');
    res.status(200).send();
    return;
  }

  const stripe = new Stripe(stripeConfig.secretKey);

  try {
    if (!endpointSecret) {
      // In dev mode without a webhook secret, we might just parse the body directly,
      // but Stripe recommends always using the constructEvent with a secret.
      logger.warn('No Stripe Webhook Secret configured. Failing securely.');
      res.status(400).send('Webhook Secret not configured.');
      return;
    }
    event = stripe.webhooks.constructEvent(req.body, sig as string, endpointSecret);
  } catch (err: any) {
    logger.error(`Webhook Error: ${err.message}`);
    res.status(400).send(`Webhook Error: ${err.message}`);
    return;
  }

  // Handle the event
  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        logger.info(`[Webhook] Received payment_intent.succeeded event for Intent: ${paymentIntent.id}`);
        const payment = await Payment.findOne({ stripePaymentIntentId: paymentIntent.id });
        if (payment) {
          logger.info(`[Webhook] Processing successful payment for Intent: ${paymentIntent.id} (paymentFor: ${payment.paymentFor}, status: ${payment.status})`);
          if (payment.paymentFor === 'subscription') {
            await subscriptionService.confirmSubscriptionPayment(
              payment.patientId.toString(),
              paymentIntent.id,
              'webhook'
            );
          } else if (payment.paymentFor === 'wallet_topup') {
            await paymentService.processSuccessfulTopUp(paymentIntent.id, 'webhook');
          } else {
            await paymentService.processSuccessfulPayment(paymentIntent.id, 'webhook');
          }
          logger.info(`[Webhook] Completed processing of successful payment for Intent: ${paymentIntent.id}`);
        } else {
          logger.warn(`[Webhook] No payment record found for Stripe Intent: ${paymentIntent.id}`);
        }
        break;
      }
      case 'payment_intent.payment_failed': {
        const failedIntent = event.data.object as Stripe.PaymentIntent;
        logger.warn(`PaymentIntent failed: ${failedIntent.id}`);
        const payment = await Payment.findOne({ stripePaymentIntentId: failedIntent.id });
        if (payment && payment.status !== 'succeeded') {
          payment.status = 'failed';
          await payment.save();
        }
        break;
      }
      case 'payment_intent.processing': {
        const intent = event.data.object as Stripe.PaymentIntent;
        logger.info(`[Webhook] PaymentIntent is processing: ${intent.id}`);
        const payment = await Payment.findOne({ stripePaymentIntentId: intent.id });
        if (payment && payment.status !== 'succeeded') {
          payment.status = 'pending';
          await payment.save();
        }
        break;
      }
      case 'payment_intent.requires_action': {
        const intent = event.data.object as Stripe.PaymentIntent;
        logger.info(`[Webhook] PaymentIntent requires action (3DS): ${intent.id}`);
        const payment = await Payment.findOne({ stripePaymentIntentId: intent.id });
        if (payment && payment.status !== 'succeeded') {
          payment.status = 'pending';
          await payment.save();
        }
        break;
      }
      case 'payment_intent.canceled': {
        const intent = event.data.object as Stripe.PaymentIntent;
        logger.warn(`[Webhook] PaymentIntent was canceled: ${intent.id}`);
        const payment = await Payment.findOne({ stripePaymentIntentId: intent.id });
        if (payment && payment.status !== 'succeeded') {
          payment.status = 'failed';
          await payment.save();
        }
        break;
      }
      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        logger.info(`[Webhook] Received charge.refunded event for Charge: ${charge.id}`);
        const paymentIntentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
        if (paymentIntentId) {
          const payment = await Payment.findOne({ stripePaymentIntentId: paymentIntentId });
          if (payment) {
            payment.status = 'failed';
            await payment.save();

            if (payment.paymentFor === 'booking' && payment.bookingId) {
              const Booking = (await import('../models/Booking.model.js')).default;
              const booking = await Booking.findById(payment.bookingId);
              if (booking && booking.status !== 'cancelled') {
                booking.status = 'cancelled';
                await booking.save();

                try {
                  const { bookingService } = await import('../services/booking.service.js');
                  await bookingService.removeCalendarEvents(booking);
                } catch (err) {
                  logger.error('Failed to remove Google Calendar events on webhook refund:', err);
                }

                try {
                  const { notifyBookingCancelled } = await import('../services/notification.service.js');
                  await notifyBookingCancelled(booking.patientId.toString(), booking._id.toString(), 'Payment was refunded via Stripe.');
                  if (booking.homeSampling?.assignedStaffId) {
                    await notifyBookingCancelled(
                      booking.homeSampling.assignedStaffId.toString(),
                      booking._id.toString(),
                      'Payment was refunded via Stripe. The booking has been cancelled.'
                    );
                  }
                } catch (err) {
                  logger.error('Failed to trigger booking cancelled notifications on webhook refund:', err);
                }
              }
            } else if (payment.paymentFor === 'subscription' && payment.subscriptionId) {
              const Subscription = (await import('../models/Subscription.model.js')).default;
              const sub = await Subscription.findById(payment.subscriptionId);
              if (sub && sub.status !== 'cancelled') {
                sub.status = 'cancelled';
                await sub.save();
              }
            }
          }
        }
        break;
      }
      default:
        // Unexpected event type
        logger.info(`Unhandled event type ${event.type}`);
    }
  } catch (err: any) {
    logger.error(`Error processing webhook event ${event.type}: ${err.message}`);
    // Return 500 so Stripe retries
    res.status(500).send('Webhook handler failed.');
    return;
  }

  res.json({ received: true });
};
