import assert from 'node:assert/strict';
import test from 'node:test';

// Extract the handler logic for unit testing
function buildPaymentIntentHandler(stripeService, db) {
  return async (taskId, userId, amountCents) => {
    // Verify task belongs to user
    const task = await db.findTask(taskId, userId);
    if (!task) return { status: 404, body: { error: 'Task not found' } };
    if (amountCents < 50) return { status: 400, body: { error: 'Invalid amount' } };

    const pi = await stripeService.createPaymentIntent(amountCents, taskId, userId);
    await db.insertPayment(taskId, userId, pi.id, amountCents);
    return { status: 200, body: { clientSecret: pi.client_secret, publishableKey: 'pk_test_xxx' } };
  };
}

const mockDb = {
  findTask: async (id, uid) => id === 'task_1' && uid === 'user_1' ? { id } : null,
  insertPayment: async () => {},
};
const mockStripe = {
  createPaymentIntent: async (cents) => ({ id: 'pi_1', client_secret: 'pi_1_secret' }),
};

test('returns 404 for unknown task', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_unknown', 'user_1', 1500);
  assert.equal(res.status, 404);
});

test('returns clientSecret on success', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_1', 'user_1', 1500);
  assert.equal(res.status, 200);
  assert.ok(res.body.clientSecret);
});

test('returns 400 for invalid amount', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_1', 'user_1', 10);
  assert.equal(res.status, 400);
});
