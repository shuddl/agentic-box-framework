---
name: award-winning-ui
description: Awwwards-quality UI/UX design system for AgentBox. Enforces split-pane builder layout (chat + live preview), conversational AI interaction, polished micro-interactions, and design integrity. Auto-activates on UI/UX work, component creation, layout changes, or design discussions. References lovable.dev and bolt.new patterns.
---

# Award-Winning UI/UX Design System

## When to Use

Auto-activates when:
- Creating or modifying UI components
- Discussing layout, design, or UX patterns
- Building new pages or views
- Reviewing visual design quality
- User mentions: "design", "UI", "UX", "layout", "component", "Awwwards", "beautiful", "polish"

## Core Design Philosophy

### The Three Pillars

1. **Radical simplicity** — Every element earns its place. If it doesn't serve the user's immediate goal, remove it. White space is a feature, not waste.

2. **Conversational builder** — The primary interaction model is a conversation with AI, not a dashboard of panels. The user talks, the AI builds, the preview updates live. Like lovable.dev and bolt.new.

3. **Sensory delight** — Micro-interactions, transitions, and visual feedback that make the tool feel alive. Not gratuitous animation — purposeful motion that communicates state.

## Layout Architecture

### The Builder View (Primary)

```
+--------------------------------------------------+
| [logo] Project Name v    [Preview|Code] [Publish] |
+--------------------------------------------------+
|                    |                               |
|   CHAT PANE        |    LIVE PREVIEW PANE          |
|   (~35% width)     |    (~65% width)               |
|                    |                               |
|   Conversation     |    [iframe / sandbox]         |
|   history with     |                               |
|   AI responses,    |    Real-time app preview      |
|   build progress   |    updating as AI builds      |
|   checklists,      |                               |
|   version stamps   |                               |
|                    |                               |
|   +-------------+  |                               |
|   | Chat input  |  |                               |
|   | [+] [Plan]  |  |                               |
|   +-------------+  |                               |
+--------------------------------------------------+
```

### The Home View (Entry Point)

```
+--------------------------------------------------+
|              [logo]  AgentBox                      |
|                                                    |
|         What do you want to build?                 |
|                                                    |
|   +--------------------------------------------+  |
|   | Describe your project...                    |  |
|   |                                             |  |
|   | [+]  [Build|Grow|Operate]         [Send ->] |  |
|   +--------------------------------------------+  |
|                                                    |
|   Recent projects                                  |
|   [Card] [Card] [Card]                             |
+--------------------------------------------------+
```

### Key Layout Rules

1. **No more than 2 primary zones visible** — Chat + Preview. Never 3+ columns.
2. **Chat input always anchored to bottom** — Like iMessage/ChatGPT. Never floating.
3. **Preview fills remaining space** — It's the hero. Make it dominant.
4. **Top bar is minimal** — Project name, view toggle, publish. Nothing else.
5. **No tabs within tabs** — One level of navigation maximum.
6. **Resizable split** — User can drag the divider to resize chat vs preview.

## Visual Design System

### Color Palette

```css
/* Deep dark foundation */
--bg-primary: #0a0a0f;         /* Near-black with blue undertone */
--bg-secondary: #12121a;       /* Elevated surfaces */
--bg-tertiary: #1a1a25;        /* Cards, inputs */
--bg-hover: #222233;           /* Hover states */

/* Text hierarchy */
--text-primary: #f0f0f5;       /* Headings, primary content */
--text-secondary: #8888a0;     /* Descriptions, metadata */
--text-tertiary: #55556a;      /* Placeholders, disabled */

/* Accent — electric blue (like bolt.new) */
--accent: #3b82f6;             /* Primary actions */
--accent-hover: #2563eb;       /* Hover state */
--accent-soft: rgba(59,130,246,0.12); /* Backgrounds */

/* Status colors */
--success: #22c55e;
--warning: #f59e0b;
--error: #ef4444;

/* Borders */
--border: rgba(255,255,255,0.06);
--border-hover: rgba(255,255,255,0.12);
```

### Typography

```css
/* System font stack — fast, native feel */
--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
--font-mono: 'JetBrains Mono', 'SF Mono', 'Fira Code', monospace;

/* Scale */
--text-xs: 0.75rem;    /* 12px — timestamps, badges */
--text-sm: 0.8125rem;  /* 13px — secondary text */
--text-base: 0.875rem; /* 14px — body text */
--text-lg: 1rem;       /* 16px — section headers */
--text-xl: 1.25rem;    /* 20px — page headers */
--text-2xl: 1.75rem;   /* 28px — hero text */
--text-3xl: 2.5rem;    /* 40px — landing hero */
```

### Spacing & Radius

```css
--radius-sm: 6px;   /* Badges, small elements */
--radius-md: 10px;  /* Cards, inputs */
--radius-lg: 14px;  /* Panels, modals */
--radius-xl: 20px;  /* Chat bubbles, large cards */

/* Consistent spacing scale */
/* 4px, 8px, 12px, 16px, 20px, 24px, 32px, 40px, 48px, 64px */
```

### Shadows & Depth

```css
--shadow-sm: 0 1px 2px rgba(0,0,0,0.3);
--shadow-md: 0 4px 12px rgba(0,0,0,0.4);
--shadow-lg: 0 8px 32px rgba(0,0,0,0.5);
--shadow-glow: 0 0 20px rgba(59,130,246,0.15); /* Accent glow */
```

## Component Patterns

### Chat Message Bubble

```
AI messages: Full-width, no bubble background, left-aligned
User messages: Right-aligned, subtle bg (--bg-tertiary), rounded-xl
Build progress: Inline checklist with animated green checkmarks
Version stamps: "Version 1" pill with bookmark icon, subtle divider
```

### Chat Input Bar

```
+--------------------------------------------------+
| [+] | Type a message...          [Plan] [Send ->] |
+--------------------------------------------------+
  ^                                  ^        ^
  Attach/actions menu         Mode toggle   Blue accent
```

- `[+]` opens: Attach file, Import URL, Browse templates
- `[Plan]` toggles: Plan mode (conversation only) vs Build mode (executes)
- Send button: Circular, accent color, arrow icon
- Input: Auto-expanding textarea, max 6 lines before scroll

### Build Progress Checklist

```
Plan
  [green-check] Set up project structure
  [green-check] Create database schema
  [spinner] Building authentication flow...
  [empty] Create main interface
  [empty] Add responsive design
  [empty] Run tests and deploy
```

- Appears inline in chat as AI builds
- Green animated checkmarks on completion
- Spinner on active step
- Subtle indent, mono font for step text

### Project Card (Home View)

```
+---------------------------+
| [preview thumbnail]       |
|                           |
| Project Name              |
| "Build" badge  · 2h ago  |
| ========================= | (progress bar)
+---------------------------+
```

- Thumbnail: Actual screenshot or gradient placeholder
- Hover: Subtle scale(1.02) + shadow-lg
- Click: Opens builder view

### Live Preview Pane

- Full iframe with no visible chrome
- Loading state: Skeleton shimmer animation
- URL bar: Small, top of preview, showing preview domain
- Refresh button: Subtle, top-right of preview
- Error state: Centered error message with retry button, not a red wall

### Action Buttons

```
Primary: bg-accent, white text, rounded-md, hover:bg-accent-hover
Secondary: bg-transparent, border, text-secondary, hover:bg-hover
Ghost: no bg, no border, text-secondary, hover:text-primary
Danger: bg-error/10, text-error, hover:bg-error/20
```

### Empty States

- Centered illustration (subtle, line-art style) or icon
- One line of text explaining what goes here
- Optional action button
- Never verbose. Never corporate.

## Interaction Patterns

### Conversational Flow (NOT prompt-response)

The AI interaction must feel like a conversation, not a form submission:

1. User types naturally: "I want to build a restaurant booking app"
2. AI responds conversationally: "Great choice. I'll build a reservation system with..."
3. AI shows build plan as checklist (collapsible)
4. User can interject mid-build: "Actually, make the colors warmer"
5. AI adapts and continues
6. Preview updates in real-time on the right

### Transitions & Animation

```css
/* Standard transition */
transition: all 150ms cubic-bezier(0.4, 0, 0.2, 1);

/* Chat message entry */
@keyframes message-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Checklist item complete */
@keyframes check-in {
  from { transform: scale(0); }
  to { transform: scale(1); }
}

/* Preview loading */
@keyframes shimmer {
  from { background-position: -200% 0; }
  to { background-position: 200% 0; }
}
```

### Keyboard Shortcuts

- `Enter` — Send message
- `Shift+Enter` — New line in chat
- `Cmd+K` — Command palette
- `Cmd+P` — Toggle plan mode
- `Cmd+\` — Toggle chat panel visibility

## Language & Copy Rules

### DO use:
- Direct, conversational language
- Active voice: "Building your app" not "Your app is being built"
- Concrete nouns: "database", "page", "component" not "artifact", "deliverable"
- Human verbs: "build", "create", "update", "fix" not "execute", "orchestrate", "deliver"

### DO NOT use:
- "Founder" (say "you" or nothing)
- "Execute/Execution" (say "build/building")
- "Deliverables" (say "your project" or "files")
- "Capability Blueprint" (say "plan" or "outline")
- "Phase" when referring to UI states (use visual cues, not labels)
- "Orchestrator/Orchestration" (say nothing — it's implementation detail)
- "Human task" (say "needs your input" or "waiting for you")
- "Checkpoint" (say "paused" or "review point")
- Corporate jargon, buzzwords, or AI hype language
- Exclamation marks in UI copy

### Tone: Calm, competent, brief
- Status messages: "Building authentication..." not "Executing authentication orchestration phase!"
- Errors: "Something went wrong. Retrying." not "An error has occurred in the execution pipeline."
- Empty states: "No projects yet" not "You haven't created any projects! Get started by..."

## Quality Checklist

Before shipping any UI change, verify:

- [ ] **No orphan panels** — Every visible element has a clear purpose right now
- [ ] **2-zone max** — Chat + Preview, never more columns
- [ ] **Chat feels like chat** — Messages flow naturally, not as status cards
- [ ] **Preview is dominant** — It takes 60%+ of the screen
- [ ] **No jargon** — Read every string aloud. Does it sound human?
- [ ] **Transitions exist** — No jarring state changes. Everything fades/slides
- [ ] **Mobile considered** — Chat collapses to full-width, preview accessible via toggle
- [ ] **Dark mode polished** — No pure white (#fff), no pure black (#000)
- [ ] **Focus states visible** — Keyboard navigation works
- [ ] **Loading states exist** — Every async operation has feedback

## Anti-Patterns (Never Do These)

1. **Dashboard of dashboards** — No grid of 6+ cards/panels on one screen
2. **Tab inception** — No tabs within tabs within tabs
3. **Form-first creation** — No multi-field forms for project creation. Chat does it.
4. **Status bar overload** — No more than 3 status indicators visible at once
5. **Feature flags in UI** — Users never see internal state names
6. **Wall of text** — No paragraph-length UI descriptions. Max 2 sentences.
7. **Gratuitous gradients** — One subtle gradient max per view. Solid colors default.
8. **Badge soup** — No more than 2 badges per card/item

## Reference Implementations

### lovable.dev Patterns Used
- Warm, approachable chat input with `+` button and Plan toggle
- Left sidebar for project navigation (home view only)
- Split-pane builder: chat left, preview right
- Build progress as inline checklist with green checkmarks
- Design panel as switchable view in top bar

### bolt.new Patterns Used
- Dark, focused builder aesthetic
- Model/agent selector in bottom-left of chat input
- Code view toggle in top bar (Preview | Code)
- `[+]` contextual actions menu
- Version stamps in conversation history
- Import options (URL, template) below prompt on home

### Neither — AgentBox Unique
- Goal types (Build / Grow / Operate) as mode selector in chat input
- Multi-product management from home view
- Growth metrics integrated into preview pane (for Grow goals)
- Operate mode: monitoring dashboard replaces code preview
