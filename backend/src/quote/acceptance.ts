export interface AcceptanceResult {
  check: string;
  status: 'pass' | 'fail';
  detail: string;
}

export interface AcceptanceReport {
  passed: boolean;
  results: AcceptanceResult[];
}

/**
 * A check passes when the deliverable is non-empty and contains the check's
 * distinctive words. Short checks must appear in full.
 */
export function evaluateAcceptance(deliverableText: string, checks: string[]): AcceptanceReport {
  const haystack = deliverableText.toLowerCase();
  const results = checks.map((check) => {
    const needle = check.trim();
    if (!deliverableText.trim()) {
      return { check: needle, status: 'fail' as const, detail: 'Deliverable is empty.' };
    }
    if (haystack.includes(needle.toLowerCase())) {
      return { check: needle, status: 'pass' as const, detail: 'Check text is present in the deliverable.' };
    }
    const words = needle.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3);
    const matched = words.filter((word) => haystack.includes(word));
    if (words.length > 0 && matched.length === words.length) {
      return { check: needle, status: 'pass' as const, detail: 'Every distinctive word in the check is present.' };
    }
    return { check: needle, status: 'fail' as const, detail: 'Deliverable does not show this check.' };
  });

  return {
    passed: results.length > 0 && results.every((result) => result.status === 'pass'),
    results,
  };
}

export function softwareDeliverableText(files: Array<{ path: string; content: string }>): string {
  return files.map((file) => `${file.path}\n${file.content}`).join('\n');
}

export function usesBrowserOnlyStorage(files: Array<{ path: string; content: string }>): boolean {
  const joined = files.map((file) => file.content).join('\n');
  const usesLocal = /localStorage\.(setItem|getItem)/.test(joined);
  const usesFetch = /fetch\s*\(/.test(joined);
  return usesLocal && !usesFetch;
}
