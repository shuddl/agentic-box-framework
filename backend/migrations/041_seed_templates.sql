-- Migration 041: Seed the unified templates table with the 10 static project templates
--
-- These templates were previously hardcoded in frontend/src/components/onboarding/templates-data.ts.
-- INSERT OR IGNORE keyed on id makes this migration safe to re-run.
--
-- Assumptions:
-- - All seed templates are type='project', is_public=1.
-- - usage_count starts at the social-proof numbers from the static data.
-- - is_featured mirrors the static isFeatured flag.
-- - slug is derived from the id (strip 'tmpl-' prefix) for URL-friendly lookups.

INSERT OR IGNORE INTO templates (id, type, name, slug, tagline, category, description, goal_prompt, icon_emoji, difficulty, estimated_minutes, usage_count, is_featured, is_public)
VALUES
(
  'tmpl-waitlist',
  'project',
  'Waitlist Landing Page',
  'waitlist',
  'Capture emails before you launch',
  'landing',
  'A beautiful landing page with email capture, social proof, and a countdown timer.',
  'Build a waitlist landing page for my product. Include an email capture form, a bold hero section with my value proposition, social proof section, and a countdown timer. Make it dark-themed and modern.',
  '🚀',
  'beginner',
  2,
  3421,
  1,
  1
),
(
  'tmpl-saas-dashboard',
  'project',
  'SaaS Dashboard',
  'saas-dashboard',
  'The core UI for any SaaS product',
  'saas',
  'A multi-page SaaS app with auth, dashboard, settings, and billing pages.',
  'Build a SaaS dashboard app with a sidebar navigation, main dashboard with metric cards and charts, user settings page, and billing page. Include dark mode and responsive design.',
  '📊',
  'intermediate',
  5,
  1892,
  1,
  1
),
(
  'tmpl-link-shortener',
  'project',
  'Link Shortener',
  'link-shortener',
  'Simple but viral utility tool',
  'tool',
  'A link shortening service with analytics, custom slugs, and a clean UI.',
  'Build a link shortener web app. Users can paste a long URL and get a short link. Show click analytics (total clicks, referrer, country). Include a dashboard to manage all links. Clean minimal design.',
  '🔗',
  'beginner',
  3,
  2104,
  1,
  1
),
(
  'tmpl-invoice-generator',
  'project',
  'Invoice Generator',
  'invoice-generator',
  'Send professional invoices in seconds',
  'tool',
  'Generate, preview, and download PDF invoices with client management.',
  'Build an invoice generator app. Users fill in client details, line items with quantities and prices, and the app generates a professional PDF invoice. Include a history of past invoices. Clean professional design.',
  '🧾',
  'beginner',
  3,
  987,
  1,
  1
),
(
  'tmpl-job-board',
  'project',
  'Job Board',
  'job-board',
  'Niche job board for any community',
  'saas',
  'Post and browse jobs with filters, applications, and email notifications.',
  'Build a niche job board web app. Companies can post jobs with title, description, salary range, and remote/on-site. Job seekers can browse with filters and apply. Include an admin panel to approve posts.',
  '💼',
  'intermediate',
  5,
  654,
  1,
  1
),
(
  'tmpl-habit-tracker',
  'project',
  'Habit Tracker',
  'habit-tracker',
  'Build streaks and track progress',
  'tool',
  'Daily habit tracking with streak visualization and progress charts.',
  'Build a habit tracker app. Users can create habits, check them off daily, and see their streaks. Include a calendar heatmap showing completion history and weekly progress charts. Minimal, motivating design.',
  '✅',
  'beginner',
  2,
  1543,
  1,
  1
),
(
  'tmpl-api-docs',
  'project',
  'API Documentation Site',
  'api-docs',
  'Beautiful docs for your API',
  'api',
  'Auto-generated API docs with interactive examples and code snippets.',
  'Build an API documentation website. Include a sidebar with endpoint navigation, code examples in multiple languages (curl, JS, Python), interactive try-it console, and authentication guide. Dark developer theme.',
  '📚',
  'intermediate',
  4,
  432,
  0,
  1
),
(
  'tmpl-analytics-dashboard',
  'project',
  'Analytics Dashboard',
  'analytics-dashboard',
  'Visualize any data beautifully',
  'dashboard',
  'A configurable analytics dashboard with charts, filters, and data export.',
  'Build an analytics dashboard with charts (line, bar, pie), date range picker, metric cards showing key numbers, and a data table with sorting and filtering. Dark theme with colorful charts.',
  '📈',
  'intermediate',
  4,
  876,
  0,
  1
),
(
  'tmpl-email-campaign',
  'project',
  'Email Campaign Builder',
  'email-campaign',
  'Design and preview email campaigns',
  'marketing',
  'A drag-and-drop email builder with preview and HTML export.',
  'Build an email campaign builder. Users can compose emails with a rich text editor, add images and buttons, preview how it looks on mobile vs desktop, and export the HTML. Include a template library.',
  '📧',
  'beginner',
  3,
  234,
  0,
  1
),
(
  'tmpl-changelog',
  'project',
  'Public Changelog',
  'changelog',
  'Share product updates with users',
  'marketing',
  'A public changelog page with categories, RSS feed, and subscribe option.',
  'Build a public changelog/release notes page. Each entry has a title, date, category tag (new/improved/fixed), and description. Include a subscribe form for email notifications and an RSS feed link. Clean minimal design.',
  '📝',
  'beginner',
  2,
  1102,
  0,
  1
);
