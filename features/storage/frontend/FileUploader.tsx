'use client';

/**
 * FileUploader — drag-and-drop file upload zone for AgentBox.
 *
 * Assumptions:
 *   - Backend endpoint POST /api/upload accepts multipart/form-data with a `file` field.
 *   - Response shape: { url: string; name: string; type: string; size: number }
 *   - Auth token is supplied by the caller via the `getToken` prop (async function).
 *     This keeps the feature component decoupled from the Next.js app's Clerk context,
 *     since this file lives outside the frontend/ root and cannot resolve @clerk/nextjs
 *     through the bundler's node_modules lookup. The parent component (ChatInput) lives
 *     inside frontend/ and calls useAuth().getToken() there.
 *   - Upload progress is simulated with a linear timeout (no real XHR progress events)
 *     to keep the implementation simple and avoid XMLHttpRequest complexity.
 *   - NEXT_PUBLIC_API_URL env var resolves to the API base (same as rest of app).
 */

import { useState, useRef, useCallback, DragEvent, ChangeEvent } from 'react';
import { resolveApiBase } from '@/lib/api-base';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UploadedFile {
  name: string;
  url: string;
  type: string;
  size: number;
}

export interface FileUploaderProps {
  onUpload: (file: UploadedFile) => void;
  onError?: (error: string) => void;
  /**
   * Async function that resolves to a Bearer token string (or null).
   * Callers inside the Next.js app root should pass `useAuth().getToken` from
   * @clerk/nextjs. This prop keeps FileUploader decoupled from Clerk so the
   * feature directory does not need access to the app's node_modules.
   */
  getToken?: () => Promise<string | null>;
  /** Comma-separated list of accepted MIME types / extensions. Default: common doc + image types. */
  accept?: string;
  /** Max file size in megabytes. Default: 50 */
  maxSizeMb?: number;
  className?: string;
}

type UploadState = 'idle' | 'dragging' | 'uploading' | 'success' | 'error';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_ACCEPT = 'image/*,.pdf,.csv,.zip,.txt,.md';
const DEFAULT_MAX_MB = 50;
const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);

// Fake progress duration in ms — gives visual feedback without real XHR progress
const PROGRESS_DURATION_MS = 1400;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function parseAcceptedExtensions(accept: string): string[] {
  return accept
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function fileMatchesAccept(file: File, accept: string): boolean {
  const parts = parseAcceptedExtensions(accept);
  for (const part of parts) {
    if (part === '*' || part === '*/*') return true;
    if (part.endsWith('/*')) {
      const group = part.slice(0, -2);
      if (file.type.startsWith(group + '/')) return true;
    } else if (part.startsWith('.')) {
      if (file.name.toLowerCase().endsWith(part)) return true;
    } else {
      if (file.type === part) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function FileUploader({
  onUpload,
  onError,
  getToken = () => Promise.resolve(null),
  accept = DEFAULT_ACCEPT,
  maxSizeMb = DEFAULT_MAX_MB,
  className = '',
}: FileUploaderProps) {
  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [progress, setProgress] = useState(0); // 0–100
  const [errorMsg, setErrorMsg] = useState('');
  const [successName, setSuccessName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // -------------------------------------------------------------------------
  // Progress simulation
  // -------------------------------------------------------------------------

  const startFakeProgress = useCallback(() => {
    setProgress(0);
    const startTime = Date.now();
    progressIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      // Ease-out curve: approaches ~90% then stalls until real completion
      const raw = Math.min(elapsed / PROGRESS_DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - raw, 3);
      setProgress(Math.min(Math.round(eased * 90), 90));
    }, 40);
  }, []);

  const stopFakeProgress = useCallback((final: number) => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setProgress(final);
  }, []);

  // -------------------------------------------------------------------------
  // Core upload logic
  // -------------------------------------------------------------------------

  const uploadFile = useCallback(
    async (file: File) => {
      // --- Validation ---
      const maxBytes = maxSizeMb * 1024 * 1024;
      if (file.size > maxBytes) {
        const msg = `File too large — max ${maxSizeMb}MB (got ${formatBytes(file.size)})`;
        setErrorMsg(msg);
        setUploadState('error');
        onError?.(msg);
        return;
      }

      if (!fileMatchesAccept(file, accept)) {
        const msg = `File type not accepted. Allowed: ${accept}`;
        setErrorMsg(msg);
        setUploadState('error');
        onError?.(msg);
        return;
      }

      // --- Upload ---
      setUploadState('uploading');
      startFakeProgress();

      try {
        const token = getToken ? await getToken() : null;
        const formData = new FormData();
        formData.append('file', file);

        const res = await fetch(`${API_BASE}/api/upload`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (!res.ok) {
          const text = await res.text().catch(() => `HTTP ${res.status}`);
          throw new Error(text || `HTTP ${res.status}`);
        }

        const data = (await res.json()) as UploadedFile;

        stopFakeProgress(100);
        setSuccessName(file.name);
        setUploadState('success');
        onUpload({
          name: data.name ?? file.name,
          url: data.url,
          type: data.type ?? file.type,
          size: data.size ?? file.size,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        stopFakeProgress(0);
        setErrorMsg(msg);
        setUploadState('error');
        onError?.(msg);
      }
    },
    [accept, maxSizeMb, getToken, onUpload, onError, startFakeProgress, stopFakeProgress],
  );

  // -------------------------------------------------------------------------
  // Drag-and-drop handlers
  // -------------------------------------------------------------------------

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setUploadState('dragging');
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setUploadState('idle');
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const file = e.dataTransfer.files?.[0];
      if (file) uploadFile(file);
    },
    [uploadFile],
  );

  const handleFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) uploadFile(file);
      // Reset so the same file can be re-selected after an error
      e.target.value = '';
    },
    [uploadFile],
  );

  const handleClick = useCallback(() => {
    if (uploadState === 'uploading') return;
    fileInputRef.current?.click();
  }, [uploadState]);

  const handleReset = useCallback(() => {
    setUploadState('idle');
    setProgress(0);
    setErrorMsg('');
    setSuccessName('');
  }, []);

  // -------------------------------------------------------------------------
  // Derived styles
  // -------------------------------------------------------------------------

  const isDragging = uploadState === 'dragging';
  const isUploading = uploadState === 'uploading';
  const isSuccess = uploadState === 'success';
  const isError = uploadState === 'error';

  const borderClass = isDragging
    ? 'border-[#22c55e] bg-[#22c55e]/5'
    : isSuccess
      ? 'border-[#22c55e]/60'
      : isError
        ? 'border-[var(--error)]/60'
        : 'border-[var(--border)] hover:border-[#22c55e]';

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload file — drag and drop or click to browse"
      className={[
        'relative flex h-20 w-full flex-col items-center justify-center overflow-hidden',
        'border-2 border-dashed transition-colors duration-150 select-none',
        isUploading ? 'cursor-wait' : 'cursor-pointer',
        borderClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileChange}
      />

      {/* Content area */}
      {isSuccess ? (
        <div className="flex items-center gap-2 px-4">
          {/* Green checkmark */}
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[#22c55e]"
          >
            <path
              d="M2 6l3 3 5-5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="truncate font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e] max-w-[200px]">
            {successName}
          </span>
          <button
            type="button"
            aria-label="Clear upload"
            className="ml-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              handleReset();
            }}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path
                d="M1 1l8 8M9 1L1 9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      ) : isError ? (
        <div className="flex items-center gap-2 px-4">
          <span className="truncate font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--error)] max-w-[220px]">
            {errorMsg}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            className="ml-1 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors underline"
            onClick={(e) => {
              e.stopPropagation();
              handleReset();
            }}
          >
            Retry
          </button>
        </div>
      ) : isUploading ? (
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
          Uploading…
        </span>
      ) : (
        <div className="flex flex-col items-center gap-1">
          {/* Paperclip / upload icon */}
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            aria-hidden="true"
            className="text-[var(--text-tertiary)]"
          >
            <path
              d="M7 1v8M4 4l3-3 3 3M2 10h10M2 12h10"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
            {isDragging ? 'Drop to upload' : 'Drop file or click to browse'}
          </span>
          <span className="font-mono text-[9px] tracking-[0.1em] text-[var(--text-tertiary)] opacity-50">
            Max {maxSizeMb}MB
          </span>
        </div>
      )}

      {/* Progress bar — 2px green line at bottom */}
      {isUploading && (
        <div
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Upload progress"
          className="absolute bottom-0 left-0 h-[2px] bg-[#22c55e] transition-all duration-75"
          style={{ inlineSize: `${progress}%` }}
        />
      )}
    </div>
  );
}
