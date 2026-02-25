import assert from 'node:assert/strict';
import test from 'node:test';

// Mock Stripe SDK
const mockStripe = {
  paymentIntents: {
    create: async (params) => ({
      id: 'pi_test_123',
      client_secret: 'pi_test_123_secret_abc',
      status: 'requires_payment_method',
      amount: params.amount,
    }),
    retrieve: async (id) => ({
      id,
      status: 'succeeded',
      amount: 1500,
    }),
  },
  refunds: {
    create: async (params) => ({
      id: 're_test_123',
      status: 'succeeded',
      payment_intent: params.payment_intent,
    }),
  },
};

// Inline the service logic for testing without Cloudflare bindings
function createStripeService(stripe) {
  return {
    async createPaymentIntent(amountCents, taskId, userId) {
      if (amountCents < 50) throw new Error('Amount must be at least $0.50');
      return stripe.paymentIntents.create({
        amount: amountCents,
        currency: 'usd',
        metadata: { taskId, userId },
      });
    },
    async verifyPayment(paymentIntentId) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      return pi.status === 'succeeded';
    },
    async issueRefund(paymentIntentId) {
      return stripe.refunds.create({ payment_intent: paymentIntentId });
    },
  };
}

test('createPaymentIntent returns clientSecret', async () => {
  const svc = createStripeService(mockStripe);
  const pi = await svc.createPaymentIntent(1500, 'task_1', 'user_1');
  assert.equal(pi.id, 'pi_test_123');
  assert.ok(pi.client_secret);
});

test('createPaymentIntent rejects amount below 50 cents', async () => {
  const svc = createStripeService(mockStripe);
  await assert.rejects(() => svc.createPaymentIntent(10, 'task_1', 'user_1'), /at least/);
});

test('verifyPayment returns true when succeeded', async () => {
  const svc = createStripeService(mockStripe);
  const ok = await svc.verifyPayment('pi_test_123');
  assert.equal(ok, true);
});

test('issueRefund creates refund for payment intent', async () => {
  const svc = createStripeService(mockStripe);
  const refund = await svc.issueRefund('pi_test_123');
  assert.equal(refund.payment_intent, 'pi_test_123');
});
