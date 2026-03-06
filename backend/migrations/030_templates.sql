-- Migration 030: seed onboarding templates table
-- These templates power the onboarding wizard and template gallery.
-- The table is additive — existing rows are preserved via INSERT OR IGNORE.
--
-- Assumptions:
-- - difficulty is one of: 'beginner' | 'intermediate' | 'advanced'
-- - category is one of: 'saas' | 'tool' | 'landing' | 'dashboard' | 'api' | 'marketing'
-- - use_count is display-only social proof; not updated in real-time at launch
-- - is_featured=1 means shown in the onboarding wizard's featured set (6 cards)
-- - goal_prompt is sent verbatim to the build engine as the initial task description

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  goal_prompt TEXT NOT NULL,
  icon_emoji TEXT DEFAULT '🚀',
  difficulty TEXT DEFAULT 'beginner',
  estimated_minutes INTEGER DEFAULT 3,
  use_count INTEGER DEFAULT 0,
  is_featured INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO templates (id, name, tagline, description, category, goal_prompt, icon_emoji, difficulty, estimated_minutes, use_count) VALUES
(
  'tmpl-waitlist',
  'Waitlist Landing Page',
  'Capture emails before you launch',
  'A beautiful landing page with email capture, social proof, and a countdown timer.',
  'landing',
  'Build a waitlist landing page for my product. Include an email capture form, a bold hero section with my value proposition, social proof section, and a countdown timer. Make it dark-themed and modern.',
  '🚀',
  'beginner',
  2,
  3421
),
(
  'tmpl-saas-dashboard',
  'SaaS Dashboard',
  'The core UI for any SaaS product',
  'A multi-page SaaS app with auth, dashboard, settings, and billing pages.',
  'saas',
  'Build a SaaS dashboard app with a sidebar navigation, main dashboard with metric cards and charts, user settings page, and billing page. Include dark mode and responsive design.',
  '📊',
  'intermediate',
  5,
  1892
),
(
  'tmpl-link-shortener',
  'Link Shortener',
  'Simple but viral utility tool',
  'A link shortening service with analytics, custom slugs, and a clean UI.',
  'tool',
  'Build a link shortener web app. Users can paste a long URL and get a short link. Show click analytics (total clicks, referrer, country). Include a dashboard to manage all links. Clean minimal design.',
  '🔗',
  'beginner',
  3,
  2104
),
(
  'tmpl-invoice-generator',
  'Invoice Generator',
  'Send professional invoices in seconds',
  'Generate, preview, and download PDF invoices with client management.',
  'tool',
  'Build an invoice generator app. Users fill in client details, line items with quantities and prices, and the app generates a professional PDF invoice. Include a history of past invoices. Clean professional design.',
  '🧾',
  'beginner',
  3,
  987
),
(
  'tmpl-job-board',
  'Job Board',
  'Niche job board for any community',
  'Post and browse jobs with filters, applications, and email notifications.',
  'saas',
  'Build a niche job board web app. Companies can post jobs with title, description, salary range, and remote/on-site. Job seekers can browse with filters and apply. Include an admin panel to approve posts.',
  '💼',
  'intermediate',
  5,
  654
),
(
  'tmpl-habit-tracker',
  'Habit Tracker',
  'Build streaks and track progress',
  'Daily habit tracking with streak visualization and progress charts.',
  'tool',
  'Build a habit tracker app. Users can create habits, check them off daily, and see their streaks. Include a calendar heatmap showing completion history and weekly progress charts. Minimal, motivating design.',
  '✅',
  'beginner',
  2,
  1543
),
(
  'tmpl-api-docs',
  'API Documentation Site',
  'Beautiful docs for your API',
  'Auto-generated API docs with interactive examples and code snippets.',
  'api',
  'Build an API documentation website. Include a sidebar with endpoint navigation, code examples in multiple languages (curl, JS, Python), interactive try-it console, and authentication guide. Dark developer theme.',
  '📚',
  'intermediate',
  4,
  432
),
(
  'tmpl-analytics-dashboard',
  'Analytics Dashboard',
  'Visualize any data beautifully',
  'A configurable analytics dashboard with charts, filters, and data export.',
  'dashboard',
  'Build an analytics dashboard with charts (line, bar, pie), date range picker, metric cards showing key numbers, and a data table with sorting and filtering. Dark theme with colorful charts.',
  '📈',
  'intermediate',
  4,
  876
),
(
  'tmpl-email-campaign',
  'Email Campaign Builder',
  'Design and preview email campaigns',
  'A drag-and-drop email builder with preview and HTML export.',
  'marketing',
  'Build an email campaign builder. Users can compose emails with a rich text editor, add images and buttons, preview how it looks on mobile vs desktop, and export the HTML. Include a template library.',
  '📧',
  'beginner',
  3,
  234
),
(
  'tmpl-changelog',
  'Public Changelog',
  'Share product updates with users',
  'A public changelog page with categories, RSS feed, and subscribe option.',
  'marketing',
  'Build a public changelog/release notes page. Each entry has a title, date, category tag (new/improved/fixed), and description. Include a subscribe form for email notifications and an RSS feed link. Clean minimal design.',
  '📝',
  'beginner',
  2,
  1102
);
