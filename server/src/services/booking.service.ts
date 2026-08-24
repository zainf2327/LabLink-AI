import mongoose from 'mongoose';
import Booking, { IBooking } from '../models/Booking.model.js';
import Reservation from '../models/Reservation.model.js';
import { AssignmentService } from './assignment.service.js';
import Test from '../models/Test.model.js';
import Coupon from '../models/Coupon.model.js';
import FamilyMember from '../models/FamilyMember.model.js';
import Subscription from '../models/Subscription.model.js';
import Payment from '../models/Payment.model.js';
import User from '../models/User.model.js';
import Region from '../models/Region.model.js';
import { calendarService } from './calendar.service.js';
import { AppError } from '../utils/AppError.js';
import logger from '../utils/logger.js';


export const bookingService = {
  async createBooking(
    patientId: string,
    data: {
      forMemberId?: string | null;
      tests?: string[];
      bundles?: string[];
      couponCode?: string | null;
      homeSampling?: {
        requested: boolean;
        address?: string;
        scheduledAt?: string;
        region?: string;
        streetAddress?: string;
        blockNumber?: string;
        landmark?: string;
        city?: string;
        country?: string;
      };
      notes?: string;
    }
  ): Promise<IBooking> {
    const { forMemberId, tests = [], bundles = [], couponCode, homeSampling, notes } = data;

    // 1. Validate tests or bundles array
    if ((!tests || tests.length === 0) && (!bundles || bundles.length === 0)) {
      throw new AppError('Booking must contain at least one test or bundle', 400);
    }

    // 2. Fetch selected tests and verify active
    let foundTests: any[] = [];
    if (tests && tests.length > 0) {
      foundTests = await Test.find({ _id: { $in: tests } });
      if (foundTests.length !== tests.length) {
        throw new AppError('One or more selected tests do not exist', 400);
      }
      const inactiveTest = foundTests.find((t) => !t.isActive);
      if (inactiveTest) {
        throw new AppError(`Test "${inactiveTest.name}" is not active`, 400);
      }
    }

    // Fetch selected bundles and verify active
    let foundBundles: any[] = [];
    if (bundles && bundles.length > 0) {
      const TestBundle = (await import('../models/TestBundle.model.js')).default;
      foundBundles = await TestBundle.find({ _id: { $in: bundles } }).populate('tests');
      if (foundBundles.length !== bundles.length) {
        throw new AppError('One or more selected test bundles do not exist', 400);
      }
      const inactiveBundle = foundBundles.find((b) => !b.isActive);
      if (inactiveBundle) {
        throw new AppError(`Test bundle "${inactiveBundle.name}" is not active`, 400);
      }
    }

    // Fetch active subscription for family gates and discount calculations
    const activeSubscription = await Subscription.findOne({
      userId: patientId,
      status: 'active',
    }).populate('planId');

    // 3. If forMemberId is provided, validate family member and subscription gate
    if (forMemberId) {
      const familyMember = await FamilyMember.findById(forMemberId);
      if (!familyMember) {
        throw new AppError('Family member not found', 400);
      }
      if (familyMember.userId.toString() !== patientId) {
        throw new AppError('Forbidden: Family member does not belong to you', 403);
      }

      if (!activeSubscription) {
        throw new AppError(
          'An active subscription is required to book for family members.',
          403
        );
      }

      const activeMemberIds = activeSubscription.activeFamilyMemberIds.map((id) => id.toString());
      if (!activeMemberIds.includes(forMemberId)) {
        throw new AppError(
          'Selected family member is locked or inactive on your current subscription plan.',
          403
        );
      }
    }

    // 4. Validate scheduling details
    if (homeSampling) {
      if (homeSampling.requested) {
        if (!homeSampling.streetAddress && !homeSampling.address) {
          throw new AppError('Street address is required for home sampling', 400);
        }

        // Combine all tests (individual tests + tests inside bundles) to check home sampling
        const allTestsToCheck = [...foundTests];
        for (const bundle of foundBundles) {
          if (bundle.isHomeCollectionAvailable === false) {
            throw new AppError(
              `Home collection is not available for package: "${bundle.name}"`,
              400
            );
          }
          for (const test of bundle.tests) {
            if (!allTestsToCheck.some((t) => t._id.toString() === test._id.toString())) {
              allTestsToCheck.push(test);
            }
          }
        }

        const nonHomeCollectionTest = allTestsToCheck.find((t) => !t.isHomeCollectionAvailable);
        if (nonHomeCollectionTest) {
          throw new AppError(
            `Home collection is not available for test: "${nonHomeCollectionTest.name}"`,
            400
          );
        }

        // Validate that the supplied region exists and is active
        if (!homeSampling.region) {
          throw new AppError('A region is required for home sampling bookings', 400);
        }
        const regionDoc = await Region.findOne({ _id: homeSampling.region, isActive: true });
        if (!regionDoc) {
          throw new AppError(
            `Region '${homeSampling.region}' does not exist or is not currently active`,
            400
          );
        }
      }

      if (!homeSampling.scheduledAt) {
        throw new AppError('Appointment slot date and time is required', 400);
      }

      const appointmentDate = new Date(homeSampling.scheduledAt);
      if (isNaN(appointmentDate.getTime()) || appointmentDate <= new Date()) {
        throw new AppError('Appointment slot must be in the future', 400);
      }
    } else {
      throw new AppError('Scheduling details are required', 400);
    }

    // 5. Snapshot test price and name (expanding bundles with pro-rated prices)
    const snapshotTests: { testId: mongoose.Types.ObjectId; name: string; price: number }[] = [];
    const snapshotBundles: { bundleId: mongoose.Types.ObjectId; name: string; price: number }[] = [];

    // Add individual tests
    for (const test of foundTests) {
      snapshotTests.push({
        testId: test._id as mongoose.Types.ObjectId,
        name: test.name,
        price: test.price,
      });
    }

    // Add bundles and expand tests inside them
    for (const bundle of foundBundles) {
      snapshotBundles.push({
        bundleId: bundle._id as mongoose.Types.ObjectId,
        name: bundle.name,
        price: bundle.price,
      });

      const totalOriginalPrice = bundle.tests.reduce((sum: number, t: any) => sum + t.price, 0);
      let allocatedSum = 0;

      for (let i = 0; i < bundle.tests.length; i++) {
        const test = bundle.tests[i];
        let proRatedPrice = 0;

        if (i === bundle.tests.length - 1) {
          proRatedPrice = parseFloat((bundle.price - allocatedSum).toFixed(2));
        } else {
          if (totalOriginalPrice > 0) {
            proRatedPrice = parseFloat(((test.price / totalOriginalPrice) * bundle.price).toFixed(2));
          } else {
            proRatedPrice = parseFloat((bundle.price / bundle.tests.length).toFixed(2));
          }
          allocatedSum += proRatedPrice;
        }

        snapshotTests.push({
          testId: test._id as mongoose.Types.ObjectId,
          name: test.name,
          price: proRatedPrice,
        });
      }
    }

    // 6. Calculate totalAmount
    const totalAmount = snapshotTests.reduce((sum, t) => sum + t.price, 0);

    // Calculate subscription discount first
    const subDiscountPercent = activeSubscription?.planSnapshot?.testDiscountPercent || 0;
    const subDiscountAmount = (subDiscountPercent / 100) * totalAmount;
    const amountAfterSub = totalAmount - subDiscountAmount;

    // 7. Validate coupon if provided
    let couponDiscount = 0;
    let couponId: mongoose.Types.ObjectId | null = null;
    let couponDoc = null;

    if (couponCode) {
      couponDoc = await Coupon.findOne({
        code: couponCode.toUpperCase(),
        isActive: true,
      });

      if (!couponDoc) {
        throw new AppError('Invalid or inactive coupon code', 400);
      }

      if (couponDoc.expiresAt && new Date(couponDoc.expiresAt) < new Date()) {
        throw new AppError('Coupon code has expired', 400);
      }

      if (
        couponDoc.maxUses !== undefined &&
        couponDoc.maxUses !== null &&
        couponDoc.usedCount >= couponDoc.maxUses
      ) {
        throw new AppError('Coupon usage limit reached', 400);
      }

      if (
        couponDoc.minOrderValue !== undefined &&
        couponDoc.minOrderValue !== null &&
        amountAfterSub < couponDoc.minOrderValue
      ) {
        throw new AppError(
          `Minimum order value for coupon is $${couponDoc.minOrderValue}`,
          400
        );
      }

      // Calculate coupon discount amount on amountAfterSub
      if (couponDoc.discountType === 'percentage') {
        couponDiscount = (couponDoc.discountValue / 100) * amountAfterSub;
      } else {
        couponDiscount = couponDoc.discountValue;
      }

      couponDiscount = Math.min(couponDiscount, amountAfterSub);
      couponId = couponDoc._id as mongoose.Types.ObjectId;
    }

    const discountAmount = subDiscountAmount + couponDiscount;

    // 8. Calculate finalAmount
    const finalAmount = totalAmount - discountAmount;

    const street = homeSampling?.streetAddress || '';
    const block = homeSampling?.blockNumber ? `${homeSampling.blockNumber}, ` : '';
    const landmark = homeSampling?.landmark ? `${homeSampling.landmark}, ` : '';
    const cityStr = homeSampling?.city || '';
    const formattedAddress = homeSampling?.requested
      ? `${street}, ${block}${landmark}${cityStr}`.trim()
      : '';

    // 9. Create Booking
    const booking = new Booking({
      patientId: new mongoose.Types.ObjectId(patientId),
      forMemberId: forMemberId ? new mongoose.Types.ObjectId(forMemberId) : null,
      tests: snapshotTests,
      bundles: snapshotBundles,
      status: 'pending_payment',
      totalAmount,
      discountAmount,
      finalAmount,
      couponId,
      homeSampling: {
        requested: homeSampling?.requested || false,
        address: formattedAddress,
        scheduledAt: homeSampling?.scheduledAt ? new Date(homeSampling.scheduledAt) : undefined,
        assignedStaffId: null,
        calendarEventId: null,
        region: homeSampling?.region || '',
        streetAddress: homeSampling?.streetAddress || '',
        blockNumber: homeSampling?.blockNumber || '',
        landmark: homeSampling?.landmark || '',
        city: homeSampling?.city || '',
        country: homeSampling?.country || '',
      },
      notes: notes || '',
    });

    await booking.save();

    // 10. Handle Zero-Value Checkout Bypass
    if (finalAmount === 0) {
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

      booking.status = 'scheduled';

      // Increment coupon usedCount immediately since checkout is completed
      if (couponDoc) {
        couponDoc.usedCount += 1;
        await couponDoc.save();
      }

      await booking.save();

      // Trigger automatic staff assignment or sync to calendar
      if (booking.homeSampling.requested) {
        import('./autoAssign.service.js').then(({ autoAssignStaff }) => {
          autoAssignStaff(booking._id.toString()).catch((err) => {
            logger.error('[createBooking Bypass] Failed auto assign staff:', err);
          });
        });
      } else {
        try {
          await bookingService.syncBookingToCalendar(booking);
        } catch (err) {
          logger.error('Failed to sync to Google Calendar:', err);
        }
      }
    }

    return booking;
  },

  async checkStaffConflict(
    staffId: string,
    scheduledAt: Date,
    excludeBookingId?: string
  ): Promise<void> {
    // 1. Local database conflict checking (2 hours window: 1 hour before and after)
    const buffer = 60 * 60 * 1000; // 1 hour
    const startTime = new Date(scheduledAt.getTime() - buffer);
    const endTime = new Date(scheduledAt.getTime() + buffer);

    const query: any = {
      'homeSampling.assignedStaffId': staffId,
      status: { $in: ['scheduled', 'sample_collected', 'in_lab', 'report_ready'] },
      'homeSampling.scheduledAt': { $gte: startTime, $lte: endTime },
    };

    if (excludeBookingId) {
      query._id = { $ne: excludeBookingId };
    }

    const conflictingBooking = await Booking.findOne(query);
    if (conflictingBooking) {
      throw new AppError(
        'Staff member has a scheduling conflict in the database at this time.',
        409
      );
    }
  },

  async syncBookingToCalendar(booking: IBooking): Promise<void> {
    if (!booking.homeSampling.requested || !booking.homeSampling.scheduledAt || booking.status !== 'scheduled') {
      return;
    }

    const { decrypt } = await import('../utils/crypto.js');
    
    let updated = false;

    // 1. Patient Event Sync
    const patient = await User.findById(booking.patientId);
    if (
      patient &&
      patient.googleCalendarConnected &&
      patient.googleRefreshToken &&
      !booking.googleCalendar?.patientEventId
    ) {
      try {
        const decryptedToken = decrypt(patient.googleRefreshToken);
        const eventId = await calendarService.createHomeSamplingEvent(
          decryptedToken,
          patient.name,
          booking.homeSampling.address || '',
          booking.homeSampling.scheduledAt
        );
        
        if (!booking.googleCalendar) {
          booking.googleCalendar = { patientEventId: null, staffEventId: null };
        }
        booking.googleCalendar.patientEventId = eventId;
        updated = true;
      } catch (err: any) {
        logger.error(`Failed to sync calendar event for patient ${patient._id}:`, err);
        if (err.message && (err.message.includes('invalid_grant') || err.message.includes('auth'))) {
          patient.googleCalendarConnected = false;
          await patient.save();
        }
      }
    }

    // 2. Staff Event Sync
    if (
      booking.homeSampling.requested &&
      booking.homeSampling.assignedStaffId &&
      booking.homeSampling.scheduledAt &&
      !booking.googleCalendar?.staffEventId
    ) {
      const staff = await User.findById(booking.homeSampling.assignedStaffId);
      if (staff && staff.googleCalendarConnected && staff.googleRefreshToken) {
        try {
          const decryptedToken = decrypt(staff.googleRefreshToken);
          const patientName = patient?.name || 'Patient';
          
          const eventId = await calendarService.createHomeSamplingEvent(
            decryptedToken,
            patientName,
            booking.homeSampling.address || '',
            booking.homeSampling.scheduledAt
          );
          
          if (!booking.googleCalendar) {
            booking.googleCalendar = { patientEventId: null, staffEventId: null };
          }
          booking.googleCalendar.staffEventId = eventId;
          updated = true;
        } catch (err: any) {
          logger.error(`Failed to sync calendar event for staff ${staff._id}:`, err);
          if (err.message && (err.message.includes('invalid_grant') || err.message.includes('auth'))) {
            staff.googleCalendarConnected = false;
            await staff.save();
          }
        }
      }
    }

    if (updated) {
      booking.markModified('googleCalendar');
      await booking.save();
    }
  },

  async removeCalendarEvents(booking: IBooking): Promise<void> {
    const { decrypt } = await import('../utils/crypto.js');
    
    let updated = false;

    if (booking.googleCalendar?.patientEventId) {
      const patient = await User.findById(booking.patientId);
      if (patient && patient.googleCalendarConnected && patient.googleRefreshToken) {
        try {
          const decryptedToken = decrypt(patient.googleRefreshToken);
          await calendarService.deleteEvent(decryptedToken, booking.googleCalendar.patientEventId);
        } catch (err) {
          logger.error('Failed to delete patient calendar event:', err);
        }
      }
      booking.googleCalendar.patientEventId = null;
      updated = true;
    }

    if (booking.googleCalendar?.staffEventId && booking.homeSampling.assignedStaffId) {
      const staff = await User.findById(booking.homeSampling.assignedStaffId);
      if (staff && staff.googleCalendarConnected && staff.googleRefreshToken) {
        try {
          const decryptedToken = decrypt(staff.googleRefreshToken);
          await calendarService.deleteEvent(decryptedToken, booking.googleCalendar.staffEventId);
        } catch (err) {
          logger.error('Failed to delete staff calendar event:', err);
        }
      }
      booking.googleCalendar.staffEventId = null;
      updated = true;
    }

    if (updated) {
      booking.markModified('googleCalendar');
      await booking.save();
    }
  },

  mapReservationToBooking(reservation: any) {
    return {
      patientId: reservation.userId,
      forMemberId: reservation.forMemberId,
      tests: reservation.tests.map((t: any) => ({
        testId: t.testId,
        name: t.name,
        price: t.price,
      })),
      bundles: reservation.bundles ? reservation.bundles.map((b: any) => ({
        bundleId: b.bundleId,
        name: b.name,
        price: b.price,
      })) : [],
      totalAmount: reservation.totalAmount,
      discountAmount: reservation.discountAmount,
      finalAmount: reservation.finalAmount,
      walletAmountUsed: reservation.walletAmountUsed,
      couponId: reservation.couponId,
      homeSampling: {
        requested: reservation.requestHomeSampling,
        address: reservation.streetAddress + (reservation.blockNumber ? `, ${reservation.blockNumber}` : '') + (reservation.landmark ? `, Near ${reservation.landmark}` : '') + `, ${reservation.city}`,
        scheduledAt: reservation.startTime,
        assignedStaffId: reservation.staffId,
        region: reservation.regionId,
        streetAddress: reservation.streetAddress,
        blockNumber: reservation.blockNumber,
        landmark: reservation.landmark,
        city: reservation.city,
        country: reservation.country,
      },
      notes: reservation.notes,
    };
  },

  async handleLatePaymentRecovery(reservation: any, paymentId: string): Promise<IBooking> {
    logger.warn(`[bookingService] Late payment recovery triggered for reservation ${reservation._id}`);
    
    const isFree = await AssignmentService.findBestTechnician(
      reservation.regionId,
      reservation.startTime
    );

    let finalStaffId: mongoose.Types.ObjectId | null = null;
    let status: 'scheduled' | 'pending_manual_assignment' = 'scheduled';

    if (isFree && isFree._id.toString() === reservation.staffId.toString()) {
      finalStaffId = reservation.staffId;
    } else {
      const alternativeStaff = await AssignmentService.findBestTechnician(
        reservation.regionId,
        reservation.startTime
      );
      if (alternativeStaff) {
        finalStaffId = alternativeStaff._id as mongoose.Types.ObjectId;
      } else {
        status = 'pending_manual_assignment';
      }
    }

    const bookingData = this.mapReservationToBooking(reservation);
    bookingData.homeSampling.assignedStaffId = finalStaffId;

    const booking = new Booking({
      ...bookingData,
      reservationId: reservation._id,
      paymentId: paymentId !== 'bypass_zero_amount' ? new mongoose.Types.ObjectId(paymentId) : null,
      status,
    });

    await booking.save();

    if (status === 'scheduled' && finalStaffId) {
      this.syncBookingToCalendar(booking).catch((err) => {
        logger.error(`[LatePaymentRecovery] Calendar sync failed for booking ${booking._id}:`, err);
      });

      try {
        const { notifyBookingAssigned, notifyHomeSamplingScheduled } = await import('./notification.service.js');

        notifyHomeSamplingScheduled(
          booking.patientId.toString(),
          booking._id.toString()
        ).catch((err) => {
          logger.error(`[LatePaymentRecovery] Patient notification failed:`, err);
        });

        if (booking.homeSampling.scheduledAt) {
          notifyBookingAssigned(
            finalStaffId.toString(),
            booking._id.toString(),
            booking.homeSampling.scheduledAt
          ).catch((err) => {
            logger.error(`[LatePaymentRecovery] Notification failed for staff ${finalStaffId}:`, err);
          });
        }
      } catch (err) {
        logger.error('[LatePaymentRecovery] Notification trigger failed:', err);
      }
    } else {
      try {
        const { notifyAdminsPendingAssignment, notifyHomeSamplingPendingAssignment } = await import('./notification.service.js');

        notifyHomeSamplingPendingAssignment(
          booking.patientId.toString(),
          booking._id.toString()
        ).catch((err) => {
          logger.error(`[LatePaymentRecovery] Patient notification failed:`, err);
        });

        await notifyAdminsPendingAssignment(booking._id.toString());
      } catch (err) {
        logger.error('[LatePaymentRecovery] Admin notification failed:', err);
      }
    }

    return booking;
  },

  async completeReservation(reservationId: string, paymentId: string): Promise<IBooking> {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const reservation = await Reservation.findById(reservationId).session(session);
      if (!reservation) {
        throw new AppError('Reservation not found', 404);
      }

      if (reservation.status === 'COMPLETED') {
        const booking = await Booking.findOne({ reservationId }).session(session);
        if (booking) {
          await session.commitTransaction();
          session.endSession();
          return booking;
        }
      }

      if (reservation.status !== 'ACTIVE') {
        throw new AppError(`Reservation is not active (current status: ${reservation.status})`, 400);
      }

      const now = Date.now();
      const expiryTime = reservation.expiresAt.getTime();
      const hardExpiryTime = expiryTime + 5 * 60 * 1000;

      if (now > hardExpiryTime) {
        reservation.status = 'EXPIRED';
        await reservation.save({ session });
        await session.commitTransaction();
        session.endSession();
        
        return await this.handleLatePaymentRecovery(reservation, paymentId);
      }

      const bookingData = this.mapReservationToBooking(reservation);
      
      const booking = new Booking({
        ...bookingData,
        reservationId: reservation._id,
        paymentId: paymentId !== 'bypass_zero_amount' ? new mongoose.Types.ObjectId(paymentId) : null,
        status: 'scheduled',
      });
      await booking.save({ session });

      reservation.status = 'COMPLETED';
      await reservation.save({ session });

      if (reservation.couponId) {
        const coupon = await Coupon.findById(reservation.couponId).session(session);
        if (coupon) {
          coupon.usedCount += 1;
          await coupon.save({ session });
        }
      }

      if (reservation.walletAmountUsed > 0) {
        const patient = await User.findById(reservation.userId).session(session);
        if (patient) {
          patient.walletBalance = Math.max(0, patient.walletBalance - reservation.walletAmountUsed);
          await patient.save({ session });

          const WalletTransaction = (await import('../models/WalletTransaction.model.js')).default;
          const txn = new WalletTransaction({
            userId: reservation.userId,
            type: 'debit',
            amount: reservation.walletAmountUsed,
            reason: 'booking_payment',
            bookingId: booking._id,
            note: `Wallet deducted for booking ${booking._id.toString()}`,
          });
          await txn.save({ session });
        }
      }

      await session.commitTransaction();
      session.endSession();

      this.syncBookingToCalendar(booking).catch((err) => {
        logger.error(`[completeReservation] Calendar sync failed for booking ${booking._id}:`, err);
      });

      try {
        const { notifyBookingAssigned, notifyHomeSamplingScheduled } = await import('./notification.service.js');

        notifyHomeSamplingScheduled(
          booking.patientId.toString(),
          booking._id.toString()
        ).catch((err) => {
          logger.error(`[completeReservation] Patient notification failed:`, err);
        });

        if (booking.homeSampling.scheduledAt && booking.homeSampling.assignedStaffId) {
          notifyBookingAssigned(
            booking.homeSampling.assignedStaffId.toString(),
            booking._id.toString(),
            booking.homeSampling.scheduledAt
          ).catch((err) => {
            logger.error(`[completeReservation] Notification failed for staff ${booking.homeSampling.assignedStaffId}:`, err);
          });
        }
      } catch (err) {
        logger.error('[completeReservation] Notification trigger failed:', err);
      }

      return booking;
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      throw error;
    }
  },

  async calculateBookingEditPrice(
    booking: IBooking,
    newTestIds: string[]
  ): Promise<{ snapshotTests: any[]; totalAmount: number; discountAmount: number; finalAmount: number }> {
    const foundTests = await Test.find({ _id: { $in: newTestIds } });
    if (foundTests.length !== newTestIds.length) {
      throw new AppError('One or more selected tests do not exist', 400);
    }
    const inactiveTest = foundTests.find((t) => !t.isActive);
    if (inactiveTest) {
      throw new AppError(`Test "${inactiveTest.name}" is not active`, 400);
    }

    if (booking.homeSampling && booking.homeSampling.requested) {
      const nonHomeCollectionTest = foundTests.find((t) => !t.isHomeCollectionAvailable);
      if (nonHomeCollectionTest) {
        throw new AppError(`Home collection is not available for test: "${nonHomeCollectionTest.name}"`, 400);
      }
    }

    const snapshotTests = foundTests.map((t) => ({
      testId: t._id as mongoose.Types.ObjectId,
      name: t.name,
      price: t.price,
    }));

    const totalAmount = snapshotTests.reduce((sum, t) => sum + t.price, 0);

    const activeSubscription = await Subscription.findOne({
      userId: booking.patientId,
      status: 'active',
    }).populate('planId');
    const subDiscountPercent = activeSubscription?.planSnapshot?.testDiscountPercent || 0;
    const subDiscountAmount = (subDiscountPercent / 100) * totalAmount;
    const amountAfterSub = totalAmount - subDiscountAmount;

    let couponDiscount = 0;
    if (booking.couponId) {
      const couponDoc = await Coupon.findById(booking.couponId);
      if (couponDoc) {
        if (couponDoc.minOrderValue !== undefined && couponDoc.minOrderValue !== null && amountAfterSub < couponDoc.minOrderValue) {
          couponDiscount = 0;
        } else {
          if (couponDoc.discountType === 'percentage') {
            couponDiscount = (couponDoc.discountValue / 100) * amountAfterSub;
          } else {
            couponDiscount = couponDoc.discountValue;
          }
          couponDiscount = Math.min(couponDiscount, amountAfterSub);
        }
      }
    }

    const discountAmount = subDiscountAmount + couponDiscount;
    const finalAmount = Math.max(0, totalAmount - discountAmount);

    return {
      snapshotTests,
      totalAmount,
      discountAmount,
      finalAmount,
    };
  },

  async applyBookingEdit(
    bookingId: string,
    newTestIds: string[],
    additionalWalletUsed: number,
    paymentId?: string
  ): Promise<IBooking> {
    const booking = await Booking.findById(bookingId);
    if (!booking) {
      throw new AppError('Booking not found', 404);
    }

    // Server-side safety safeguard: Ensure 24-hour window hasn't expired since session start
    if (booking.homeSampling && booking.homeSampling.scheduledAt) {
      const hoursRemaining = (booking.homeSampling.scheduledAt.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursRemaining < 24) {
        logger.warn(`[applyBookingEdit] Edit deadline expired for booking ${bookingId}. Refunding payment to wallet.`);
        
        let refundWalletAmount = additionalWalletUsed;
        if (paymentId) {
          const Payment = (await import('../models/Payment.model.js')).default;
          const paymentDoc = await Payment.findById(paymentId);
          if (paymentDoc) {
            refundWalletAmount += paymentDoc.amount;
            paymentDoc.status = 'failed';
            await paymentDoc.save();
          }
        }

        if (refundWalletAmount > 0) {
          const User = (await import('../models/User.model.js')).default;
          await User.findByIdAndUpdate(booking.patientId, { $inc: { walletBalance: refundWalletAmount } });
          const WalletTransaction = (await import('../models/WalletTransaction.model.js')).default;
          const txn = new WalletTransaction({
            userId: booking.patientId,
            type: 'credit',
            amount: refundWalletAmount,
            reason: 'cancellation_refund',
            bookingId: booking._id,
            note: `Refund for booking edit surcharge. The 24-hour edit window expired before payment finalized.`,
          });
          await txn.save();
        }

        throw new AppError('The 24-hour edit window has expired. Modification failed and surcharge has been refunded to wallet.', 400);
      }
    }

    const { snapshotTests, totalAmount, discountAmount, finalAmount } = await this.calculateBookingEditPrice(booking, newTestIds);

    if (additionalWalletUsed > 0) {
      const patient = await User.findById(booking.patientId);
      if (!patient) {
        throw new AppError('Patient not found', 404);
      }

      await User.findByIdAndUpdate(
        patient._id,
        { $inc: { walletBalance: -additionalWalletUsed } },
        { returnDocument: 'after' }
      );

      const WalletTransaction = (await import('../models/WalletTransaction.model.js')).default;
      const txn = new WalletTransaction({
        userId: patient._id,
        type: 'debit',
        amount: additionalWalletUsed,
        reason: 'booking_payment',
        bookingId: booking._id,
        note: `Additional wallet deduction for editing booking ${booking._id.toString()}`,
      });
      await txn.save();
    }

    booking.tests = snapshotTests;
    booking.totalAmount = totalAmount;
    booking.discountAmount = discountAmount;
    booking.finalAmount = finalAmount;
    booking.walletAmountUsed += additionalWalletUsed;
    if (paymentId) {
      booking.paymentId = new mongoose.Types.ObjectId(paymentId);
    }
    booking.markModified('tests');
    await booking.save();

    try {
      await this.removeCalendarEvents(booking);
      await this.syncBookingToCalendar(booking);
    } catch (err) {
      logger.error('Failed to sync to Google Calendar on booking edit:', err);
    }

    return booking;
  },
};

