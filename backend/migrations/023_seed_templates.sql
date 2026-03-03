-- Migration 023: Seed task_templates with AgentBox ICP-tuned project and design templates
--
-- These templates mirror the frontend suggestions.ts TEMPLATES array so the
-- home view can render them from the API instead of hardcoded JS.
--
-- Assumptions:
-- - estimated_steps = 4 and estimated_seconds = 120 for all seeded templates
--   (conservative defaults; can be tuned per template later)
-- - 'project' category for the 5 workflow/app-building templates
-- - 'design' category for the 5 design-system (ds_*) templates
-- - input_schema is a minimal passthrough (no structured fields required beyond instruction)
-- - INSERT OR IGNORE makes this migration safe to re-run

INSERT OR IGNORE INTO task_templates (id, name, slug, category, description, prompt_template, input_schema, estimated_steps, estimated_seconds, is_public, usage_count) VALUES
(
  'capacity_sourcing',
  'AI Capacity Sourcing Agent',
  'capacity_sourcing',
  'project',
  'Source trucks and carriers for committed capacity and RFP responses',
  'Build an AI agent that sources trucks for targeted outreach and committed capacity. I currently use load boards for immediate capacity but need a tool that can find carriers, reach out automatically, collect rates, and compile responses for RFP submissions. It should track carrier reliability and rate history.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'lead_enrichment',
  'Lead Enrichment Pipeline',
  'lead_enrichment',
  'project',
  'Enrich inbound leads with data from multiple sources and score them',
  'Build a tool that takes inbound leads from my website form, enriches them with company data (size, revenue, industry, tech stack), scores them based on fit criteria I define, and routes high-scoring leads to my CRM with a summary. Currently I do this manually in spreadsheets and it takes 2 hours per day.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'invoice_processor',
  'Invoice Processing Automation',
  'invoice_processor',
  'project',
  'Extract data from invoices and match them to purchase orders',
  'Build a tool that processes incoming invoices — extracts vendor name, line items, amounts, and due dates — then matches them against our purchase orders and flags discrepancies. Right now my team manually reviews 50+ invoices per week in email and enters them into our accounting system.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'customer_feedback',
  'Customer Feedback Analyzer',
  'customer_feedback',
  'project',
  'Aggregate and analyze feedback from support tickets, reviews, and surveys',
  'Build a dashboard that pulls customer feedback from multiple channels (support tickets, app store reviews, NPS survey responses), categorizes issues by theme, identifies trending problems, and generates a weekly summary with actionable recommendations. I currently read through these manually.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'content_pipeline',
  'Content Production Pipeline',
  'content_pipeline',
  'project',
  'Plan, draft, and schedule content across channels from a single tool',
  'Build a content production tool where I can plan topics, generate first drafts with AI, edit and approve them, and schedule them across blog, email newsletter, and social media. I need a calendar view, approval workflow, and performance tracking. Currently using 4 different tools for this.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'vendor_comparison',
  'Vendor Comparison Tool',
  'vendor_comparison',
  'project',
  'Compare vendor proposals side-by-side with scoring and recommendations',
  'Build a tool where I can upload or paste vendor proposals and RFP responses, and it automatically extracts key terms (pricing, SLAs, features, contract length), creates a side-by-side comparison matrix, and scores each vendor against my criteria. I do this in spreadsheets currently and it takes days.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'ds_bruno_arizio',
  'Bruno Arizio — Minimal Editorial',
  'ds_bruno_arizio',
  'design',
  'Black/white, HelveticaNowText + eb-garamond serif, 5-column grid, mix-blend-mode difference hovers, scaleX underline reveals',
  'Use this design system:
Colors: Background #fff, text #000, secondary #a6a6a6. Interactive elements use mix-blend-mode: difference.
Typography: Body "HelveticaNowText" sans-serif 400 weight. Display "eb-garamond" serif 400 weight. Display size 39rem, letter-spacing -0.01em, line-height 1.04878em. Body size 11px, letter-spacing -0.02em, line-height 1.3em.
Layout: 5-column grid, --margin: 20rem, --gutter: 20rem, max-width 1920px. Breakpoints: desktop 1824px+, tablet 480-999px, mobile <479px.
Animations: Easing cubic-bezier(0.22, -0.01, 0.13, 0.99) at 1000ms. Underline reveals via transform: scaleX(0) to scaleX(1), height 1.2px, transition 300ms. Loading states scale underlines to 0.
Interactions: Cursor grab/grabbing on draggable elements. Scrollbar hidden. overscroll-behavior-y: none. Font smoothing antialiased. All elements box-sizing: border-box. Navigation fixed, z-index 20, opacity 0 by default.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'ds_kode_immersive',
  'KODE Immersive — Bold Industrial',
  'ds_kode_immersive',
  'design',
  'Orange rgb(255,76,0) + green rgb(51,202,127) on black, Aeonik Pro + OT Brut serif, bracket-style buttons, custom cursor dot',
  'Use this design system:
Colors: Primary bg rgb(255,76,0) orange, secondary bg white, text white on dark / black on light. Accent green rgb(51,202,127). Subtle white rgba(255,255,255,0.65). Dark overlay black.
Typography: Body "Aeonik Pro, Helvetica Neue, Helvetica, Arial, sans-serif". Display "OT Brut, serif". Sizes: display-0 60-120px, display-1 30-60px, display-4 60-200px, body-1 14-16px, body-3 16-22px. Letter-spacing -0.08em on display. Line-height 0.9 display, 1.5 body. Weight 400 only. Frequent uppercase.
Layout: Grid --cols: 6 mobile, 5 tablet. Gap --gap-x: 10px. Breakpoints: mobile max-width 767px, tablet+ min-width 768px.
Buttons: Bracket style with animated < > characters. Inline-grid display. Transform translateX(±50%) on hover.
Links: Animated underline via :after pseudo-element, scaleX transform, origin switches left/right.
Animations: Primary easing cubic-bezier(0, 0, 0.2, 1) sharp deceleration. Durations 200ms fast, 500ms standard, 1500ms slow. Pulse keyframe 50% opacity at 2s infinite.
Interactions: Custom cursor 10px dot with color states white/orange. Lenis smooth scroll. --hover: 0|1 for link state management.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'ds_vibrant_noomo',
  'Vibrant Noomo — Gradient Pulse',
  'ds_vibrant_noomo',
  'design',
  'Brand blues #dee9ff/#f2f3ff/#d7eeff with gradient overlays, pulse animations, shine sweeps, staggered circle visualizers',
  'Use this design system:
Colors: Brand blues #dee9ff, #f2f3ff, #d7eeff as gradient components. Brand green and brand blue-100 as CSS variables. Text/fill black #000 for gradient text. Backgrounds transparent with gradient overlays.
Typography: Use Tailwind v4 defaults with custom overrides.
Layout: Max-width 1180px for responsive. Min/max heights viewport-based 100vh.
Buttons: Gradient hover states with pulse animation and text transform effects.
Animations: Shine effect 4s linear infinite — sweeping highlight across surface. Pulse 1.5s linear infinite on buttons, 3s linear infinite on borders. Standard transitions 0.3s ease-in-out. Easing cubic-bezier(0.65, 0.05, 0.36, 1) for emphasis. Sound visualizer: animated circles with staggered delays at 0.5s increments. Logo: pulsing animation with blur effects.
CSS variables: --tw-duration, --tw-ease, --color-brand-green, --color-brand-blue-100, --default-transition-duration, --default-transition-timing-function.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'ds_kitchen_ecoazur',
  'Kitchen ECOAZUR — Structured Green',
  'ds_kitchen_ecoazur',
  'design',
  'Dark green #195d36 + lime #6ab335, geometric spacing scale, 5 shadow presets, pill buttons, token system',
  'Use this design system:
Colors: Dark green #195d36, lime green #6ab335. Black #000, white #fff. Cyan-bluish-gray #abb8c3. Vivid red #cf2e2e, orange #ff6900, amber #fcb900. Green-cyan #00d084, cyan-blue #0693e3, purple #9b51e0.
Typography: Sizes 13px small, 16px normal, 20px medium, 36px large, 42px x-large. Buttons at 1.125em.
Spacing scale (geometric): 0.44rem, 0.67rem, 1rem, 1.5rem, 2.25rem, 3.38rem, 5.06rem.
Layout: Flex and grid with 0.5em default gap. Columns use 2em gap. Justification utilities: flex-start, center, flex-end, space-between.
Buttons: Background #32373c, color white, border-radius 9999px (pill), padding calc(.667em + 2px) calc(1.333em + 2px).
Shadows: Natural 6px 6px 9px rgba(0,0,0,0.2). Deep 12px 12px 50px rgba(0,0,0,0.4). Sharp 6px 6px 0px rgba(0,0,0,0.2). Outlined 6px 6px 0px -3px white + 6px 6px black. Crisp 6px 6px 0px black.
Aspect ratios: 1:1, 4:3, 3:2, 16:9.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
),
(
  'ds_universal_core',
  'Universal Core — Asymmetric Mono',
  'ds_universal_core',
  'design',
  'Pure black #000, coral accent with extreme restraint, Space Mono 200wt headings, asymmetric balance, hair-thin 0.5px lines, diagonal elements',
  'Use this design system:
Colors: Base pure black #000000. Secondary dark grays #0F0F0F, #1A1A1A for surfaces and hover states. Lines/borders medium gray #333333 and light gray #666666 for thin dividers. Text white #FFFFFF primary, light gray #AAAAAA secondary. Accent coral — used with extreme restraint for primary actions, active/selected states, critical indicators, key data points only. Never use accent for large surfaces or decorative elements.
Typography: Headings Space Mono at 200 weight (ultra-thin). Body grotesk or general sans. Sizes use significant contrast e.g. 12px body paired with 24px headings. Letter spacing +5-10% on headings.
Lines: Hair-thin 0.5px where supported. Use negative space instead of visible containers. Create contrast through line weight not color.
Layout: Asymmetric balance — avoid centered layouts and symmetrical arrangements. Position key elements off-center with deliberate irregularity. Create visual balance through weighted placement. Employ diagonal elements to break orthogonal constraints. Navigation at 1/3 rather than edges. Use Z-axis layering for hierarchy.
Space: Negative space as active design element. Significant contrast between dense and sparse areas. Generous spacing for key information. Micro-spacing precision for related element clusters.
Navigation: Subtle indicators not conventional buttons. Thin lines that extend upon interaction. Asymmetric positioning. Active states with accent color touches not filled backgrounds.
Data visualization: Irregular forms not standard charts. Monochrome with accent only for critical values.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4,
  120,
  1,
  0
);
