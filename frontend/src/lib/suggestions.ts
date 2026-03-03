/**
 * Lightweight suggestion engine for the home view and chat input.
 *
 * Default ICP: "Operations & Workflow Automation"
 *
 * Justification: Operations teams (sales ops, logistics ops, customer ops)
 * represent the strongest AI demand signal — they do repetitive data and
 * communication work daily, understand their workflows deeply, and have clear
 * before/after transformation stories. This matches AgentBox's core value
 * prop: "describe what you do, we automate it."
 */

export interface Suggestion {
  id: string;
  /** Short label shown on the chip button */
  label: string;
  /** Full text inserted into the input when clicked */
  prompt: string;
}

/**
 * Default suggestion chips shown when the user has no history.
 * Seeded with "Operations & Workflow Automation" ICP.
 */
const DEFAULT_SUGGESTIONS: Suggestion[] = [
  {
    id: 'outreach_agent',
    label: 'Automate outreach',
    prompt:
      'Build an AI agent that automates outreach to prospects based on criteria I define',
  },
  {
    id: 'replace_spreadsheet',
    label: 'Replace a spreadsheet',
    prompt:
      'I run a critical workflow in spreadsheets and want a real tool with dashboards and automation',
  },
  {
    id: 'workflow_automation',
    label: 'Automate a process',
    prompt:
      'I have a repetitive manual process I do every day and want AI to handle it',
  },
  {
    id: 'internal_tool',
    label: 'Internal team tool',
    prompt:
      'Build an internal tool for my team to manage and track our work more efficiently',
  },
  {
    id: 'customer_app',
    label: 'Customer-facing app',
    prompt: 'Build a customer-facing application with AI-powered features',
  },
];

/**
 * Returns the default suggestion chips for the home view.
 * If we have user history in the future, this can be extended
 * to return personalized suggestions.
 */
export function getSuggestions(): Suggestion[] {
  return DEFAULT_SUGGESTIONS;
}

/**
 * Ghost-text completions shown as placeholder text after the user's input.
 * The user can press Tab to accept the suggestion.
 *
 * Rules:
 * - Only show when input is short (< 40 chars) and ends with a natural pause
 * - Completions are specific and actionable, in the user's language
 * - Return empty string when no good match
 */
const GHOST_COMPLETIONS: Array<{ prefix: RegExp; completion: string }> = [
  { prefix: /^i want to\s*$/i, completion: 'build an AI agent that...' },
  { prefix: /^i need\s*$/i, completion: 'a tool that automates...' },
  { prefix: /^automate\s*$/i, completion: 'my outreach process using AI' },
  { prefix: /^build\s*$/i, completion: 'an app that helps my team...' },
  { prefix: /^create\s*$/i, completion: 'a dashboard that shows...' },
  { prefix: /^help me\s*$/i, completion: 'automate a repetitive workflow' },
  { prefix: /^make\s*$/i, completion: 'an AI-powered tool that...' },
  {
    prefix: /^we spend too much time\s*$/i,
    completion: 'on manual data entry and follow-ups',
  },
  { prefix: /^my team\s*$/i, completion: 'wastes hours every week on...' },
  { prefix: /^every day i\s*$/i, completion: 'have to manually...' },
];

export function getGhostText(currentInput: string): string {
  if (!currentInput || currentInput.length < 3 || currentInput.length > 40) {
    return '';
  }
  const trimmed = currentInput.trimEnd();
  for (const { prefix, completion } of GHOST_COMPLETIONS) {
    if (prefix.test(trimmed)) return completion;
  }
  return '';
}

/**
 * Project templates — detailed starting points with full context.
 * These go deeper than suggestion chips: each template includes a
 * complete prompt that gives the intake flow enough signal to
 * generate highly relevant discovery questions.
 */
export interface Template {
  id: string;
  label: string;
  description: string;
  prompt: string;
}

const TEMPLATES: Template[] = [
  {
    id: 'capacity_sourcing',
    label: 'AI Capacity Sourcing Agent',
    description: 'Source trucks and carriers for committed capacity and RFP responses',
    prompt:
      'Build an AI agent that sources trucks for targeted outreach and committed capacity. I currently use load boards for immediate capacity but need a tool that can find carriers, reach out automatically, collect rates, and compile responses for RFP submissions. It should track carrier reliability and rate history.',
  },
  {
    id: 'lead_enrichment',
    label: 'Lead Enrichment Pipeline',
    description: 'Enrich inbound leads with data from multiple sources and score them',
    prompt:
      'Build a tool that takes inbound leads from my website form, enriches them with company data (size, revenue, industry, tech stack), scores them based on fit criteria I define, and routes high-scoring leads to my CRM with a summary. Currently I do this manually in spreadsheets and it takes 2 hours per day.',
  },
  {
    id: 'invoice_processor',
    label: 'Invoice Processing Automation',
    description: 'Extract data from invoices and match them to purchase orders',
    prompt:
      'Build a tool that processes incoming invoices — extracts vendor name, line items, amounts, and due dates — then matches them against our purchase orders and flags discrepancies. Right now my team manually reviews 50+ invoices per week in email and enters them into our accounting system.',
  },
  {
    id: 'customer_feedback',
    label: 'Customer Feedback Analyzer',
    description: 'Aggregate and analyze feedback from support tickets, reviews, and surveys',
    prompt:
      'Build a dashboard that pulls customer feedback from multiple channels (support tickets, app store reviews, NPS survey responses), categorizes issues by theme, identifies trending problems, and generates a weekly summary with actionable recommendations. I currently read through these manually.',
  },
  {
    id: 'content_pipeline',
    label: 'Content Production Pipeline',
    description: 'Plan, draft, and schedule content across channels from a single tool',
    prompt:
      'Build a content production tool where I can plan topics, generate first drafts with AI, edit and approve them, and schedule them across blog, email newsletter, and social media. I need a calendar view, approval workflow, and performance tracking. Currently using 4 different tools for this.',
  },
  {
    id: 'vendor_comparison',
    label: 'Vendor Comparison Tool',
    description: 'Compare vendor proposals side-by-side with scoring and recommendations',
    prompt:
      'Build a tool where I can upload or paste vendor proposals and RFP responses, and it automatically extracts key terms (pricing, SLAs, features, contract length), creates a side-by-side comparison matrix, and scores each vendor against my criteria. I do this in spreadsheets currently and it takes days.',
  },
  {
    id: 'ds_bruno_arizio',
    label: 'Bruno Arizio — Minimal Editorial',
    description: 'Black/white, HelveticaNowText + eb-garamond serif, 5-column grid, mix-blend-mode difference hovers, scaleX underline reveals',
    prompt:
      'Use this design system:\nColors: Background #fff, text #000, secondary #a6a6a6. Interactive elements use mix-blend-mode: difference.\nTypography: Body "HelveticaNowText" sans-serif 400 weight. Display "eb-garamond" serif 400 weight. Display size 39rem, letter-spacing -0.01em, line-height 1.04878em. Body size 11px, letter-spacing -0.02em, line-height 1.3em.\nLayout: 5-column grid, --margin: 20rem, --gutter: 20rem, max-width 1920px. Breakpoints: desktop 1824px+, tablet 480-999px, mobile <479px.\nAnimations: Easing cubic-bezier(0.22, -0.01, 0.13, 0.99) at 1000ms. Underline reveals via transform: scaleX(0) to scaleX(1), height 1.2px, transition 300ms. Loading states scale underlines to 0.\nInteractions: Cursor grab/grabbing on draggable elements. Scrollbar hidden. overscroll-behavior-y: none. Font smoothing antialiased. All elements box-sizing: border-box. Navigation fixed, z-index 20, opacity 0 by default.',
  },
  {
    id: 'ds_kode_immersive',
    label: 'KODE Immersive — Bold Industrial',
    description: 'Orange rgb(255,76,0) + green rgb(51,202,127) on black, Aeonik Pro + OT Brut serif, bracket-style buttons, custom cursor dot',
    prompt:
      'Use this design system:\nColors: Primary bg rgb(255,76,0) orange, secondary bg white, text white on dark / black on light. Accent green rgb(51,202,127). Subtle white rgba(255,255,255,0.65). Dark overlay black.\nTypography: Body "Aeonik Pro, Helvetica Neue, Helvetica, Arial, sans-serif". Display "OT Brut, serif". Sizes: display-0 60-120px, display-1 30-60px, display-4 60-200px, body-1 14-16px, body-3 16-22px. Letter-spacing -0.08em on display. Line-height 0.9 display, 1.5 body. Weight 400 only. Frequent uppercase.\nLayout: Grid --cols: 6 mobile, 5 tablet. Gap --gap-x: 10px. Breakpoints: mobile max-width 767px, tablet+ min-width 768px.\nButtons: Bracket style with animated < > characters. Inline-grid display. Transform translateX(±50%) on hover.\nLinks: Animated underline via :after pseudo-element, scaleX transform, origin switches left/right.\nAnimations: Primary easing cubic-bezier(0, 0, 0.2, 1) sharp deceleration. Durations 200ms fast, 500ms standard, 1500ms slow. Pulse keyframe 50% opacity at 2s infinite.\nInteractions: Custom cursor 10px dot with color states white/orange. Lenis smooth scroll. --hover: 0|1 for link state management.',
  },
  {
    id: 'ds_vibrant_noomo',
    label: 'Vibrant Noomo — Gradient Pulse',
    description: 'Brand blues #dee9ff/#f2f3ff/#d7eeff with gradient overlays, pulse animations, shine sweeps, staggered circle visualizers',
    prompt:
      'Use this design system:\nColors: Brand blues #dee9ff, #f2f3ff, #d7eeff as gradient components. Brand green and brand blue-100 as CSS variables. Text/fill black #000 for gradient text. Backgrounds transparent with gradient overlays.\nTypography: Use Tailwind v4 defaults with custom overrides.\nLayout: Max-width 1180px for responsive. Min/max heights viewport-based 100vh.\nButtons: Gradient hover states with pulse animation and text transform effects.\nAnimations: Shine effect 4s linear infinite — sweeping highlight across surface. Pulse 1.5s linear infinite on buttons, 3s linear infinite on borders. Standard transitions 0.3s ease-in-out. Easing cubic-bezier(0.65, 0.05, 0.36, 1) for emphasis. Sound visualizer: animated circles with staggered delays at 0.5s increments. Logo: pulsing animation with blur effects.\nCSS variables: --tw-duration, --tw-ease, --color-brand-green, --color-brand-blue-100, --default-transition-duration, --default-transition-timing-function.',
  },
  {
    id: 'ds_kitchen_ecoazur',
    label: 'Kitchen ECOAZUR — Structured Green',
    description: 'Dark green #195d36 + lime #6ab335, geometric spacing scale, 5 shadow presets, pill buttons, token system',
    prompt:
      'Use this design system:\nColors: Dark green #195d36, lime green #6ab335. Black #000, white #fff. Cyan-bluish-gray #abb8c3. Vivid red #cf2e2e, orange #ff6900, amber #fcb900. Green-cyan #00d084, cyan-blue #0693e3, purple #9b51e0.\nTypography: Sizes 13px small, 16px normal, 20px medium, 36px large, 42px x-large. Buttons at 1.125em.\nSpacing scale (geometric): 0.44rem, 0.67rem, 1rem, 1.5rem, 2.25rem, 3.38rem, 5.06rem.\nLayout: Flex and grid with 0.5em default gap. Columns use 2em gap. Justification utilities: flex-start, center, flex-end, space-between.\nButtons: Background #32373c, color white, border-radius 9999px (pill), padding calc(.667em + 2px) calc(1.333em + 2px).\nShadows: Natural 6px 6px 9px rgba(0,0,0,0.2). Deep 12px 12px 50px rgba(0,0,0,0.4). Sharp 6px 6px 0px rgba(0,0,0,0.2). Outlined 6px 6px 0px -3px white + 6px 6px black. Crisp 6px 6px 0px black.\nAspect ratios: 1:1, 4:3, 3:2, 16:9.',
  },
  {
    id: 'ds_universal_core',
    label: 'Universal Core — Asymmetric Mono',
    description: 'Pure black #000, coral accent with extreme restraint, Space Mono 200wt headings, asymmetric balance, hair-thin 0.5px lines, diagonal elements',
    prompt:
      'Use this design system:\nColors: Base pure black #000000. Secondary dark grays #0F0F0F, #1A1A1A for surfaces and hover states. Lines/borders medium gray #333333 and light gray #666666 for thin dividers. Text white #FFFFFF primary, light gray #AAAAAA secondary. Accent coral — used with extreme restraint for primary actions, active/selected states, critical indicators, key data points only. Never use accent for large surfaces or decorative elements.\nTypography: Headings Space Mono at 200 weight (ultra-thin). Body grotesk or general sans. Sizes use significant contrast e.g. 12px body paired with 24px headings. Letter spacing +5-10% on headings.\nLines: Hair-thin 0.5px where supported. Use negative space instead of visible containers. Create contrast through line weight not color.\nLayout: Asymmetric balance — avoid centered layouts and symmetrical arrangements. Position key elements off-center with deliberate irregularity. Create visual balance through weighted placement. Employ diagonal elements to break orthogonal constraints. Navigation at 1/3 rather than edges. Use Z-axis layering for hierarchy.\nSpace: Negative space as active design element. Significant contrast between dense and sparse areas. Generous spacing for key information. Micro-spacing precision for related element clusters.\nNavigation: Subtle indicators not conventional buttons. Thin lines that extend upon interaction. Asymmetric positioning. Active states with accent color touches not filled backgrounds.\nData visualization: Irregular forms not standard charts. Monochrome with accent only for critical values.',
  },
]

export function getTemplates(): Template[] {
  return TEMPLATES;
}
