/**
 * framework-detection.ts — Detect target framework from user instructions and PRD,
 * then provide framework-specific configs, prompt modifiers, and boilerplate files.
 *
 * Pure functions only — no LLM calls. Keyword-based heuristic detection.
 */

import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Framework = 'vanilla' | 'react' | 'vue' | 'svelte' | 'nextjs';

export interface BoilerplateFile {
  path: string;
  purpose: string;
  content: string;
}

export interface FrameworkConfig {
  framework: Framework;
  confidence: number;
  fileExtensions: string[];
  entryPoint: string;
  architectPromptModifier: string;
  builderPromptModifier: string;
  boilerplateFiles: BoilerplateFile[];
}

// ---------------------------------------------------------------------------
// Keyword rules — ordered by priority (first match with highest confidence wins)
// ---------------------------------------------------------------------------

interface KeywordRule {
  framework: Framework;
  /** Regex pattern tested against the lowercased combined text */
  pattern: RegExp;
  /** Confidence assigned when this rule matches */
  confidence: number;
}

/**
 * Rules are evaluated top-to-bottom. The first match wins per framework,
 * but nextjs rules must come before react rules so "next.js" isn't
 * mis-classified as react (since nextjs apps also mention react).
 *
 * Within a framework the most-specific (highest-confidence) patterns
 * come first so the loop can break early.
 */
const KEYWORD_RULES: KeywordRule[] = [
  // --- Next.js (must precede React) ---
  { framework: 'nextjs', pattern: /\bnext\.?js\b/,          confidence: 0.95 },
  { framework: 'nextjs', pattern: /\bnextjs\b/,             confidence: 0.95 },
  { framework: 'nextjs', pattern: /\bnext\b/,               confidence: 0.7  },
  { framework: 'nextjs', pattern: /\bserver components?\b/, confidence: 0.8  },
  { framework: 'nextjs', pattern: /\bapp router\b/,         confidence: 0.8  },

  // --- React ---
  { framework: 'react', pattern: /\breact\b/,               confidence: 0.95 },
  { framework: 'react', pattern: /\bjsx\b/,                 confidence: 0.85 },
  { framework: 'react', pattern: /\bhooks?\b/,              confidence: 0.6  },
  { framework: 'react', pattern: /\busestate\b/,            confidence: 0.85 },
  { framework: 'react', pattern: /\buseeffect\b/,           confidence: 0.85 },
  { framework: 'react', pattern: /\bcomponent[- ]based\b/,  confidence: 0.6  },

  // --- Vue ---
  { framework: 'vue',   pattern: /\bvue\b/,                 confidence: 0.95 },
  { framework: 'vue',   pattern: /\bvuex\b/,                confidence: 0.9  },
  { framework: 'vue',   pattern: /\bpinia\b/,               confidence: 0.9  },
  { framework: 'vue',   pattern: /\bv-model\b/,             confidence: 0.85 },
  { framework: 'vue',   pattern: /\bcomposition api\b/,     confidence: 0.85 },

  // --- Svelte ---
  { framework: 'svelte', pattern: /\bsvelte\b/,             confidence: 0.95 },
  { framework: 'svelte', pattern: /\bsveltekit\b/,          confidence: 0.95 },
  { framework: 'svelte', pattern: /\$:/,                    confidence: 0.7  },
];

// ---------------------------------------------------------------------------
// Boilerplate content
// ---------------------------------------------------------------------------

const VANILLA_BOILERPLATE: BoilerplateFile[] = [
  {
    path: 'index.html',
    purpose: 'Application shell — entry point for vanilla HTML/CSS/JS app',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div id="app"></div>
  <script type="module" src="main.js"></script>
</body>
</html>`,
  },
];

const REACT_BOILERPLATE: BoilerplateFile[] = [
  {
    path: 'index.html',
    purpose: 'HTML shell that loads React from CDN and bootstraps the app via Babel standalone',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App</title>
  <link rel="stylesheet" href="styles.css" />
  <script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel" data-type="module" src="App.jsx"></script>
  <script type="text/babel">
    const root = ReactDOM.createRoot(document.getElementById('root'));
    root.render(React.createElement(App));
  </script>
</body>
</html>`,
  },
  {
    path: 'App.jsx',
    purpose: 'Root React component',
    content: `const { useState, useEffect, useCallback } = React;

function App() {
  return (
    <div className="app">
      <h1>Hello from React</h1>
    </div>
  );
}`,
  },
];

const VUE_BOILERPLATE: BoilerplateFile[] = [
  {
    path: 'index.html',
    purpose: 'HTML shell that loads Vue 3 from CDN and mounts the app',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App</title>
  <link rel="stylesheet" href="styles.css" />
  <script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
</head>
<body>
  <div id="app"></div>
  <script type="module" src="app.js"></script>
</body>
</html>`,
  },
  {
    path: 'app.js',
    purpose: 'Vue 3 application entry point using Composition API',
    content: `const { createApp, ref, reactive, computed, onMounted } = Vue;

const App = {
  setup() {
    const message = ref('Hello from Vue');

    return { message };
  },
  template: \`
    <div class="app">
      <h1>{{ message }}</h1>
    </div>
  \`,
};

createApp(App).mount('#app');`,
  },
];

const SVELTE_BOILERPLATE: BoilerplateFile[] = [
  {
    path: 'index.html',
    purpose: 'HTML shell for Svelte-inspired reactive vanilla JS app',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div id="app"></div>
  <script type="module" src="stores.js"></script>
  <script type="module" src="main.js"></script>
</body>
</html>`,
  },
  {
    path: 'stores.js',
    purpose: 'Svelte-inspired reactive store pattern for state management',
    content: `/**
 * Minimal reactive store inspired by Svelte stores.
 * Usage:
 *   const count = writable(0);
 *   count.subscribe(v => console.log(v));
 *   count.set(1);
 *   count.update(n => n + 1);
 */

export function writable(initial) {
  let value = initial;
  const subscribers = new Set();

  function set(newValue) {
    value = newValue;
    subscribers.forEach(fn => fn(value));
  }

  function update(fn) {
    set(fn(value));
  }

  function subscribe(fn) {
    subscribers.add(fn);
    fn(value); // emit current value immediately
    return () => subscribers.delete(fn);
  }

  function get() {
    return value;
  }

  return { set, update, subscribe, get };
}

export function derived(stores, fn) {
  const single = !Array.isArray(stores);
  const storeArray = single ? [stores] : stores;
  const result = writable(undefined);

  function recompute() {
    const values = storeArray.map(s => s.get());
    result.set(single ? fn(values[0]) : fn(values));
  }

  storeArray.forEach(s => s.subscribe(recompute));
  return { subscribe: result.subscribe, get: result.get };
}`,
  },
];

const NEXTJS_BOILERPLATE: BoilerplateFile[] = [
  {
    path: 'index.html',
    purpose: 'HTML shell with React CDN for Next.js-style SPA with hash-based routing',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App</title>
  <link rel="stylesheet" href="styles.css" />
  <script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel" data-type="module" src="Layout.jsx"></script>
  <script type="text/babel" data-type="module" src="App.jsx"></script>
  <script type="text/babel">
    const root = ReactDOM.createRoot(document.getElementById('root'));
    root.render(React.createElement(App));
  </script>
</body>
</html>`,
  },
  {
    path: 'App.jsx',
    purpose: 'Root component with hash-based router mimicking Next.js file-based routing',
    content: `const { useState, useEffect, useCallback } = React;

/**
 * Simple hash-based router that mimics Next.js file-based routing.
 * Register pages as { path, component } entries.
 */
function useHashRouter(routes) {
  const [currentPath, setCurrentPath] = useState(
    window.location.hash.slice(1) || '/'
  );

  useEffect(() => {
    function onHashChange() {
      setCurrentPath(window.location.hash.slice(1) || '/');
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const match = routes.find(r => r.path === currentPath) || routes.find(r => r.path === '/');
  return { currentPath, Page: match ? match.component : NotFound };
}

function NotFound() {
  return <div><h1>404 — Page not found</h1></div>;
}

function HomePage() {
  return <h1>Home</h1>;
}

const routes = [
  { path: '/', component: HomePage },
];

function App() {
  const { Page } = useHashRouter(routes);
  return (
    <Layout>
      <Page />
    </Layout>
  );
}`,
  },
  {
    path: 'Layout.jsx',
    purpose: 'Shared layout component wrapping all pages (Next.js layout pattern)',
    content: `function Layout({ children }) {
  return (
    <div className="layout">
      <nav className="nav">
        <a href="#/">Home</a>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}`,
  },
];

// ---------------------------------------------------------------------------
// Config registry
// ---------------------------------------------------------------------------

const FRAMEWORK_CONFIGS: Record<Framework, Omit<FrameworkConfig, 'confidence'>> = {
  vanilla: {
    framework: 'vanilla',
    fileExtensions: ['.html', '.css', '.js'],
    entryPoint: 'index.html',
    architectPromptModifier:
      'Generate a vanilla HTML/CSS/JS application. Use plain DOM manipulation, no frameworks. Use ES modules for code organization.',
    builderPromptModifier:
      'Write vanilla JavaScript. No JSX, no framework imports. Use document.querySelector, addEventListener, etc.',
    boilerplateFiles: VANILLA_BOILERPLATE,
  },
  react: {
    framework: 'react',
    fileExtensions: ['.jsx', '.css', '.js'],
    entryPoint: 'App.jsx',
    architectPromptModifier:
      'Generate a React application using functional components and hooks. Use JSX syntax. Include an index.html that loads React from CDN (unpkg) and uses Babel standalone for JSX transformation.',
    builderPromptModifier:
      'Write React functional components using hooks (useState, useEffect, useCallback). Export components as default exports. Use JSX syntax.',
    boilerplateFiles: REACT_BOILERPLATE,
  },
  vue: {
    framework: 'vue',
    fileExtensions: ['.js', '.css', '.html'],
    entryPoint: 'index.html',
    architectPromptModifier:
      'Generate a Vue 3 application using the Options API or Composition API. Load Vue from CDN. Use template syntax in script components.',
    builderPromptModifier:
      'Write Vue 3 components. Use ref(), reactive(), computed() from the Composition API. Mount the app with createApp().',
    boilerplateFiles: VUE_BOILERPLATE,
  },
  svelte: {
    framework: 'svelte',
    fileExtensions: ['.js', '.css', '.html'],
    entryPoint: 'index.html',
    architectPromptModifier:
      'Generate a Svelte-style application. Since we cannot compile .svelte files in browser, use vanilla JS with a Svelte-inspired reactive pattern (stores, reactivity). Load from CDN where possible.',
    builderPromptModifier:
      'Write Svelte-inspired vanilla JavaScript with reactive store patterns. Use a pub/sub pattern for state management.',
    boilerplateFiles: SVELTE_BOILERPLATE,
  },
  nextjs: {
    framework: 'nextjs',
    fileExtensions: ['.jsx', '.css', '.js'],
    entryPoint: 'App.jsx',
    architectPromptModifier:
      'Generate a React SPA that mimics Next.js patterns (file-based routing via hash router, layouts, loading states). Load React from CDN. Use a hash-based router for client-side navigation.',
    builderPromptModifier:
      'Write React components following Next.js conventions: page components, layout components, loading states. Use a hash-based router for navigation.',
    boilerplateFiles: NEXTJS_BOILERPLATE,
  },
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Detect which framework the user wants based on keyword matching in their
 * instruction and PRD. Returns a full FrameworkConfig with confidence score.
 *
 * Detection is case-insensitive. nextjs rules are evaluated before react rules
 * to avoid false positives (Next.js apps also reference React).
 */
export function detectFramework(instruction: string, prd: string): FrameworkConfig {
  const combined = `${instruction} ${prd}`.toLowerCase();

  // Track best match per framework, then pick the framework with highest confidence
  let bestFramework: Framework = 'vanilla';
  let bestConfidence = 0;
  const matchedKeywords: string[] = [];
  const seenFrameworks = new Set<Framework>();

  for (const rule of KEYWORD_RULES) {
    // Only take the first (highest-confidence) match per framework
    if (seenFrameworks.has(rule.framework)) continue;

    if (rule.pattern.test(combined)) {
      seenFrameworks.add(rule.framework);
      matchedKeywords.push(rule.pattern.source);
      if (rule.confidence > bestConfidence) {
        bestConfidence = rule.confidence;
        bestFramework = rule.framework;
      }
    }
  }

  // If nothing matched, vanilla at full confidence
  if (bestConfidence === 0) {
    bestConfidence = 1.0;
  }

  const config = FRAMEWORK_CONFIGS[bestFramework];

  // Observability: log the detection result
  console.log(
    `[framework_detected] framework=${bestFramework} confidence=${bestConfidence} matched_keywords=[${matchedKeywords.join(', ')}]`,
  );

  return {
    ...config,
    confidence: bestConfidence,
  };
}

/**
 * Return the full config for a named framework.
 * Confidence is set to 1.0 since the framework was explicitly specified.
 */
export function getFrameworkConfig(framework: Framework): FrameworkConfig {
  return {
    ...FRAMEWORK_CONFIGS[framework],
    confidence: 1.0,
  };
}

/**
 * Return the boilerplate starter files for a framework.
 */
export function getBoilerplateFiles(framework: Framework): BoilerplateFile[] {
  return FRAMEWORK_CONFIGS[framework].boilerplateFiles;
}

/**
 * Merge framework boilerplate files into an existing manifest.
 * Boilerplate files that already exist in the manifest (by path) are skipped.
 * New boilerplate entries are prepended so they appear in earlier build waves.
 */
export function mergeFrameworkIntoManifest(
  manifest: ManifestFile[],
  config: FrameworkConfig,
): ManifestFile[] {
  const existingPaths = new Set(manifest.map(f => f.path));

  const newEntries: ManifestFile[] = config.boilerplateFiles
    .filter(bp => !existingPaths.has(bp.path))
    .map(bp => ({
      path: bp.path,
      purpose: bp.purpose,
      exports: [],
      dependencies: [],
      roughLineCount: bp.content.split('\n').length,
    }));

  return [...newEntries, ...manifest];
}
