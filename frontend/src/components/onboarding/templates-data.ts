/**
 * Static template definitions for the onboarding wizard and template gallery.
 *
 * Assumptions:
 * - Templates are served statically to avoid an extra API round-trip on first load.
 * - The D1 `templates` table (migration 030) is the source of truth for future
 *   dynamic / creator-submitted templates. This static list is the seed set.
 * - use_count is social proof display only — not live-updated at launch.
 * - is_featured controls which templates appear in the onboarding wizard's pick step.
 *   The first 6 featured templates are shown per category filter.
 */

export type TemplateCategory = 'saas' | 'tool' | 'landing' | 'dashboard' | 'api' | 'marketing';
export type TemplateDifficulty = 'beginner' | 'intermediate' | 'advanced';

export interface Template {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: TemplateCategory;
  goalPrompt: string;
  iconEmoji: string;
  difficulty: TemplateDifficulty;
  estimatedMinutes: number;
  useCount: number;
  isFeatured: boolean;
}

export const TEMPLATES: Template[] = [
  {
    id: 'tmpl-waitlist',
    name: 'Waitlist Landing Page',
    tagline: 'Capture emails before you launch',
    description: 'A beautiful landing page with email capture, social proof, and a countdown timer.',
    category: 'landing',
    goalPrompt:
      'Build a waitlist landing page for my product. Include an email capture form, a bold hero section with my value proposition, social proof section, and a countdown timer. Make it dark-themed and modern.',
    iconEmoji: '🚀',
    difficulty: 'beginner',
    estimatedMinutes: 2,
    useCount: 3421,
    isFeatured: true,
  },
  {
    id: 'tmpl-saas-dashboard',
    name: 'SaaS Dashboard',
    tagline: 'The core UI for any SaaS product',
    description: 'A multi-page SaaS app with auth, dashboard, settings, and billing pages.',
    category: 'saas',
    goalPrompt:
      'Build a SaaS dashboard app with a sidebar navigation, main dashboard with metric cards and charts, user settings page, and billing page. Include dark mode and responsive design.',
    iconEmoji: '📊',
    difficulty: 'intermediate',
    estimatedMinutes: 5,
    useCount: 1892,
    isFeatured: true,
  },
  {
    id: 'tmpl-link-shortener',
    name: 'Link Shortener',
    tagline: 'Simple but viral utility tool',
    description: 'A link shortening service with analytics, custom slugs, and a clean UI.',
    category: 'tool',
    goalPrompt:
      'Build a link shortener web app. Users can paste a long URL and get a short link. Show click analytics (total clicks, referrer, country). Include a dashboard to manage all links. Clean minimal design.',
    iconEmoji: '🔗',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 2104,
    isFeatured: true,
  },
  {
    id: 'tmpl-invoice-generator',
    name: 'Invoice Generator',
    tagline: 'Send professional invoices in seconds',
    description: 'Generate, preview, and download PDF invoices with client management.',
    category: 'tool',
    goalPrompt:
      'Build an invoice generator app. Users fill in client details, line items with quantities and prices, and the app generates a professional PDF invoice. Include a history of past invoices. Clean professional design.',
    iconEmoji: '🧾',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 987,
    isFeatured: true,
  },
  {
    id: 'tmpl-job-board',
    name: 'Job Board',
    tagline: 'Niche job board for any community',
    description: 'Post and browse jobs with filters, applications, and email notifications.',
    category: 'saas',
    goalPrompt:
      'Build a niche job board web app. Companies can post jobs with title, description, salary range, and remote/on-site. Job seekers can browse with filters and apply. Include an admin panel to approve posts.',
    iconEmoji: '💼',
    difficulty: 'intermediate',
    estimatedMinutes: 5,
    useCount: 654,
    isFeatured: true,
  },
  {
    id: 'tmpl-habit-tracker',
    name: 'Habit Tracker',
    tagline: 'Build streaks and track progress',
    description: 'Daily habit tracking with streak visualization and progress charts.',
    category: 'tool',
    goalPrompt:
      'Build a habit tracker app. Users can create habits, check them off daily, and see their streaks. Include a calendar heatmap showing completion history and weekly progress charts. Minimal, motivating design.',
    iconEmoji: '✅',
    difficulty: 'beginner',
    estimatedMinutes: 2,
    useCount: 1543,
    isFeatured: true,
  },
  {
    id: 'tmpl-api-docs',
    name: 'API Documentation Site',
    tagline: 'Beautiful docs for your API',
    description: 'Auto-generated API docs with interactive examples and code snippets.',
    category: 'api',
    goalPrompt:
      'Build an API documentation website. Include a sidebar with endpoint navigation, code examples in multiple languages (curl, JS, Python), interactive try-it console, and authentication guide. Dark developer theme.',
    iconEmoji: '📚',
    difficulty: 'intermediate',
    estimatedMinutes: 4,
    useCount: 432,
    isFeatured: false,
  },
  {
    id: 'tmpl-analytics-dashboard',
    name: 'Analytics Dashboard',
    tagline: 'Visualize any data beautifully',
    description: 'A configurable analytics dashboard with charts, filters, and data export.',
    category: 'dashboard',
    goalPrompt:
      'Build an analytics dashboard with charts (line, bar, pie), date range picker, metric cards showing key numbers, and a data table with sorting and filtering. Dark theme with colorful charts.',
    iconEmoji: '📈',
    difficulty: 'intermediate',
    estimatedMinutes: 4,
    useCount: 876,
    isFeatured: false,
  },
  {
    id: 'tmpl-email-campaign',
    name: 'Email Campaign Builder',
    tagline: 'Design and preview email campaigns',
    description: 'A drag-and-drop email builder with preview and HTML export.',
    category: 'marketing',
    goalPrompt:
      'Build an email campaign builder. Users can compose emails with a rich text editor, add images and buttons, preview how it looks on mobile vs desktop, and export the HTML. Include a template library.',
    iconEmoji: '📧',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 234,
    isFeatured: false,
  },
  {
    id: 'tmpl-changelog',
    name: 'Public Changelog',
    tagline: 'Share product updates with users',
    description: 'A public changelog page with categories, RSS feed, and subscribe option.',
    category: 'marketing',
    goalPrompt:
      'Build a public changelog/release notes page. Each entry has a title, date, category tag (new/improved/fixed), and description. Include a subscribe form for email notifications and an RSS feed link. Clean minimal design.',
    iconEmoji: '📝',
    difficulty: 'beginner',
    estimatedMinutes: 2,
    useCount: 1102,
    isFeatured: false,
  },
];

/** Format use_count as "3.4k" or "987" for display */
export function formatUseCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(count);
}

export const CATEGORY_LABELS: Record<TemplateCategory | 'all', string> = {
  all: 'All',
  saas: 'SaaS',
  tool: 'Tool',
  landing: 'Landing',
  dashboard: 'Dashboard',
  api: 'API',
  marketing: 'Marketing',
};
