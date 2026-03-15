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
 * - Templates target non-technical small business owners (see docs/icp.md).
 *   All descriptions use plain English — no technical jargon.
 */

export type TemplateCategory = 'booking' | 'client' | 'business' | 'service' | 'marketing' | 'operations';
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
    id: 'tmpl-appointment-booking',
    name: 'Appointment Booking',
    tagline: 'Let clients book and pay online',
    description: 'A booking page where your clients pick a time, fill in their details, and pay — with automatic reminders so nobody forgets.',
    category: 'booking',
    goalPrompt:
      'I need a way for my clients to book appointments online. They should be able to see my available times, pick a slot, fill in their name and contact info, and pay. Send them a reminder the day before.',
    iconEmoji: '📅',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 4521,
    isFeatured: true,
  },
  {
    id: 'tmpl-client-portal',
    name: 'Client Portal',
    tagline: 'One place for everything your clients need',
    description: 'A private portal where your clients can see their account, view past orders or sessions, upload files, and message you.',
    category: 'client',
    goalPrompt:
      'Build me a client portal where my customers can log in, see their account info, view their history with me, upload documents, and send me messages. Keep it simple and professional.',
    iconEmoji: '👤',
    difficulty: 'beginner',
    estimatedMinutes: 4,
    useCount: 3892,
    isFeatured: true,
  },
  {
    id: 'tmpl-invoice-payments',
    name: 'Invoicing & Payments',
    tagline: 'Send invoices and get paid faster',
    description: 'Create professional invoices, send them to clients, and let them pay online. Tracks who has paid and who hasn\'t.',
    category: 'business',
    goalPrompt:
      'I need a way to create invoices for my clients, email them the invoice, and let them pay online. Track which invoices are paid and which are overdue. Send automatic reminders for unpaid invoices.',
    iconEmoji: '💳',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 2987,
    isFeatured: true,
  },
  {
    id: 'tmpl-maintenance-requests',
    name: 'Maintenance Request Tracker',
    tagline: 'Tenants report issues, you track them',
    description: 'A portal where tenants submit maintenance requests with photos. You see everything in one place and track what gets fixed.',
    category: 'service',
    goalPrompt:
      'I manage rental properties and tenants text me about broken things at all hours. Build me a portal where tenants can submit maintenance requests with photos and descriptions. I need to see all requests, assign priority, and track what gets fixed.',
    iconEmoji: '🔧',
    difficulty: 'beginner',
    estimatedMinutes: 4,
    useCount: 2104,
    isFeatured: true,
  },
  {
    id: 'tmpl-fitness-portal',
    name: 'Fitness Client Portal',
    tagline: 'Manage training clients in one place',
    description: 'Clients book sessions, see their workout plans, track progress, and pay — all in one portal built for trainers.',
    category: 'service',
    goalPrompt:
      'I\'m a personal trainer and I need a portal for my clients. They should be able to book training sessions, view their workout plans, track their progress with photos and measurements, and pay me monthly.',
    iconEmoji: '💪',
    difficulty: 'beginner',
    estimatedMinutes: 4,
    useCount: 1543,
    isFeatured: true,
  },
  {
    id: 'tmpl-patient-intake',
    name: 'Patient Scheduling & Intake',
    tagline: 'Patients book visits and fill out forms ahead of time',
    description: 'A scheduling page with intake forms so patients arrive ready. Includes reminders and post-visit follow-ups.',
    category: 'booking',
    goalPrompt:
      'I run a small medical practice. I need patients to be able to schedule appointments online, fill out intake forms before their visit, and get automatic appointment reminders. After their visit, send a follow-up message.',
    iconEmoji: '🏥',
    difficulty: 'intermediate',
    estimatedMinutes: 5,
    useCount: 987,
    isFeatured: true,
  },
  {
    id: 'tmpl-lead-followup',
    name: 'Lead Follow-Up System',
    tagline: 'Never forget to follow up with a lead',
    description: 'Track every potential customer. Get reminders when it\'s time to reach out. See who you haven\'t contacted in a week.',
    category: 'business',
    goalPrompt:
      'I need a system to track my leads and follow up with them. Show me who I haven\'t contacted in 7+ days. Send me daily reminders about who to follow up with. Track their status from lead to customer.',
    iconEmoji: '📞',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 1876,
    isFeatured: false,
  },
  {
    id: 'tmpl-event-planner',
    name: 'Event & Wedding Planner',
    tagline: 'Keep every event detail organized',
    description: 'Track vendors, timelines, budgets, and client communication for each event — with automatic deadline reminders.',
    category: 'service',
    goalPrompt:
      'I\'m an event planner. I need a tool to manage each event with its vendors, timeline, budget, and client communication. Send me reminders when deadlines are coming up. Let my clients see their event timeline.',
    iconEmoji: '🎉',
    difficulty: 'intermediate',
    estimatedMinutes: 5,
    useCount: 654,
    isFeatured: false,
  },
  {
    id: 'tmpl-salon-booking',
    name: 'Salon & Spa Booking',
    tagline: 'Online booking with service menu',
    description: 'Clients browse your services, pick a stylist or therapist, book a time, and get reminders. Tracks client preferences.',
    category: 'booking',
    goalPrompt:
      'I own a salon and need an online booking system. Clients should see my list of services with prices, pick their preferred stylist, choose a time, and book. Remember their preferences for next time. Send appointment reminders.',
    iconEmoji: '💇',
    difficulty: 'beginner',
    estimatedMinutes: 3,
    useCount: 2341,
    isFeatured: false,
  },
  {
    id: 'tmpl-small-business-website',
    name: 'Business Website',
    tagline: 'A professional website for your business',
    description: 'A clean, professional website with your services, about page, contact form, and testimonials — live in minutes.',
    category: 'marketing',
    goalPrompt:
      'Build me a professional website for my small business. Include a homepage with what I do, a services page, an about page with my story, client testimonials, and a contact form. Make it look modern and trustworthy.',
    iconEmoji: '🌐',
    difficulty: 'beginner',
    estimatedMinutes: 2,
    useCount: 3421,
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
  booking: 'Booking',
  client: 'Client Portals',
  business: 'Business Tools',
  service: 'Service Industry',
  marketing: 'Marketing',
  operations: 'Operations',
};
