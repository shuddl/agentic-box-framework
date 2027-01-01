/**
 * Buyer-facing label scan for the concierge contract.
 * Banned words: LLM, D1, schema, token, webhook, prompt.
 */

export const BANNED_BUYER_JARGON = /\b(LLM|D1|schema|token|webhook|prompt)\b/i;

export function assertBuyerCopy(labels: string[]): void {
  for (const label of labels) {
    const match = label.match(BANNED_BUYER_JARGON);
    if (match) {
      throw new Error(`Buyer copy contains banned jargon: ${match[0]}`);
    }
  }
}

export function collectBlueprintLabels(blueprint: {
  businessName: string;
  previewHeadline: string;
  deliverables: Array<{ id: string; label: string }>;
  exclusions: string[];
  assumedDefaults: Array<{
    label: string;
    choice: string;
    swaps: Array<{ label: string }>;
  }>;
}): string[] {
  return [
    blueprint.businessName,
    blueprint.previewHeadline,
    ...blueprint.deliverables.flatMap((item) => [item.id, item.label]),
    ...blueprint.exclusions,
    ...blueprint.assumedDefaults.flatMap((item) => [
      item.label,
      item.choice,
      ...item.swaps.map((swap) => swap.label),
    ]),
  ];
}
