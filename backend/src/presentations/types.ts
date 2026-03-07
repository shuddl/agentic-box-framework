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


