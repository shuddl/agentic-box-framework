import Stripe from 'stripe';

export interface AddonCheckoutOptions {
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}

export interface StripeService {
  createPaymentIntent(amountCents: number, taskId: string, userId: string): Promise<Stripe.PaymentIntent>;
  verifyPayment(paymentIntentId: string): Promise<boolean>;
  issueRefund(paymentIntentId: string): Promise<Stripe.Refund>;
  createAddonCheckoutSession(opts: AddonCheckoutOptions): Promise<Stripe.Checkout.Session>;
  createHostingSubscription(customerId: string, hostingPriceId: string, taskId: string): Promise<Stripe.Subscription>;
  cancelSubscription(subscriptionId: string): Promise<Stripe.Subscription>;
  getOrCreateCustomer(userId: string, email?: string): Promise<string>;
}

export function createStripeService(secretKey: string): StripeService {
  const stripe = new Stripe(secretKey, {
    apiVersion: '2025-02-24.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  });

  return {
    async createPaymentIntent(amountCents: number, taskId: string, userId: string) {
      if (amountCents < 50) throw new Error('Amount must be at least $0.50');
      return stripe.paymentIntents.create({
        amount: amountCents,
        currency: 'usd',
        metadata: { taskId, userId },
        automatic_payment_methods: { enabled: true },
      });
    },

    async verifyPayment(paymentIntentId: string) {
      try {
        const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
        return pi.status === 'succeeded';
      } catch (err) {
        console.error('[stripe] verifyPayment failed:', err instanceof Error ? err.message : err);
        return false;
      }
    },

    async issueRefund(paymentIntentId: string) {
      try {
        return await stripe.refunds.create({ payment_intent: paymentIntentId });
      } catch (err) {
        console.error('[stripe] issueRefund failed:', err instanceof Error ? err.message : err);
        throw new Error(`Refund failed for payment ${paymentIntentId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async createAddonCheckoutSession(opts: AddonCheckoutOptions) {
      return stripe.checkout.sessions.create({
        mode: 'payment', // Add-ons are one-time purchases
        line_items: [{ price: opts.priceId, quantity: 1 }],
        success_url: opts.successUrl,
        cancel_url: opts.cancelUrl,
        metadata: opts.metadata,
      });
    },

    async getOrCreateCustomer(userId: string, email?: string) {
      try {
        // Search for existing customer by userId metadata
        const searchResult = await stripe.customers.search({
          query: `metadata['userId']:'${userId}'`,
        });
        if (searchResult.data.length > 0) {
          return searchResult.data[0].id;
        }
        // No existing customer found — create one
        const customer = await stripe.customers.create({
          metadata: { userId },
          ...(email ? { email } : {}),
        });
        return customer.id;
      } catch (err) {
        console.error('[stripe] getOrCreateCustomer failed:', err instanceof Error ? err.message : err);
        throw new Error(`Failed to get or create Stripe customer for user ${userId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async createHostingSubscription(customerId: string, hostingPriceId: string, taskId: string) {
      return stripe.subscriptions.create({
        customer: customerId,
        items: [{ price: hostingPriceId }],
        metadata: { taskId },
      });
    },

    async cancelSubscription(subscriptionId: string) {
      return stripe.subscriptions.cancel(subscriptionId);
    },
  };
}
