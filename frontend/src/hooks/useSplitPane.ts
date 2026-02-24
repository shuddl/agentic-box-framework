'use client';

import { useState, useCallback, useRef, useEffect } from 'react';

const STORAGE_KEY = 'agentbox-split-ratio';
const DEFAULT_RATIO = 0.35;
const MIN_RATIO = 0.2;
const MAX_RATIO = 0.5;

export function useSplitPane() {
  const [ratio, setRatio] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_RATIO;
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = parseFloat(stored);
      if (!isNaN(parsed) && parsed >= MIN_RATIO && parsed <= MAX_RATIO) return parsed;
    }
    return DEFAULT_RATIO;
  });

  const isDragging = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const onMouseDown = useCallback(() => {
    isDragging.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newRatio = (e.clientX - rect.left) / rect.width;
      const clamped = Math.min(MAX_RATIO, Math.max(MIN_RATIO, newRatio));
      setRatio(clamped);
    };

    const onMouseUp = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      // Persist
      localStorage.setItem(STORAGE_KEY, ratio.toString());
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [ratio]);

  return { ratio, containerRef, onMouseDown, isDragging: isDragging.current };
}
