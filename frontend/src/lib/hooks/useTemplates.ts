"use client";

import { useState, useEffect } from 'react';

// This is a placeholder for the actual template type
// I will define this in a separate types file later
export interface Template {
  id: string;
  type: 'project' | 'task';
  name: string;
  slug?: string;
  tagline?: string;
  description: string;
  category: string;
  icon_emoji?: string;
  difficulty?: string;
  estimated_minutes?: number;
  usage_count: number;
}

export function useTemplates(type?: 'project' | 'task') {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    async function fetchTemplates() {
      try {
        setIsLoading(true);
        const url = type ? `/api/templates?type=${type}` : '/api/templates';
        // The spec mentions the api client in `lib/api.ts`, but it's not created yet.
        // I will use fetch for now.
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error('Failed to fetch templates');
        }
        const data = await response.json();
        setTemplates(data.templates);
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
      } finally {
        setIsLoading(false);
      }
    }

    fetchTemplates();
  }, [type]);

  return { templates, isLoading, error };
}
