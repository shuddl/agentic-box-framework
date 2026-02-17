import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RuntimeDualWrite,
  type RuntimeEventRecord,
  type RuntimeParityResult,
  type RuntimeSnapshotRecord,
} from '../src/orchestrator/runtime/RuntimeDualWrite';

class FakeRuntimeStore {
  public legacySnapshots: RuntimeSnapshotRecord[] = [];
  public v2Snapshots: RuntimeSnapshotRecord[] = [];
  public v2Events: RuntimeEventRecord[] = [];
  public parityRows: RuntimeParityResult[] = [];

  async writeLegacySnapshot(snapshot: RuntimeSnapshotRecord): Promise<void> {
    this.legacySnapshots.push(snapshot);
  }

  async writeV2Snapshot(snapshot: RuntimeSnapshotRecord): Promise<void> {
    this.v2Snapshots.push(snapshot);
  }

  async appendV2Event(event: RuntimeEventRecord): Promise<void> {
    this.v2Events.push(event);
  }

  async writeParityResult(result: RuntimeParityResult): Promise<void> {
    this.parityRows.push(result);
  }
}

test('writes snapshot to both legacy and runtime v2 stores', async () => {
  const store = new FakeRuntimeStore();
  const dualWrite = new RuntimeDualWrite(store);

  await dualWrite.persistSnapshot({
    taskId: 'task_1',
    sequence: 1,
    status: 'planning',
    checkpointState: 'running',
    currentStep: 0,
    totalSteps: 3,
    updatedAt: new Date('2026-02-17T00:00:00.000Z').toISOString(),
    payloadJson: '{"ok":true}',
  });

  assert.equal(store.legacySnapshots.length, 1);
  assert.equal(store.v2Snapshots.length, 1);
});

test('treats duplicate sequence numbers as idempotent for v2 events', async () => {
  const store = new FakeRuntimeStore();
  const dualWrite = new RuntimeDualWrite(store);
  const event: RuntimeEventRecord = {
    taskId: 'task_2',
    sequence: 7,
    eventType: 'status',
    payloadJson: '{"status":"planning"}',
    source: 'runtime_v2',
    runtimeVersion: 'v2',
    createdAt: new Date('2026-02-17T00:00:00.000Z').toISOString(),
  };

  await dualWrite.appendEvent(event);
  await dualWrite.appendEvent(event);

  assert.equal(store.v2Events.length, 1);
});

test('records parity mismatch for observability and release gates', async () => {
  const store = new FakeRuntimeStore();
  const dualWrite = new RuntimeDualWrite(store);

  await dualWrite.recordParity({
    taskId: 'task_3',
    sequence: 11,
    parityState: 'mismatch',
    details: 'current_step diverged',
    checkedAt: new Date('2026-02-17T00:00:00.000Z').toISOString(),
  });

  assert.equal(store.parityRows.length, 1);
  assert.equal(store.parityRows[0]?.parityState, 'mismatch');
});
