/**
 * Static audience/investor profile data used by the presentation pipeline.
 * Extracted from TaskOrchestrator to reduce file size.
 */

export interface AudienceProfile {
  label: string;
  priorBeliefs: string;
  riskBias: string;
  dominantFears: string[];
}

export const INVESTOR_PROFILES: Record<string, AudienceProfile> = {
  seed: {
    label: 'Seed-Stage Investor',
    priorBeliefs: 'Teams matter more than traction at this stage. Story and vision are signals.',
    riskBias: 'Accepts high execution risk. Fears founder mismatch and market size issues.',
    dominantFears: ['founder-market fit', 'market too small', 'feature not product'],
  },
  series_a: {
    label: 'Series A Investor',
    priorBeliefs: 'Needs evidence of product-market fit. Traction metrics are paramount.',
    riskBias: 'Moderate risk tolerance. Fears capital inefficiency and slow growth.',
    dominantFears: ['weak unit economics', 'no clear moat', 'high burn with low growth'],
  },
  series_b: {
    label: 'Series B+ Investor',
    priorBeliefs: 'Expects proven model and path to profitability. Market leadership matters.',
    riskBias: 'Low risk tolerance. Fears competitive threats and margin compression.',
    dominantFears: ['market saturation', 'competition from incumbents', 'inability to scale ops'],
  },
  angel: {
    label: 'Angel Investor',
    priorBeliefs: 'Invests in people and ideas. Wants to feel the founder passion.',
    riskBias: 'Highest risk tolerance. Fears wasted time more than lost capital.',
    dominantFears: ['uncommitted founder', 'unclear problem', 'no personal conviction'],
  },
};

export const AUDIENCE_PROFILES: Record<string, AudienceProfile> = {
  internal: {
    label: 'Internal Team',
    priorBeliefs: 'Familiar with the project and company context. Looking for updates and alignment.',
    riskBias: 'Low tolerance for internal misalignment. Fears project delays and resource misallocation.',
    dominantFears: ['scope creep', 'unclear goals', 'lack of progress'],
  },
  external: {
    label: 'External General',
    priorBeliefs: 'May not be familiar with the topic. Looking for a clear and compelling story.',
    riskBias: 'Varies depending on the audience. Generally, fears confusion and lack of clarity.',
    dominantFears: ['confusing message', 'lack of clear call to action', 'unprofessional design'],
  },
  investor: {
    label: 'Investors',
    priorBeliefs: 'Teams matter more than traction at this stage. Story and vision are signals.',
    riskBias: 'Accepts high execution risk. Fears founder mismatch and market size issues.',
    dominantFears: ['founder-market fit', 'market too small', 'feature not product'],
  },
};
