import Stripe from 'stripe';
import { stripeConfig } from '../config/stripe.js';
import logger from '../utils/logger.js';

if (!stripeConfig.secretKey) {
  throw new Error('STRIPE_SECRET_KEY is required');
}
const stripe = new Stripe(stripeConfig.secretKey);

export const stripeService = {
  async createPaymentIntent(
    amountInCents: number,
    currency: string,
    bookingId: string,
    idempotencyKey?: string,
    metadata?: Record<string, string>
  ): Promise<{ id: string; client_secret: string | null }> {
    try {
      const intent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency: currency.toLowerCase(),
        metadata: { bookingId, ...metadata },
        automatic_payment_methods: {
          enabled: true,
        },
      }, {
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

  async retrievePaymentIntent(
    paymentIntentId: string
  ): Promise<{ status: string; client_secret: string | null; metadata?: Stripe.Metadata }> {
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
