import Stripe from 'stripe';
import { stripeConfig } from '../config/stripe.js';
import logger from '../utils/logger.js';
import User from '../models/User.model.js';

if (!stripeConfig.secretKey) {
  throw new Error('STRIPE_SECRET_KEY is required');
}
const stripe = new Stripe(stripeConfig.secretKey);

export interface ISavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
}

export const stripeService = {
  async getOrCreateCustomer(userId: string, email: string, name: string): Promise<string> {
    try {
      const user = await User.findById(userId);
      if (user?.stripeCustomerId) {
        return user.stripeCustomerId;
      }

      const customer = await stripe.customers.create({
        email: email.toLowerCase(),
        name,
        metadata: {
          userId,
        },
      });

      if (user) {
        user.stripeCustomerId = customer.id;
        await user.save();
      }

      logger.info(`[Stripe Service] Created Stripe customer ${customer.id} for user ${userId}`);
      return customer.id;
    } catch (error) {
      logger.error(`[Stripe Service] Error in getOrCreateCustomer for user ${userId}:`, error);
      throw error;
    }
  },

  async createPaymentIntent(
    amountInCents: number,
    currency: string,
    bookingId: string,
    idempotencyKey?: string,
    metadata?: Record<string, string>,
    customerId?: string,
    saveCard?: boolean
  ): Promise<{ id: string; client_secret: string | null }> {
    try {
      const params: Stripe.PaymentIntentCreateParams = {
        amount: amountInCents,
        currency: currency.toLowerCase(),
        metadata: { bookingId, ...metadata },
        automatic_payment_methods: {
          enabled: true,
        },
      };

      if (customerId) {
        params.customer = customerId;
        if (saveCard) {
          params.setup_future_usage = 'off_session';
        }
      }

      const intent = await stripe.paymentIntents.create(params, {
        idempotencyKey,
      });
      return {
        id: intent.id,
        client_secret: intent.client_secret,
      };
    } catch (error) {
      logger.error('Error creating Stripe PaymentIntent:', error);
      throw error;
    }
  },

  async createSetupIntent(customerId: string): Promise<{ id: string; client_secret: string | null }> {
    try {
      const setupIntent = await stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ['card'],
        usage: 'off_session',
      });
      return {
        id: setupIntent.id,
        client_secret: setupIntent.client_secret,
      };
    } catch (error) {
      logger.error(`[Stripe Service] Error creating SetupIntent for customer ${customerId}:`, error);
      throw error;
    }
  },

  async listSavedCards(customerId: string): Promise<ISavedCard[]> {
    try {
      const [paymentMethods, customer] = await Promise.all([
        stripe.paymentMethods.list({
          customer: customerId,
          type: 'card',
        }),
        stripe.customers.retrieve(customerId),
      ]);

      const defaultPaymentMethodId =
        customer && !customer.deleted && customer.invoice_settings?.default_payment_method
          ? (typeof customer.invoice_settings.default_payment_method === 'string'
              ? customer.invoice_settings.default_payment_method
              : customer.invoice_settings.default_payment_method.id)
          : null;

      const cards: ISavedCard[] = paymentMethods.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand || 'unknown',
        last4: pm.card?.last4 || '****',
        expMonth: pm.card?.exp_month || 0,
        expYear: pm.card?.exp_year || 0,
        isDefault: defaultPaymentMethodId ? pm.id === defaultPaymentMethodId : false,
      }));

      // If no default was explicitly set on customer, treat the first card as default
      if (cards.length > 0 && !cards.some((c) => c.isDefault)) {
        cards[0].isDefault = true;
      }

      return cards;
    } catch (error) {
      logger.error(`[Stripe Service] Error listing saved cards for customer ${customerId}:`, error);
      throw error;
    }
  },

  async setDefaultCard(customerId: string, paymentMethodId: string): Promise<void> {
    try {
      await stripe.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      });
      logger.info(`[Stripe Service] Set default payment method ${paymentMethodId} for customer ${customerId}`);
    } catch (error) {
      logger.error(`[Stripe Service] Error setting default payment method for customer ${customerId}:`, error);
      throw error;
    }
  },

  async detachCard(customerId: string, paymentMethodId: string): Promise<{ nextDefaultCardId: string | null }> {
    try {
      const customer = await stripe.customers.retrieve(customerId);
      const isCurrentlyDefault =
        customer && !customer.deleted && customer.invoice_settings?.default_payment_method === paymentMethodId;

      await stripe.paymentMethods.detach(paymentMethodId);
      logger.info(`[Stripe Service] Detached payment method ${paymentMethodId} from customer ${customerId}`);

      let nextDefaultCardId: string | null = null;
      if (isCurrentlyDefault) {
        // Find remaining cards
        const remaining = await stripe.paymentMethods.list({
          customer: customerId,
          type: 'card',
        });

        if (remaining.data.length > 0) {
          nextDefaultCardId = remaining.data[0].id;
          await stripe.customers.update(customerId, {
            invoice_settings: {
              default_payment_method: nextDefaultCardId,
            },
          });
          logger.info(`[Stripe Service] Promoted ${nextDefaultCardId} to new default card for customer ${customerId}`);
        } else {
          await stripe.customers.update(customerId, {
            invoice_settings: {
              default_payment_method: '',
            },
          });
        }
      }

      return { nextDefaultCardId };
    } catch (error) {
      logger.error(`[Stripe Service] Error detaching payment method for customer ${customerId}:`, error);
      throw error;
    }
  },

  async updatePaymentIntent(
    paymentIntentId: string,
    params: Stripe.PaymentIntentUpdateParams
  ): Promise<void> {
    try {
      await stripe.paymentIntents.update(paymentIntentId, params);
      logger.info(`[Stripe Service] Updated PaymentIntent ${paymentIntentId}`);
    } catch (error) {
      logger.warn(`[Stripe Service] Failed to update PaymentIntent ${paymentIntentId}:`, error);
    }
  },

  async handlePostPaymentCardSave(paymentIntentId: string): Promise<void> {
    try {
      const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (!intent || !intent.customer || !intent.payment_method) {
        return;
      }

      const customerId = typeof intent.customer === 'string' ? intent.customer : intent.customer.id;
      const pmId = typeof intent.payment_method === 'string' ? intent.payment_method : intent.payment_method.id;

      // Check customer's current default card
      const customer = await stripe.customers.retrieve(customerId);
      if (customer && !customer.deleted && !customer.invoice_settings?.default_payment_method) {
        await stripe.customers.update(customerId, {
          invoice_settings: {
            default_payment_method: pmId,
          },
        });
        logger.info(`[Stripe Service] Set new payment method ${pmId} as default for customer ${customerId}`);
      }
    } catch (error) {
      logger.warn(`[Stripe Service] Error in handlePostPaymentCardSave for Intent ${paymentIntentId}:`, error);
    }
  },

  async retrievePaymentIntent(
    paymentIntentId: string
  ): Promise<{
    status: string;
    client_secret: string | null;
    metadata?: Stripe.Metadata;
    customer?: string | Stripe.Customer | Stripe.DeletedCustomer | null;
    payment_method?: string | Stripe.PaymentMethod | null;
  }> {
    const maxRetries = 5;
    const delayMs = 500;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
        logger.info(`[Stripe Service] Retrieve PaymentIntent ${paymentIntentId} status: ${intent.status} (attempt ${attempt}/${maxRetries})`);

        if (intent.status === 'succeeded' || attempt === maxRetries) {
          return {
            status: intent.status,
            client_secret: intent.client_secret,
            metadata: intent.metadata,
            customer: intent.customer,
            payment_method: intent.payment_method,
          };
        }

        await new Promise((resolve) => setTimeout(resolve, delayMs));
      } catch (error) {
        logger.error(`Error retrieving Stripe PaymentIntent (attempt ${attempt}/${maxRetries}):`, error);
        if (attempt === maxRetries) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    throw new Error('Unexpected retrieve termination');
  },
};

