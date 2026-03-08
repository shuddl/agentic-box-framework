// Shared presentation types — single source of truth
// Backend canonical source: backend/src/presentations/types.ts
//
// Assumptions:
// - LayoutVariant and image fields are additive; backend SlideSpec does not
//   include them yet, so they are optional here for forward-compat.
// - BrandKit fields that are required on the backend (primaryColor, accentColor,
//   fontFamily) are kept optional on the frontend so the UI tolerates partial data.

export type SlideType =
  | 'title' | 'problem' | 'solution' | 'why_now' | 'market'
  | 'traction' | 'team' | 'ask' | 'competition' | 'financials'
  | 'product' | 'business_model';

export type LayoutVariant =
  | 'hero-centered' | 'hero-split' | 'hero-stat'
  | 'statement' | 'two-column' | 'full-bleed-image'
  | 'demo-screenshot' | 'feature-grid' | 'narrative'
  | 'timeline' | 'stat-highlight'
  | 'tam-sam-som'
  | 'metrics-grid' | 'chart'
  | 'headshots-grid' | 'bio-cards'
  | 'breakdown'
  | 'matrix' | 'positioning';

export interface Citation {
  claim: string;
  source: string;
  url: string;
}

export interface SlideSpec {
  index: number;
  slideType: SlideType;
  headline: string;
  bullets: string[];
  visualSlot: string;
  speakerNotes: string;
  citations: Citation[];
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
  // New fields for Obsidian Codex renderer
  layoutVariant?: LayoutVariant;
  imageIntent?: string;
  imageUrl?: string;
}

export interface BrandKit {
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: string;
  customFontUrl?: string;
}

export interface PresentationOutline {
  slides: Array<{ slideType: SlideType; objective: string }>;
  narrativeArc: string;
  investorVariant: string;
}

export interface PresentationResearch {
  slideIndex: number;
  citations: Citation[];
  factChecks: Array<{ claim: string; verified: boolean; notes: string }>;
}
