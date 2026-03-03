'use client';

import { useState, useRef, useEffect } from 'react';
import { generateLogo, uploadBrandKit } from '@/lib/api';
import { useStore } from '@/store';

const DESIGN_PHILOSOPHIES = [
  { id: 'bauhaus', name: 'Bauhaus Minimalism' },
  { id: 'swiss', name: 'Swiss Typographic Style' },
  { id: 'wabi_sabi', name: 'Wabi-Sabi Organic Abstract' },
  { id: 'brutalist', name: 'Brutalist / Anti-Design' },
  { id: 'sacred_geometry', name: 'Sacred Geometry & Golden Ratio' },
  { id: 'paul_rand', name: 'Paul Rand Corporate Modernism' },
] as const;

const LOADING_PHRASES = [
  'Applying Bauhaus Minimalism...',
  'Calculating Golden Ratio...',
  'Distilling Visual Identity...',
  'Composing Geometric Harmony...',
  'Exploring Negative Space...',
  'Refining Typographic Balance...',
  'Rendering Vector Primitives...',
  'Deconstructing Form...',
];

interface LogoGeneratorProps {
  onInsertImage?: (dataUrl: string) => void;
}

interface LogoResult {
  dataUrl: string;
  text: string;
  philosophyName: string;
  enhancedPrompt: string;
}

export default function ImageGenerator({ onInsertImage }: LogoGeneratorProps) {
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const [prompt, setPrompt] = useState('');
  const [brandName, setBrandName] = useState('');
  const [selectedPhilosophy, setSelectedPhilosophy] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [loadingPhrase, setLoadingPhrase] = useState(LOADING_PHRASES[0]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LogoResult | null>(null);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [applyStatus, setApplyStatus] = useState<'idle' | 'applying' | 'applied'>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cycle loading phrases every 2s while generating
  useEffect(() => {
    if (!loading) return;
    let idx = 0;
    const interval = setInterval(() => {
      idx = (idx + 1) % LOADING_PHRASES.length;
      setLoadingPhrase(LOADING_PHRASES[idx]);
    }, 2000);
    return () => clearInterval(interval);
  }, [loading]);

  const handleGenerate = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setApplyStatus('idle');
    setLoadingPhrase(LOADING_PHRASES[0]);

    try {
      const resp = await generateLogo(trimmed, {
        brandName: brandName.trim() || undefined,
        philosophyId: selectedPhilosophy || undefined,
        referenceImageBase64: referenceImage ?? undefined,
      });
      const dataUrl = `data:${resp.mimeType};base64,${resp.image}`;
      setResult({
        dataUrl,
        text: resp.text,
        philosophyName: resp.philosophy.name,
        enhancedPrompt: resp.enhancedPrompt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be under 4MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      setReferenceImage(base64);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = () => {
    if (!result) return;
    const name = brandName.trim() ? brandName.trim().toLowerCase().replace(/\s+/g, '-') : 'logo';
    const link = document.createElement('a');
    link.href = result.dataUrl;
    link.download = `${name}-${Date.now()}.png`;
    link.click();
  };

  const handleApplyLogo = async () => {
    if (!result || !selectedProjectId || applyStatus === 'applying') return;
    setApplyStatus('applying');
    try {
      const resp = await fetch(result.dataUrl);
      const blob = await resp.blob();
      const fd = new FormData();
      fd.append('logo', new File([blob], 'logo.png', { type: blob.type }));
      await uploadBrandKit(selectedProjectId, fd);
      setApplyStatus('applied');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply logo');
      setApplyStatus('idle');
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 border-b-2 border-[var(--border)] px-4 py-3">
        <div className="h-2 w-2 bg-[var(--accent)]" />
        <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)]">
          Logo Generator
        </h3>
      </div>

      {/* Input area */}
      <div className="border-b-2 border-[var(--border)] p-4 space-y-3">
        {/* Concept prompt */}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleGenerate();
            }
          }}
          placeholder="Describe the logo concept... (e.g., 'a coffee shop with a minimalist mountain theme')"
          rows={3}
          maxLength={2000}
          data-testid="logo-prompt"
          className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
        />

        {/* Brand name */}
        <input
          type="text"
          value={brandName}
          onChange={(e) => setBrandName(e.target.value)}
          placeholder="Brand name (optional — will be integrated into the logo)"
          maxLength={100}
          data-testid="brand-name"
          className="w-full border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
        />

        {/* Design philosophy selector */}
        <div className="space-y-1.5">
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
            Design philosophy
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedPhilosophy('')}
              className={`px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.1em] border transition-all ${
                !selectedPhilosophy
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Random
            </button>
            {DESIGN_PHILOSOPHIES.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedPhilosophy(p.id)}
                className={`px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.1em] border transition-all ${
                  selectedPhilosophy === p.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Reference image + generate button */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 border border-[var(--border)] px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <rect x="1" y="2" width="10" height="8" rx="1" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="4" cy="5" r="1" fill="currentColor" />
              <path d="M1 9l3-3 2 2 2-3 3 4" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
            </svg>
            {referenceImage ? 'Change ref' : 'Add reference'}
          </button>

          {referenceImage && (
            <button
              onClick={() => setReferenceImage(null)}
              className="font-mono text-[10px] text-[var(--text-tertiary)] hover:text-[var(--error)] transition-colors"
            >
              Remove
            </button>
          )}

          <div className="flex-1" />

          <span className="font-mono text-[9px] text-[var(--text-tertiary)]">
            {prompt.length}/2000
          </span>

          <button
            onClick={handleGenerate}
            disabled={loading || !prompt.trim()}
            className="border-2 border-[var(--border-strong)] bg-[var(--accent)] px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? 'Generating...' : 'Generate'}
          </button>
        </div>

        {/* Reference image thumbnail */}
        {referenceImage && (
          <div className="flex items-center gap-2">
            <img
              src={`data:image/png;base64,${referenceImage}`}
              alt="Reference"
              className="h-12 w-12 border border-[var(--border)] object-cover"
            />
            <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
              Reference image attached
            </span>
          </div>
        )}
      </div>

      {/* Result area */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading && (
          <div className="flex flex-col items-center justify-center gap-3 py-12">
            <div className="h-6 w-6 border-2 border-[var(--accent)] border-t-transparent animate-spin" />
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] transition-opacity">
              {loadingPhrase}
            </span>
          </div>
        )}

        {error && (
          <div className="border-l-2 border-[var(--error)] bg-[var(--error-soft)] px-4 py-3">
            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--error)] block mb-1">
              Error
            </span>
            <p className="text-sm text-[var(--text-primary)]">{error}</p>
          </div>
        )}

        {result && (
          <div className="space-y-3">
            {/* Philosophy rationale */}
            <div className="border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--accent)] block mb-0.5">
                {result.philosophyName}
              </span>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{result.text}</p>
            </div>

            {/* Generated logo */}
            <div className="border-2 border-[var(--border)] overflow-hidden bg-white">
              <img
                src={result.dataUrl}
                alt="Generated logo"
                className="w-full h-auto"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                onClick={handleDownload}
                className="flex items-center gap-1.5 border-2 border-[var(--border-strong)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)]"
              >
                <span>↓</span>
                Download
              </button>
              {selectedProjectId && (
                <button
                  onClick={handleApplyLogo}
                  disabled={applyStatus === 'applying'}
                  data-testid="apply-logo"
                  className={`flex items-center gap-1.5 border-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] transition-all ${
                    applyStatus === 'applied'
                      ? 'border-[var(--accent)] text-[var(--accent)]'
                      : 'border-[var(--border-strong)] bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40'
                  }`}
                >
                  {applyStatus === 'applying' ? 'Applying...' : applyStatus === 'applied' ? 'Applied' : 'Use as App Logo'}
                </button>
              )}
              {onInsertImage && (
                <button
                  onClick={() => onInsertImage(result.dataUrl)}
                  className="flex items-center gap-1.5 border-2 border-[var(--border-strong)] bg-[var(--accent)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)]"
                >
                  Insert
                </button>
              )}
              <button
                onClick={handleGenerate}
                disabled={loading}
                className="flex items-center gap-1.5 border-2 border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                Regenerate
              </button>
            </div>

            {/* Enhanced prompt (collapsible) */}
            <details className="border border-[var(--border)]">
              <summary className="cursor-pointer px-3 py-2 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                View enhanced prompt
              </summary>
              <pre className="border-t border-[var(--border)] px-3 py-2 font-mono text-[10px] text-[var(--text-tertiary)] whitespace-pre-wrap leading-relaxed">
                {result.enhancedPrompt}
              </pre>
            </details>
          </div>
        )}

        {!loading && !error && !result && (
          <div className="flex flex-col items-center justify-center gap-3 py-12">
            <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
                <rect x="2" y="3" width="16" height="14" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="7" cy="8" r="2" stroke="currentColor" strokeWidth="1.2" />
                <path d="M2 15l5-5 3 3 3-4 5 6" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
              Describe a logo concept to generate
            </p>
            <p className="text-xs text-[var(--text-tertiary)] max-w-xs text-center leading-relaxed">
              Your prompt will be augmented with avant-garde design philosophies to create premium, abstract logo concepts
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
