import { splitMilestones } from './milestones';
import type { AssumedDefault, VividAlignmentBlueprint } from './types';

/**
 * Apply a stored swap locally. Amounts come from integer-cent deltas.
 * No network round trip is required for the buyer to see the new 50/50 split.
 */
export function applyAssumptionSwap(
  blueprint: VividAlignmentBlueprint,
  defaultId: string,
  swapId: string | null
): VividAlignmentBlueprint {
  const assumedDefaults = blueprint.assumedDefaults.map((item) => applySwap(item, defaultId, swapId));
  const delta = assumedDefaults.reduce((sum, item) => sum + item.priceDeltaCents, 0);
  const basePriceCents = blueprint.totalPriceCents - blueprint.assumedDefaults.reduce(
    (sum, item) => sum + item.priceDeltaCents,
    0
  );
  const totalPriceCents = basePriceCents + delta;
  const { firstMilestoneCents, secondMilestoneCents } = splitMilestones(totalPriceCents);
  return {
    ...blueprint,
    assumedDefaults,
    totalPriceCents,
    firstMilestoneCents,
    secondMilestoneCents,
  };
}

function applySwap(item: AssumedDefault, defaultId: string, swapId: string | null): AssumedDefault {
  if (item.id !== defaultId) return item;
  if (!swapId) {
    return { ...item, selectedSwapId: null, priceDeltaCents: 0 };
  }
  const swap = item.swaps.find((candidate) => candidate.id === swapId);
  if (!swap) {
    throw new Error(`Unknown swap ${swapId} for ${defaultId}`);
  }
  return { ...item, selectedSwapId: swap.id, priceDeltaCents: swap.priceDeltaCents };
}

export function blueprintWalkthrough(blueprint: VividAlignmentBlueprint): string {
  const included = blueprint.deliverables.map((item) => `${item.id}: ${item.label}`).join('; ');
  const excluded = blueprint.exclusions.join('; ');
  return [
    `Here is the alignment document for ${blueprint.businessName}.`,
    `Preview: ${blueprint.previewHeadline}.`,
    `Included: ${included}.`,
    `Not included: ${excluded}.`,
    `This plan includes ${blueprint.revisionsIncluded} free iterations.`,
    `The alignment document shows the total fixed price and the 50/50 amounts.`,
    `The first half is due now. The second half charges automatically when we deliver.`,
    `You can change the assumed choices until you approve.`,
  ].join(' ');
}
