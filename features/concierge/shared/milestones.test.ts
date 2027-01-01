import { describe, expect, it } from 'vitest';
import { splitMilestones } from './milestones';

describe('splitMilestones', () => {
  it('ceils the first half and assigns the remainder to the second', () => {
    expect(splitMilestones(30000)).toEqual({ firstMilestoneCents: 15000, secondMilestoneCents: 15000 });
    expect(splitMilestones(30001)).toEqual({ firstMilestoneCents: 15001, secondMilestoneCents: 15000 });
  });

  it('rejects non-integer or sub-minimum totals', () => {
    expect(() => splitMilestones(49)).toThrow(/integer cents/);
    expect(() => splitMilestones(10.5)).toThrow(/integer cents/);
  });
});
