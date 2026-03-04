-- Migration 023: Seed task_templates with AgentBox ICP-tuned project and design templates
--
-- id is INTEGER AUTOINCREMENT — not specified here; slug is the unique key.
-- INSERT OR IGNORE makes this migration safe to re-run.

INSERT OR IGNORE INTO task_templates (name, slug, category, description, prompt_template, input_schema, estimated_steps, estimated_seconds, is_public, usage_count) VALUES
(
  'AI Capacity Sourcing Agent',
  'capacity_sourcing',
  'project',
  'Source trucks and carriers for committed capacity and RFP responses',
  'Build an AI agent that sources trucks for targeted outreach and committed capacity. I currently use load boards for immediate capacity but need a tool that can find carriers, reach out automatically, collect rates, and compile responses for RFP submissions. It should track carrier reliability and rate history.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Lead Enrichment Pipeline',
  'lead_enrichment',
  'project',
  'Enrich inbound leads with data from multiple sources and score them',
  'Build a tool that takes inbound leads from my website form, enriches them with company data (size, revenue, industry, tech stack), scores them based on fit criteria I define, and routes high-scoring leads to my CRM with a summary. Currently I do this manually in spreadsheets and it takes 2 hours per day.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Invoice Processing Automation',
  'invoice_processor',
  'project',
  'Extract data from invoices and match them to purchase orders',
  'Build a tool that processes incoming invoices — extracts vendor name, line items, amounts, and due dates — then matches them against our purchase orders and flags discrepancies. Right now my team manually reviews 50+ invoices per week in email and enters them into our accounting system.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Customer Feedback Analyzer',
  'customer_feedback',
  'project',
  'Aggregate and analyze feedback from support tickets, reviews, and surveys',
  'Build a dashboard that pulls customer feedback from multiple channels (support tickets, app store reviews, NPS survey responses), categorizes issues by theme, identifies trending problems, and generates a weekly summary with actionable recommendations. I currently read through these manually.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Content Production Pipeline',
  'content_pipeline',
  'project',
  'Plan, draft, and schedule content across channels from a single tool',
  'Build a content production tool where I can plan topics, generate first drafts with AI, edit and approve them, and schedule them across blog, email newsletter, and social media. I need a calendar view, approval workflow, and performance tracking. Currently using 4 different tools for this.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Vendor Comparison Tool',
  'vendor_comparison',
  'project',
  'Compare vendor proposals side-by-side with scoring and recommendations',
  'Build a tool where I can upload or paste vendor proposals and RFP responses, and it automatically extracts key terms (pricing, SLAs, features, contract length), creates a side-by-side comparison matrix, and scores each vendor against my criteria. I do this in spreadsheets currently and it takes days.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Bruno Arizio — Minimal Editorial',
  'ds_bruno_arizio',
  'design',
  'Black/white, HelveticaNowText + eb-garamond serif, 5-column grid, mix-blend-mode difference hovers, scaleX underline reveals',
  'Use this design system: Colors: Background #fff, text #000, secondary #a6a6a6. Typography: Body HelveticaNowText sans-serif 400 weight. Display eb-garamond serif 400 weight. Display size 39rem, letter-spacing -0.01em, line-height 1.04878em. Body size 11px, letter-spacing -0.02em, line-height 1.3em. Layout: 5-column grid, max-width 1920px. Animations: Easing cubic-bezier(0.22, -0.01, 0.13, 0.99) at 1000ms. Underline reveals via transform scaleX(0) to scaleX(1), height 1.2px, transition 300ms.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'KODE Immersive — Bold Industrial',
  'ds_kode_immersive',
  'design',
  'Orange rgb(255,76,0) + green rgb(51,202,127) on black, Aeonik Pro + OT Brut serif, bracket-style buttons, custom cursor dot',
  'Use this design system: Colors: Primary bg rgb(255,76,0) orange, accent green rgb(51,202,127). Typography: Body Aeonik Pro, Helvetica Neue, Arial, sans-serif. Display OT Brut, serif. Sizes: display-0 60-120px, display-4 60-200px, body-1 14-16px. Letter-spacing -0.08em on display. Line-height 0.9 display, 1.5 body. Frequent uppercase. Buttons: Bracket style with animated < > characters. Transform translateX on hover.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Vibrant Noomo — Gradient Pulse',
  'ds_vibrant_noomo',
  'design',
  'Brand blues #dee9ff/#f2f3ff/#d7eeff with gradient overlays, pulse animations, shine sweeps, staggered circle visualizers',
  'Use this design system: Colors: Brand blues #dee9ff, #f2f3ff, #d7eeff as gradient components. Typography: Tailwind v4 defaults with custom overrides. Animations: Shine effect 4s linear infinite sweeping highlight. Pulse 1.5s linear infinite on buttons, 3s on borders. Standard transitions 0.3s ease-in-out. Easing cubic-bezier(0.65, 0.05, 0.36, 1) for emphasis. Sound visualizer with staggered delays at 0.5s increments.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Kitchen ECOAZUR — Structured Green',
  'ds_kitchen_ecoazur',
  'design',
  'Dark green #195d36 + lime #6ab335, geometric spacing scale, 5 shadow presets, pill buttons, token system',
  'Use this design system: Colors: Dark green #195d36, lime green #6ab335. Black #000, white #fff. Typography: Sizes 13px small, 16px normal, 20px medium, 36px large, 42px x-large. Spacing scale (geometric): 0.44rem, 0.67rem, 1rem, 1.5rem, 2.25rem, 3.38rem, 5.06rem. Buttons: Background #32373c, color white, border-radius 9999px (pill). Shadows: Natural 6px 6px 9px rgba(0,0,0,0.2). Deep 12px 12px 50px rgba(0,0,0,0.4). Sharp 6px 6px 0px rgba(0,0,0,0.2).',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
),
(
  'Universal Core — Asymmetric Mono',
  'ds_universal_core',
  'design',
  'Pure black #000, coral accent with extreme restraint, Space Mono 200wt headings, asymmetric balance, hair-thin 0.5px lines, diagonal elements',
  'Use this design system: Colors: Base pure black #000000. Secondary dark grays #0F0F0F, #1A1A1A. Text white #FFFFFF primary, light gray #AAAAAA secondary. Accent coral used with extreme restraint for primary actions only. Typography: Headings Space Mono at 200 weight ultra-thin. Body grotesk or general sans. Sizes use significant contrast e.g. 12px body paired with 24px headings. Letter spacing +5-10% on headings. Layout: Asymmetric balance, avoid centered layouts. Position key elements off-center with deliberate irregularity.',
  '{"type":"object","properties":{"instruction":{"type":"string"}}}',
  4, 120, 1, 0
);
