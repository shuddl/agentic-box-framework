export interface RuntimeSnapshotRecord {
  taskId: string;
  sequence: number;
  status: string;
  checkpointState: string;
  currentStep: number;
  totalSteps: number;
  updatedAt: string;
  payloadJson: string;
  planJson?: string;
  outputDataJson?: string;
  artifactsJson?: string;
  executionLogJson?: string;
  tokensUsed?: number;
  costCents?: number;
  checkpointMode?: string;
  requirementsJson?: string;
  canonicalPrd?: string;
  activePhase?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
}

export interface RuntimeEventRecord {
  taskId: string;
  sequence: number;
  eventType: string;
  payloadJson: string;
  source: 'legacy' | 'runtime_v2';
  runtimeVersion: 'v1' | 'v2';
  createdAt: string;
}

export interface RuntimeParityResult {
  taskId: string;
  sequence: number;
  parityState: 'match' | 'mismatch' | 'unknown';
  details: string;
  checkedAt: string;
}

export interface RuntimeDualWriteStore {
  writeLegacySnapshot(snapshot: RuntimeSnapshotRecord): Promise<void>;
  writeV2Snapshot(snapshot: RuntimeSnapshotRecord): Promise<void>;
  appendV2Event(event: RuntimeEventRecord): Promise<void>;
  writeParityResult(result: RuntimeParityResult): Promise<void>;
  compareSnapshots?(snapshot: RuntimeSnapshotRecord): Promise<RuntimeParityResult>;
}

export class RuntimeDualWrite {
  private eventKeys = new Set<string>();

  constructor(private readonly store: RuntimeDualWriteStore) {}

  async persistSnapshot(snapshot: RuntimeSnapshotRecord): Promise<RuntimeParityResult> {
    await Promise.all([this.store.writeLegacySnapshot(snapshot), this.store.writeV2Snapshot(snapshot)]);

    const parity = this.store.compareSnapshots
      ? await this.store.compareSnapshots(snapshot)
      : {
          taskId: snapshot.taskId,
          sequence: snapshot.sequence,
          parityState: 'unknown' as const,
          details: 'Parity comparison unavailable',
          checkedAt: snapshot.updatedAt,
        };

    await this.store.writeParityResult(parity);
    return parity;
  }

  async appendEvent(event: RuntimeEventRecord): Promise<boolean> {
    const idempotencyKey = `${event.taskId}:${event.sequence}:${event.eventType}`;
    if (this.eventKeys.has(idempotencyKey)) return false;
    this.eventKeys.add(idempotencyKey);
    await this.store.appendV2Event(event);
    return true;
  }

  async recordParity(result: RuntimeParityResult): Promise<void> {
    await this.store.writeParityResult(result);
  }
}

export class D1RuntimeDualWriteStore implements RuntimeDualWriteStore {
  constructor(
    private readonly db: D1Database,
    private readonly options: { enableV2Writes: boolean } = { enableV2Writes: true }
  ) {}

  async writeLegacySnapshot(snapshot: RuntimeSnapshotRecord): Promise<void> {
    await this.db
      .prepare(
        `UPDATE tasks SET status=?, plan=?, current_step=?, total_steps=?, output_data=?, artifacts=?, execution_log=?, llm_tokens_used=?, cost_cents=?, checkpoint_mode=?, requirements_json=?, canonical_prd=?, active_phase=?, checkpoint_state=?, started_at=?, completed_at=?, error_message=?, updated_at=? WHERE id=?`
      )
      .bind(
        snapshot.status,
        snapshot.planJson || 'null',
        snapshot.currentStep,
        snapshot.totalSteps,
        snapshot.outputDataJson || '{}',
        snapshot.artifactsJson || '[]',
        snapshot.executionLogJson || '[]',
        snapshot.tokensUsed || 0,
        snapshot.costCents || 0,
        snapshot.checkpointMode || 'phase',
        snapshot.requirementsJson || '{}',
        snapshot.canonicalPrd || '',
        snapshot.activePhase || 'define',
        snapshot.checkpointState,
        snapshot.startedAt || null,
        snapshot.completedAt || null,
        snapshot.errorMessage || null,
        snapshot.updatedAt,
        snapshot.taskId
      )
      .run();
  }

  async writeV2Snapshot(snapshot: RuntimeSnapshotRecord): Promise<void> {
    if (!this.options.enableV2Writes) return;
    await this.db
      .prepare(
        `INSERT INTO runtime_task_state_v2 (task_id, sequence, status, checkpoint_state, current_step, total_steps, payload_json, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(task_id) DO UPDATE SET
           sequence=excluded.sequence,
           status=excluded.status,
           checkpoint_state=excluded.checkpoint_state,
           current_step=excluded.current_step,
           total_steps=excluded.total_steps,
           payload_json=excluded.payload_json,
           updated_at=excluded.updated_at`
      )
      .bind(
        snapshot.taskId,
        snapshot.sequence,
        snapshot.status,
        snapshot.checkpointState,
        snapshot.currentStep,
        snapshot.totalSteps,
        snapshot.payloadJson,
        snapshot.updatedAt,
        snapshot.updatedAt
      )
      .run();
  }

  async appendV2Event(event: RuntimeEventRecord): Promise<void> {
    if (!this.options.enableV2Writes) return;
    await this.db
      .prepare(
        `INSERT INTO runtime_task_events_v2 (task_id, sequence, event_type, payload_json, runtime_version, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(task_id, sequence, event_type) DO NOTHING`
      )
      .bind(
        event.taskId,
        event.sequence,
        event.eventType,
        event.payloadJson,
        event.runtimeVersion,
        event.source,
        event.createdAt
      )
      .run();
  }

  async writeParityResult(result: RuntimeParityResult): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO runtime_parity_checks (task_id, sequence, parity_state, details, checked_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(task_id, sequence) DO UPDATE SET
           parity_state=excluded.parity_state,
           details=excluded.details,
           checked_at=excluded.checked_at`
      )
      .bind(result.taskId, result.sequence, result.parityState, result.details, result.checkedAt)
      .run();
  }

  async compareSnapshots(snapshot: RuntimeSnapshotRecord): Promise<RuntimeParityResult> {
    if (!this.options.enableV2Writes) {
      return {
        taskId: snapshot.taskId,
        sequence: snapshot.sequence,
        parityState: 'unknown',
        details: 'runtime_v2 writes disabled',
        checkedAt: snapshot.updatedAt,
      };
    }

    const row = await this.db
      .prepare(
        'SELECT sequence, status, checkpoint_state, current_step, total_steps FROM runtime_task_state_v2 WHERE task_id = ?'
      )
      .bind(snapshot.taskId)
      .first<{
        sequence: number;
        status: string;
        checkpoint_state: string;
        current_step: number;
        total_steps: number;
      }>();

    if (!row) {
      return {
        taskId: snapshot.taskId,
        sequence: snapshot.sequence,
        parityState: 'mismatch',
        details: 'runtime_task_state_v2 row missing',
        checkedAt: snapshot.updatedAt,
      };
    }

    const mismatchReasons: string[] = [];
    if (Number(row.sequence) !== Number(snapshot.sequence)) mismatchReasons.push('sequence');
    if (String(row.status) !== String(snapshot.status)) mismatchReasons.push('status');
    if (String(row.checkpoint_state) !== String(snapshot.checkpointState)) mismatchReasons.push('checkpoint_state');
    if (Number(row.current_step) !== Number(snapshot.currentStep)) mismatchReasons.push('current_step');
    if (Number(row.total_steps) !== Number(snapshot.totalSteps)) mismatchReasons.push('total_steps');

    return {
      taskId: snapshot.taskId,
      sequence: snapshot.sequence,
      parityState: mismatchReasons.length > 0 ? 'mismatch' : 'match',
      details: mismatchReasons.length > 0 ? `Mismatch: ${mismatchReasons.join(', ')}` : 'Legacy and runtime_v2 in sync',
      checkedAt: snapshot.updatedAt,
    };
  }
}
