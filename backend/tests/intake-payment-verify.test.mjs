import assert from 'node:assert/strict';
import test from 'node:test';

// Test the verification guard logic in isolation
function buildApproveGuard(stripeService, db) {
  return async (taskId, paymentIntentId) => {
    if (!paymentIntentId) return { ok: false, error: 'Payment required before approving build' };
    const payment = await db.findPayment(taskId, paymentIntentId);
    if (!payment) return { ok: false, error: 'Payment record not found' };
    const verified = await stripeService.verifyPayment(paymentIntentId);
    if (!verified) return { ok: false, error: 'Payment not yet confirmed by Stripe' };
    return { ok: true };
  };
}

const mockDb = {
  findPayment: async (taskId, piId) => piId === 'pi_success' ? { id: 'bp_1' } : null,
};
const mockStripe = {
  verifyPayment: async (piId) => piId === 'pi_success',
};

test('rejects approve without paymentIntentId', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', null);
  assert.equal(res.ok, false);
  assert.match(res.error, /Payment required/);
});

test('rejects approve when payment not in DB', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', 'pi_unknown');
  assert.equal(res.ok, false);
});

test('rejects approve when Stripe status not succeeded', async () => {
  const mockFailStripe = { verifyPayment: async () => false };
  const mockHasPayment = { findPayment: async () => ({ id: 'bp_1' }) };
  const guard = buildApproveGuard(mockFailStripe, mockHasPayment);
  const res = await guard('task_1', 'pi_pending');
  assert.equal(res.ok, false);
  assert.match(res.error, /not yet confirmed/);
});

test('approves when payment verified', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', 'pi_success');
  assert.equal(res.ok, true);
});
