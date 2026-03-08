/**
 * Obsidian Codex Design Tokens
 *
 * Dark, cinematic, mechanical-precision design system.
 * Rules: zero border-radius, no shadows, 8px grid, no blue, no white backgrounds.
 */
export const CODEX = {
  colors: {
    void: '#0A0A0A',
    obsidianSmoke: '#1F1F1F',
    ghost: '#F5F5F5',
    ghost40: 'rgba(245,245,245,0.4)',
    signalLime: '#A3E635',
    warmPulse: '#FF9500',
  },
  fonts: {
    headline: "'Monument Grotesk Variable', system-ui, sans-serif",
    body: "'Monument Grotesk Variable', system-ui, sans-serif",
    mono: "'Suisse Intl Mono', ui-monospace, monospace",
  },
  spacing: (units: number) => `${units * 8}px`,
} as const;

/** Returns the accent color — brandKit override or default Signal Lime. */
export function accent(brandKit: { accentColor?: string } | null): string {
  return brandKit?.accentColor || CODEX.colors.signalLime;
}

/** Returns the primary color — brandKit override or default Ghost. */
export function primary(brandKit: { primaryColor?: string } | null): string {
  return brandKit?.primaryColor || CODEX.colors.ghost;
}

/** Returns the font family — brandKit override or Codex headline font. */
export function fontFamily(brandKit: { fontFamily?: string } | null): string {
  return brandKit?.fontFamily || CODEX.fonts.headline;
}
