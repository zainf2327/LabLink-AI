import mongoose from 'mongoose';
import Subscription, { ISubscription } from '../models/Subscription.model.js';
import SubscriptionPlan, { ISubscriptionPlan } from '../models/SubscriptionPlan.model.js';
import FamilyMember from '../models/FamilyMember.model.js';
import Payment from '../models/Payment.model.js';
import WalletTransaction from '../models/WalletTransaction.model.js';
import User from '../models/User.model.js';
import { stripeService } from './stripe.service.js';
import { logAudit } from '../utils/auditLogger.js';
import { AppError } from '../utils/AppError.js';
import logger from '../utils/logger.js';

export const subscriptionService = {
  /**
   * Creates a Subscription document based on a SubscriptionPlan.
   * Does NOT handle family members, keeping it clean and reusable.
   */
  async createSubscriptionFromPlan(
    userId: string,
    plan: ISubscriptionPlan,
    options?: { session?: mongoose.ClientSession; status?: 'active' | 'expired' | 'cancelled' }
  ): Promise<ISubscription> {
    const session = options?.session;
    const status = options?.status || 'active';

    const startDate = new Date();
    let expiryDate: Date | null = null;
    if (plan.durationMonths !== null && plan.durationMonths !== undefined) {
      expiryDate = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + plan.durationMonths);
    }

    const planSnapshot = {
      price: plan.price,
      name: plan.name,
      durationMonths: plan.durationMonths,
      testDiscountPercent: plan.testDiscountPercent,
      freeHomeCollections: plan.freeHomeCollections,
      aiQuestionsPerMonth: plan.aiQuestionsPerMonth,
      maxFamilyMembers: plan.maxFamilyMembers,
    };

    const subData = {
      userId: new mongoose.Types.ObjectId(userId),
      planId: plan._id,
      status,
      startDate,
      expiryDate,
      autoRenew: false,
      activeFamilyMemberIds: [],
      needsFamilySelection: false,
      planSnapshot,
    };

    const [subscription] = await Subscription.create([subData], { session });
    return subscription;
  },

  /**
   * Initializes family members activation logic on an active subscription.
   */
  async initializeFamilyMembers(
    subscription: ISubscription,
    plan: ISubscriptionPlan,
    options?: { session?: mongoose.ClientSession }
  ): Promise<ISubscription> {
    const session = options?.session;
    const familyMembers = await FamilyMember.find({ userId: subscription.userId }).session(session || null);
    const totalFamilyCount = familyMembers.length;

    if (totalFamilyCount <= plan.maxFamilyMembers) {
      // Auto-select all family members as active
      subscription.activeFamilyMemberIds = familyMembers.map((m) => m._id as mongoose.Types.ObjectId);
      subscription.needsFamilySelection = false;
    } else {
      // Exceeds limit: require explicit user selection, lock everyone initially
      subscription.activeFamilyMemberIds = [];
      subscription.needsFamilySelection = true;
    }

    await subscription.save({ session });
    return subscription;
  },

  /**
   * Confirms a subscription payment intent and activates the subscription.
   * Can be safely called from both controllers and webhooks (idempotent).
   */
  async confirmSubscriptionPayment(
    userId: string,
    paymentIntentId: string,
    source: 'webhook' | 'confirm_api' = 'confirm_api'
  ): Promise<ISubscription> {
    logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] confirmSubscriptionPayment request received for Intent: ${paymentIntentId}`);
    // Atomically claim the payment
    const payment = await Payment.findOneAndUpdate(
      { patientId: userId, stripePaymentIntentId: paymentIntentId, status: { $in: ['pending', 'failed'] } },
      { $set: { status: 'succeeded', paidAt: new Date() } },
      { returnDocument: 'before' }
    );

    if (!payment) {
      // If it doesn't exist in pending state, check if it was already processed successfully
      const processedPayment = await Payment.findOne({
        patientId: userId,
        stripePaymentIntentId: paymentIntentId,
      });
      if (processedPayment && processedPayment.status === 'succeeded') {
        if (!processedPayment.subscriptionId) {
          logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Subscription activation in progress by competing thread for Intent: ${paymentIntentId}`);
          return { _id: 'in-progress' } as any;
        }
        const existingSub = await Subscription.findById(processedPayment.subscriptionId).populate('planId');
        if (!existingSub) {
          logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] Subscription record not found yet (activation in progress) for Intent: ${paymentIntentId}`);
          return { _id: 'in-progress' } as any;
        }
        return existingSub;
      }
      throw new AppError('Payment record not found or already processed (not in pending/failed state)', 404);
    }

    // Validate Stripe payment status (skip for zero-cost bypass)
    if (!payment.stripePaymentIntentId.startsWith('bypass_zero_amount')) {
      try {
        const stripeIntent = await stripeService.retrievePaymentIntent(paymentIntentId);
        if (stripeIntent.status !== 'succeeded') {
          throw new AppError('Stripe payment has not succeeded', 400);
        }
        await stripeService.handlePostPaymentCardSave(paymentIntentId);
      } catch (err) {
        // Rollback payment state
        await Payment.findOneAndUpdate(
          { stripePaymentIntentId: paymentIntentId },
          { $set: { status: 'pending', paidAt: null } }
        );
        throw err;
      }
    }

    const plan = await SubscriptionPlan.findById(payment.subscriptionPlanId);
    if (!plan) {
      // Rollback payment state
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: paymentIntentId },
        { $set: { status: 'pending', paidAt: null } }
      );
      throw new AppError('Subscription plan not found', 400);
    }

    let newSub: any;

    try {
      const session = await mongoose.startSession();
      await session.withTransaction(async () => {
        // 1. Expire existing active subscription
        const existingActive = await Subscription.findOne({
          userId,
          status: 'active',
        }).session(session);

        if (existingActive) {
          existingActive.status = 'expired';
          await existingActive.save({ session });
        }

        // 2. Deduct wallet balance if wallet covers any portion
        if (payment.walletAmountUsed > 0) {
          const patient = await User.findById(userId).session(session);
          if (patient) {
            patient.walletBalance = Math.max(0, patient.walletBalance - payment.walletAmountUsed);
            await patient.save({ session });

            await WalletTransaction.create([{
              userId: patient._id,
              type: 'debit',
              amount: payment.walletAmountUsed,
              reason: 'subscription_payment',
              note: `Debited for subscription ${plan.name}`,
            }], { session });
          }
        }

        // 3. Create new Subscription
        newSub = await subscriptionService.createSubscriptionFromPlan(
          userId,
          plan,
          { session, status: 'active' }
        );

        // 4. Initialize family members (migrate active family members if it was an upgrade)
        if (payment.proratedAmount > 0 && existingActive) {
          newSub = await subscriptionService.migrateFamilyMembersForUpgrade(newSub, existingActive, plan, { session });
        } else {
          newSub = await subscriptionService.initializeFamilyMembers(newSub, plan, { session });
        }

        // 5. Update Payment record to link subscriptionId (status was already succeeded)
        await Payment.findOneAndUpdate(
          { stripePaymentIntentId: paymentIntentId },
          { $set: { subscriptionId: newSub._id } },
          { session }
        );

        // 6. Log audit trail
        let auditAction: 'PURCHASE_SUBSCRIPTION' | 'UPGRADE_SUBSCRIPTION' | 'DOWNGRADE_SUBSCRIPTION' = 'PURCHASE_SUBSCRIPTION';
        if (existingActive) {
          const existingPlan = await SubscriptionPlan.findById(existingActive.planId);
          if (existingPlan) {
            auditAction = plan.price >= existingPlan.price ? 'UPGRADE_SUBSCRIPTION' : 'DOWNGRADE_SUBSCRIPTION';
          }
        }

        await logAudit({
          actorId: userId,
          actorRole: 'patient',
          action: auditAction,
          targetModel: 'Subscription',
          targetId: newSub._id.toString(),
          metadata: { planId: plan._id.toString(), planName: plan.name, paymentId: payment._id.toString() },
        });
      });
      await session.endSession();

      await newSub.populate('planId');
      logger.info(`[${source === 'webhook' ? 'Webhook' : 'Confirm Endpoint'}] confirmSubscriptionPayment completed successfully for Intent: ${paymentIntentId}`);
      return newSub;
    } catch (err) {
      // Rollback payment status if transaction failed
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: paymentIntentId },
        { $set: { status: 'pending', paidAt: null } }
      );
      throw err;
    }
  },

  /**
   * Calculates the remaining prorated daily value of an active subscription.
   */
  calculateRemainingValue(subscription: ISubscription): number {
    if (!subscription.expiryDate || subscription.planSnapshot.price === 0) {
      return 0;
    }
    const totalDuration = subscription.expiryDate.getTime() - subscription.startDate.getTime();
    const remainingDuration = subscription.expiryDate.getTime() - Date.now();
    if (remainingDuration <= 0 || totalDuration <= 0) {
      return 0;
    }
    const ratio = remainingDuration / totalDuration;
    return Math.max(0, Math.round(subscription.planSnapshot.price * ratio * 100) / 100);
  },

  /**
   * Migrates active family members from an old subscription to an upgraded subscription.
   */
  async migrateFamilyMembersForUpgrade(
    newSubscription: ISubscription,
    oldSubscription: ISubscription,
    plan: ISubscriptionPlan,
    options?: { session?: mongoose.ClientSession }
  ): Promise<ISubscription> {
    const session = options?.session;
    const oldActiveIds = oldSubscription.activeFamilyMemberIds || [];
    const migratedIds = oldActiveIds.slice(0, plan.maxFamilyMembers);

    const allFamilyMembers = await FamilyMember.find({ userId: newSubscription.userId }).session(session || null);

    if (migratedIds.length > 0) {
      newSubscription.activeFamilyMemberIds = migratedIds;
      if (allFamilyMembers.length <= plan.maxFamilyMembers) {
        newSubscription.activeFamilyMemberIds = allFamilyMembers.map((m) => m._id as mongoose.Types.ObjectId);
        newSubscription.needsFamilySelection = false;
      } else {
        newSubscription.needsFamilySelection = false;
      }
    } else {
      if (allFamilyMembers.length <= plan.maxFamilyMembers) {
        newSubscription.activeFamilyMemberIds = allFamilyMembers.map((m) => m._id as mongoose.Types.ObjectId);
        newSubscription.needsFamilySelection = false;
      } else {
        newSubscription.activeFamilyMemberIds = [];
        newSubscription.needsFamilySelection = true;
      }
    }

    await newSubscription.save({ session });
    return newSubscription;
  },
};
