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
        mode: 'subscription',
        line_items: [{ price: opts.priceId, quantity: 1 }],
        success_url: opts.successUrl,
        cancel_url: opts.cancelUrl,
        metadata: opts.metadata,
      });
    },
  };
}
