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
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      return pi.status === 'succeeded';
    },

    async issueRefund(paymentIntentId: string) {
      return stripe.refunds.create({ payment_intent: paymentIntentId });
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
      // Look up existing customer by metadata
      const existing = await stripe.customers.list({ limit: 1 });
      const found = (await stripe.customers.search({ query: `metadata['userId']:'${userId}'` })).data[0];
      if (found) return found.id;
      const customer = await stripe.customers.create({
        metadata: { userId },
        ...(email ? { email } : {}),
      });
      return customer.id;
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
