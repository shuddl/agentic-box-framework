export function splitMilestones(totalPriceCents: number): {
  firstMilestoneCents: number;
  secondMilestoneCents: number;
} {
  if (!Number.isInteger(totalPriceCents) || totalPriceCents < 50) {
    throw new Error('Total price must be integer cents of at least 50.');
  }
  const firstMilestoneCents = Math.ceil(totalPriceCents / 2);
  return { firstMilestoneCents, secondMilestoneCents: totalPriceCents - firstMilestoneCents };
}
