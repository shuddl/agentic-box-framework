import type { CanonicalSpec } from '../../../backend/src/orchestrator/canonical-spec';
import { blueprintWalkthrough } from '../shared/blueprint';
import { splitMilestones } from '../shared/milestones';
import { assertBuyerCopy, collectBlueprintLabels } from '../shared/jargon';
import type { AssumedDefault, VividAlignmentBlueprint } from '../shared/types';

export interface CompileAlignmentInput {
  businessName: string;
  requestText: string;
  answers: string[];
  modelPriceCents: number;
}

/**
 * Assumptions:
 * - The model prices the request. modelPriceCents is the compiled total before swaps.
 * - Stack, layout, hosting, auth, and responsive behavior are inferred as plain-English defaults.
 * - Each default carries 1-2 swap alternatives with integer-cent deltas.
 * - Buyers get 3 free iterations.
 */
export async function compileAlignment(input: CompileAlignmentInput): Promise<{
  canonicalSpec: CanonicalSpec;
  blueprint: VividAlignmentBlueprint;
}> {
  const businessName = input.businessName.trim() || 'Your business';
  const requestText = input.requestText.trim();
  const finishedWork = (input.answers[1] || '').trim();
  const inclusions = (input.answers[2] || '').trim();
  const { firstMilestoneCents, secondMilestoneCents } = splitMilestones(input.modelPriceCents);

  const deliverables = buildDeliverables(businessName, requestText, finishedWork);
  const exclusions = buildExclusions(inclusions);
  const assumedDefaults = buildAssumedDefaults();
  const previewHeadline = finishedWork
    ? `${finishedWork.replace(/\.$/, '')} for ${businessName}`
    : `${businessName} — ${requestText}`;

  const blueprint: VividAlignmentBlueprint = {
    businessName,
    previewHeadline,
    deliverables,
    exclusions,
    assumedDefaults,
    totalPriceCents: input.modelPriceCents,
    firstMilestoneCents,
    secondMilestoneCents,
    revisionsIncluded: 3,
  };

  assertBuyerCopy(collectBlueprintLabels(blueprint));

  const canonicalSpec: CanonicalSpec = {
    version: '1.0',
    productName: businessName,
    oneLiner: previewHeadline,
    designPhilosophy: 'editorial_precision',
    pages: [
      {
        name: 'Home',
        route: '/',
        purpose: `Show ${businessName} and the agreed finished work`,
        sections: [
          { name: 'Headline', description: previewHeadline },
          { name: 'Offer', description: deliverables[0]?.label || requestText },
        ],
        priority: 'must_have',
      },
    ],
    phaseGates: [
      {
        phase: 1,
        name: 'Aligned delivery',
        description: 'Build the agreed finished work',
        deliverables: deliverables.map((item) => item.label),
        acceptanceCriteria: deliverables.map((item) => item.label),
        checkpoint: true,
      },
    ],
    designTokens: { accent: '#3b82f6' },
    fontImports: '',
    hasDataLayer: /book|account|portal|store/i.test(requestText),
    hasAuth: /sign in|account|portal/i.test(requestText),
    estimatedTokens: 0,
    priceCents: input.modelPriceCents,
    outOfScope: exclusions,
    successDefinition: finishedWork || `Finished work for ${businessName} matches the agreed request`,
  };

  return { canonicalSpec, blueprint };
}

function buildDeliverables(businessName: string, requestText: string, finishedWork: string) {
  const items = [
    `A finished result for ${businessName} that matches the request`,
    finishedWork || `Customers can use the finished work for ${businessName}`,
    `The agreed request completed: ${requestText}`,
  ];
  if (/menu/i.test(requestText)) {
    items[1] = `${businessName} menu that customers can read`;
  }
  if (/book/i.test(requestText)) {
    items.push(`A booking path customers can use for ${businessName}`);
  }
  return items.slice(0, Math.max(3, items.length)).map((label, index) => ({
    id: `DELIV-0${index + 1}`,
    label,
  }));
}

function buildExclusions(inclusions: string): string[] {
  const exclusions = [
    'Ongoing monthly marketing after delivery',
    'Work that was not listed in this alignment document',
    'A custom domain until the second payment',
  ];
  if (/no online store|leave out.*store|not.*store/i.test(inclusions)) {
    exclusions.unshift('Online store checkout');
  } else if (inclusions) {
    exclusions.unshift(`Anything you asked to leave out: ${inclusions}`);
  }
  return exclusions.slice(0, Math.max(3, exclusions.length));
}

function buildAssumedDefaults(): AssumedDefault[] {
  return [
    {
      id: 'stack',
      label: 'How it is built',
      choice: 'A standard setup that is ready for customers to use',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [
        { id: 'simple-files', label: 'A simpler file-based version', priceDeltaCents: -3000 },
      ],
    },
    {
      id: 'layout',
      label: 'Page layout',
      choice: 'A clear home page with the main offer up front',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [
        { id: 'multi-page', label: 'Separate pages for each main section', priceDeltaCents: 4000 },
        { id: 'one-pager', label: 'A single scrolling page', priceDeltaCents: -1500 },
      ],
    },
    {
      id: 'hosting',
      label: 'Where it lives',
      choice: 'Hosted online so people can open it in a browser',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [
        { id: 'files', label: 'Deliver the files for you to host', priceDeltaCents: -2000 },
      ],
    },
    {
      id: 'auth',
      label: 'Customer accounts',
      choice: 'No customer accounts unless the request needs them',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [
        { id: 'accounts', label: 'Let returning customers sign in', priceDeltaCents: 6000 },
      ],
    },
    {
      id: 'responsive',
      label: 'Phone and desktop',
      choice: 'Looks right on phones and computers',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [
        { id: 'desktop', label: 'Desktop-first layout only', priceDeltaCents: -1500 },
      ],
    },
  ];
}

export function prdReviewReconnect(intake: {
  consultantPhase?: string;
  prdApproved?: boolean;
  userFacingProposal?: {
    priceCents: number;
    alignmentBlueprint?: VividAlignmentBlueprint;
  };
}): {
  walkthrough: string | null;
  proposal: { priceCents: number; alignmentBlueprint?: VividAlignmentBlueprint };
  priceCents: number;
} | null {
  if (intake.prdApproved || intake.consultantPhase !== 'PRD_REVIEW' || !intake.userFacingProposal) {
    return null;
  }
  const blueprint = intake.userFacingProposal.alignmentBlueprint;
  return {
    walkthrough: blueprint ? blueprintWalkthrough(blueprint) : null,
    proposal: intake.userFacingProposal,
    priceCents: blueprint?.totalPriceCents ?? intake.userFacingProposal.priceCents,
  };
}

export function parseGuidedIntake(instruction: string): {
  businessName: string;
  requestText: string;
  answers: string[];
} | null {
  const businessMatch = instruction.match(/Business name:\s*(.+?)\./i);
  const finishedMatch = instruction.match(/Finished work:\s*(.+?)\./i);
  const includeMatch = instruction.match(/Include or leave out:\s*(.+?)\.?$/i);
  if (!businessMatch) return null;
  const businessName = businessMatch[1].trim();
  const requestText = instruction
    .replace(/Category:\s*.+?\.\s*/i, '')
    .replace(/Business name:\s*.+?\.\s*/i, '')
    .replace(/Finished work:\s*.+?\.\s*/i, '')
    .replace(/Include or leave out:\s*.+$/i, '')
    .trim() || instruction;
  return {
    businessName,
    requestText,
    answers: [
      businessName,
      finishedMatch?.[1]?.trim() || '',
      includeMatch?.[1]?.trim() || '',
    ],
  };
}
