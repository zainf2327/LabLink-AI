import mongoose from 'mongoose';
import Reservation, { IReservation } from '../models/Reservation.model.js';
import Test from '../models/Test.model.js';
import Coupon from '../models/Coupon.model.js';
import User from '../models/User.model.js';
import FamilyMember from '../models/FamilyMember.model.js';
import Subscription from '../models/Subscription.model.js';
import Region from '../models/Region.model.js';
import { AssignmentService, getZonedInstant } from './assignment.service.js';
import { invalidateSlotCache } from './availability.service.js';
import { AppError } from '../utils/AppError.js';
import logger from '../utils/logger.js';

export interface CreateReservationInput {
  forMemberId?: string | null;
  tests?: string[];
  bundles?: string[];
  couponCode?: string | null;
  region: string;
  streetAddress: string;
  blockNumber?: string;
  landmark?: string;
  city: string;
  country: string;
  scheduledAt: string; // ISO string or local date YYYY-MM-DDTHH:mm
  notes?: string;
}

export const ReservationService = {
  /**
   * Creates an ACTIVE slot reservation (draft booking) for a patient.
   */
  async createReservation(userId: string, data: CreateReservationInput): Promise<IReservation> {
    const {
      forMemberId,
      tests = [],
      bundles = [],
      couponCode,
      region,
      streetAddress,
      blockNumber,
      landmark,
      city,
      country,
      scheduledAt,
      notes,
    } = data;

    // 1. Validate tests or bundles array
    if ((!tests || tests.length === 0) && (!bundles || bundles.length === 0)) {
      throw new AppError('Reservation must contain at least one test or bundle', 400);
    }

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

    // 2. Validate region
    if (!region) {
      throw new AppError('A region is required for home sampling', 400);
    }
    const regionDoc = await Region.findOne({ _id: region, isActive: true });
    if (!regionDoc) {
      throw new AppError(`Region '${region}' does not exist or is not active`, 400);
    }

    // 3. Validate family member & subscription
    const activeSubscription = await Subscription.findOne({
      userId,
      status: 'active',
    }).populate('planId');

    if (forMemberId) {
      const familyMember = await FamilyMember.findById(forMemberId);
      if (!familyMember) {
        throw new AppError('Family member not found', 400);
      }
      if (familyMember.userId.toString() !== userId) {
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

    // 4. Validate scheduled slot time
    if (!scheduledAt) {
      throw new AppError('Appointment slot date and time is required', 400);
    }
    // Resolve timezone from region's assigned phlebotomist (fallback to Asia/Karachi)
    const staffForTimezone = await User.findOne({ role: 'staff', isActive: true, assignedRegions: region });
    const timezone = staffForTimezone?.shifts?.[0]?.timezone || 'Asia/Karachi';

    let appointmentDate: Date;
    const localDateTimeRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?$/;
    if (localDateTimeRegex.test(scheduledAt)) {
      const [datePart, timePart] = scheduledAt.split('T');
      const [year, month, day] = datePart.split('-').map(Number);
      const [hour, minute, second = 0] = timePart.split(':').map((v) => Math.floor(Number(v)));
      appointmentDate = getZonedInstant(year, month, day, hour, minute, second, 0, timezone);
    } else {
      appointmentDate = new Date(scheduledAt);
    }
    if (isNaN(appointmentDate.getTime()) || appointmentDate.getTime() <= Date.now() + 60 * 60 * 1000) {
      throw new AppError('Appointment slot must be in the future (minimum 1 hour notice)', 400);
    }

    // Determine slot end time (30 minutes duration)
    const startTime = appointmentDate;
    const endTime = new Date(startTime.getTime() + 30 * 60 * 1000);

    // 5. Freeze Pricing Snapshots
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

    const totalAmount = snapshotTests.reduce((sum, t) => sum + t.price, 0);
    const subDiscountPercent = activeSubscription?.planSnapshot?.testDiscountPercent || 0;
    const subDiscountAmount = (subDiscountPercent / 100) * totalAmount;
    const amountAfterSub = totalAmount - subDiscountAmount;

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

      if (couponDoc.discountType === 'percentage') {
        couponDiscount = (couponDoc.discountValue / 100) * amountAfterSub;
      } else {
        couponDiscount = couponDoc.discountValue;
      }

      couponDiscount = Math.min(couponDiscount, amountAfterSub);
      couponId = couponDoc._id as mongoose.Types.ObjectId;
    }

    const discountAmount = subDiscountAmount + couponDiscount;
    const finalAmount = totalAmount - discountAmount;

    // Wallet deduction calculation (cap at finalAmount)
    const patientUser = await User.findById(userId);
    if (!patientUser) {
      throw new AppError('Patient user not found', 404);
    }
    const walletAmountUsed = Math.min(patientUser.walletBalance, finalAmount);

    // 6. DB Transaction for Slot Allocation & Lock
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts) {
      attempts++;
      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        // Lock and select the best technician
        const assignedStaff = await AssignmentService.findBestTechnician(
          region,
          startTime,
          undefined,
          undefined,
          session
        );

        if (!assignedStaff) {
          throw new AppError('No eligible phlebotomist is available for this slot.', 409);
        }

        // Lock the staff document to prevent write skew / race conditions
        await User.findOneAndUpdate(
          { _id: assignedStaff._id },
          { $set: { updatedAt: new Date() } }
        ).session(session);

        // Double check conflicts under the lock
        const recheckStaff = await AssignmentService.findBestTechnician(
          region,
          startTime,
          undefined,
          undefined,
          session
        );
        if (!recheckStaff || recheckStaff._id.toString() !== assignedStaff._id.toString()) {
          throw new Error('TransientTransactionError: write skew detected');
        }

        // Clean up logically expired ACTIVE reservations for this slot first
        await Reservation.deleteMany({
          staffId: assignedStaff._id,
          startTime,
          status: 'ACTIVE',
          expiresAt: { $lte: new Date() },
        }).session(session);

        // Build and save Reservation
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins expiry
        
        const reservation = new Reservation({
          userId: new mongoose.Types.ObjectId(userId),
          staffId: assignedStaff._id,
          regionId: region,
          startTime,
          endTime,
          totalAmount,
          discountAmount,
          finalAmount,
          walletAmountUsed,
          forMemberId: forMemberId ? new mongoose.Types.ObjectId(forMemberId) : null,
          tests: snapshotTests,
          bundles: snapshotBundles,
          couponId,
          notes: notes || '',
          streetAddress,
          blockNumber: blockNumber || '',
          landmark: landmark || '',
          city,
          country,
          requestHomeSampling: true,
          technicianName: assignedStaff.name,
          regionName: `${regionDoc.name}, ${regionDoc.city}`,
          couponCode: couponDoc ? couponDoc.code : null,
          subscriptionTierUsed: activeSubscription ? activeSubscription.planSnapshot.name : null,
          status: 'ACTIVE',
          expiresAt,
        });

        await reservation.save({ session });

        await session.commitTransaction();
        session.endSession();

        // Invalidate cached slot availability for this region+date so the booked slot
        // is no longer shown as available. Non-blocking — Redis failure must never
        // affect an already-committed reservation.
        invalidateSlotCache(region, startTime).catch((err: unknown) => {
          logger.warn('[ReservationService] Slot cache invalidation failed (non-fatal):', err);
        });

        logger.info(`[ReservationService] Created ACTIVE reservation ${reservation._id} for staff ${assignedStaff.email}`);
        return reservation;
      } catch (error: any) {
        await session.abortTransaction();
        session.endSession();

        const isTransient =
          error.message?.toLowerCase().includes('transienttransactionerror') ||
          error.errorLabels?.includes('TransientTransactionError') ||
          error.message?.toLowerCase().includes('write conflict') ||
          error.message?.toLowerCase().includes('write skew');

        if (isTransient && attempts < maxAttempts) {
          logger.warn(`[ReservationService] Concurrency conflict during lock. Retrying... (${attempts}/${maxAttempts})`);
          await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100));
          continue;
        }

        throw error;
      }
    }

    throw new AppError('Failed to acquire reservation lock. Please try again.', 409);
  },

  /**
   * Explicitly cancels an active reservation.
   */
  async cancelReservation(reservationId: string): Promise<IReservation | null> {
    const reservation = await Reservation.findByIdAndUpdate(
      reservationId,
      { $set: { status: 'CANCELLED' } },
      { returnDocument: 'after' }
    );
    return reservation;
  },

  /**
   * Explicitly marks a reservation as expired.
   */
  async expireReservation(reservationId: string): Promise<IReservation | null> {
    const reservation = await Reservation.findByIdAndUpdate(
      reservationId,
      { $set: { status: 'EXPIRED' } },
      { returnDocument: 'after' }
    );
    return reservation;
  },

  /**
   * Retrieves the currently active unexpired reservation for a user.
   * Auto-expires any stale ACTIVE reservations JIT.
   */
  async getActiveReservationForUser(userId: string): Promise<IReservation | null> {
    const now = new Date();
    
    // Logically expire reservations that are still ACTIVE in DB but past their expiresAt
    const staleReservations = await Reservation.find({
      userId,
      status: 'ACTIVE',
      expiresAt: { $lte: now },
    });

    if (staleReservations.length > 0) {
      await Reservation.updateMany(
        { _id: { $in: staleReservations.map((r) => r._id) } },
        { $set: { status: 'EXPIRED' } }
      );
    }

    // Return the active, unexpired reservation
    return Reservation.findOne({
      userId,
      status: 'ACTIVE',
      expiresAt: { $gt: now },
    });
  },

  /**
   * Retrieves a specific reservation by ID for a user.
   * Auto-expires it JIT if it has passed its expiresAt.
   */
  async getReservationById(reservationId: string, userId: string): Promise<IReservation | null> {
    const reservation = await Reservation.findOne({ _id: reservationId, userId });
    if (!reservation) {
      return null;
    }

    const now = new Date();
    if (reservation.status === 'ACTIVE' && reservation.expiresAt.getTime() <= now.getTime()) {
      reservation.status = 'EXPIRED';
      await reservation.save();
    }

    return reservation;
  },
};

