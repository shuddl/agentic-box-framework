---
name: seo-optimization
description: Execute technical and content SEO optimization with intent mapping, crawl/index fixes, and measurable ranking plus conversion outcomes.
---

# SKILL: SEO Optimization

## Purpose
Increase qualified organic traffic by fixing technical indexability, aligning pages to search intent, and continuously validating outcomes.

## When to Load
Use when tasks mention SEO audits, ranking drops, indexation problems, metadata/content optimization, internal linking, or topic cluster planning.

## Prerequisites
- Access to site routes/sitemaps and analytics/search console exports.
- Ability to deploy page metadata/content updates.
- Baseline metrics captured before edits (impressions, CTR, avg position, conversion rate).
- Load `testing-automation` for regression checks after content/template changes.

## Architecture Pattern
Start with crawl/index health, then map intent to pages, then ship scoped improvements.

```sql
CREATE TABLE IF NOT EXISTS seo_page_audits (
  id TEXT PRIMARY KEY,
  page_url TEXT NOT NULL,
  query_theme TEXT NOT NULL,
  indexable INTEGER NOT NULL,
  title TEXT,
  meta_description TEXT,
  h1 TEXT,
  schema_json TEXT,
  issues_json TEXT NOT NULL,
  measured_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

```ts
export async function auditPage(url: string): Promise<PageAudit> {
  const res = await fetch(url, { redirect: 'follow' });
  const html = await res.text();
  const title = extractTag(html, 'title');
  const description = extractMeta(html, 'description');
  const robots = extractMeta(html, 'robots');
  const canonical = extractCanonical(html);

  return {
    url,
    status: res.status,
    indexable: !robots?.includes('noindex'),
    title,
    description,
    canonical,
    issues: buildSeoIssueList({ status: res.status, title, description, canonical, robots }),
  };
}
```

```ts
export function buildSeoPatch(input: {
  intent: string;
  pageTitle: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
}) {
  return {
    title: `${input.primaryKeyword} | ${input.pageTitle}`.slice(0, 60),
    metaDescription: `Learn ${input.intent}. Practical steps, examples, and benchmarks.`.slice(0, 155),
    headings: [input.primaryKeyword, ...input.secondaryKeywords.slice(0, 2)],
    internalLinkTargets: input.secondaryKeywords.map((k) => `/resources/${slugify(k)}`),
  };
}
```

## Anti-Patterns
- Keyword stuffing to chase density instead of intent completion.
- Editing titles/meta at scale without baseline or rollback notes.
- Ignoring canonical/noindex conflicts during template refactors.
- Chasing high-volume terms with no commercial fit.
- Reporting rankings without conversion impact.

## Quality Gate
- [ ] Every optimized page is mapped to one primary intent and query cluster.
- [ ] Titles, metas, and headings are unique and within practical length limits.
- [ ] Canonical, robots, sitemap, and internal links pass crawl checks.
- [ ] Structured data (if used) validates with no critical errors.
- [ ] Before/after metrics are logged (impressions, CTR, rank, conversion).
- [ ] Rollback path exists for bulk template/metadata changes.

## Reference Examples
- Ahrefs technical SEO checklist process.
- Notion help center internal linking patterns.
- Web.dev guidance for crawlability and rendering stability.

## Iteration Protocol
1. If rankings drop suddenly, check indexation/canonical regressions first.
2. If impressions rise but CTR falls, rewrite title/meta before rewriting full page copy.
3. If traffic rises without conversions, tighten intent-page matching and CTA alignment.
4. If crawl budget is wasted, consolidate near-duplicate pages and strengthen canonicalization.
5. Escalate when platform-level template constraints block required technical fixes.
