/**
 * Prompt context compaction — keeps context within token bounds.
 *
 * Assumptions:
 *   - 1 token ≈ 4 characters (conservative estimate for English text + code)
 *   - Execution log entries older than last 5 are summarized, not dropped
 *   - Output data entries are truncated to maxPerEntry tokens each
 *   - Build artifacts (generated code) are never passed as raw context
 */

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

interface CompactParams {
  executionLog: Array<{
    timestamp: string;
    stepNumber: number;
    action: string;
    status: string;
    message: string;
    tokensUsed?: number;
  }>;
  outputData: Record<string, unknown>;
  maxTotalTokens: number;
  maxPerEntry: number;
}

export function compactContext(params: CompactParams): string {
  const { executionLog, outputData, maxTotalTokens, maxPerEntry } = params;
  const maxChars = maxTotalTokens * 4;
  const maxEntryChars = maxPerEntry * 4;

  // Compact execution log — last 5 entries full, older ones summarized
  const recentLog = executionLog.slice(-5);
  const olderLog = executionLog.slice(0, -5);

  let logSection = '';
  if (olderLog.length > 0) {
    const completed = olderLog.filter(e => e.status === 'completed').length;
    const failed = olderLog.filter(e => e.status === 'failed').length;
    logSection += `[Prior steps: ${completed} completed, ${failed} failed]\n`;
  }
  for (const entry of recentLog) {
    logSection += `[${entry.timestamp}] Step ${entry.stepNumber} (${entry.action}): ${entry.status} — ${entry.message}\n`;
  }

  // Compact output data — truncate each entry
  let outputSection = '';
  const entries = Object.entries(outputData);
  // Keep last 3 entries, summarize older ones
  const recentEntries = entries.slice(-3);
  for (const [key, value] of recentEntries) {
    const serialized = JSON.stringify(value);
    const truncated = serialized.length > maxEntryChars
      ? serialized.slice(0, maxEntryChars) + '...[truncated]'
      : serialized;
    outputSection += `${key}: ${truncated}\n`;
  }

  let result = logSection + '\nOUTPUTS:\n' + outputSection;

  // Final truncation if still over budget
  if (result.length > maxChars) {
    result = result.slice(0, maxChars) + '\n...[context compacted to fit budget]';
  }

  return result;
}
