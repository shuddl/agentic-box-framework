export const VALID_SLIDE_TYPES = [
  'title', 'problem', 'solution', 'why_now', 'market',
  'traction', 'team', 'ask', 'competition', 'financials', 'product', 'business_model',
] as const;

export type SlideType = typeof VALID_SLIDE_TYPES[number];

export interface Citation {
  claim: string;
  source: string;
  url: string;
}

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
  /** Layout variant for Obsidian Codex template selection */
  layoutVariant?: LayoutVariant;
  /** AI intent for image generation (e.g., "TAM/SAM/SOM concentric diagram") */
  imageIntent?: string;
  /** R2 URL of generated image, filled after image pipeline runs */
  imageUrl?: string;
}

export interface BrandKit {
  logoUrl?: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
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

  factChecks: Array<{ claim: string; verified: boolean; note: string }>;

}


