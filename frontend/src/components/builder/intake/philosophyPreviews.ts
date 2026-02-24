import type { DesignPhilosophy } from '@/types';

export const PHILOSOPHY_META: Record<DesignPhilosophy, { label: string; tagline: string }> = {
  void_glass: { label: 'Void Glass', tagline: 'Obsidian dark · Electric blue · Glass morphism' },
  editorial_precision: { label: 'Editorial Precision', tagline: 'Pure white · Ink black · Swiss grid' },
  raw_signal: { label: 'Raw Signal', tagline: 'Terminal green · Near-black · Monospace grid' },
  terra_warmth: { label: 'Terra Warmth', tagline: 'Warm stone · Deep amber · Organic curves' },
  neon_flux: { label: 'Neon Flux', tagline: 'Deep violet · Hot magenta · Cyberpunk glow' },
};

function previewHtml(bg: string, accent: string, text: string, textSub: string, border: string, fontFamily: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:${bg};font-family:${fontFamily},system-ui,sans-serif;padding:14px;height:100vh;overflow:hidden}
.bar{background:${accent}22;border:1px solid ${accent}33;border-radius:6px;padding:6px 10px;display:flex;align-items:center;gap:8px;margin-bottom:10px}
.dot{width:6px;height:6px;border-radius:50%;background:${accent}}
.title{color:${text};font-size:10px;font-weight:600;letter-spacing:0.05em}
.card{border:1px solid ${border};border-radius:8px;padding:10px;margin-bottom:8px}
.label{color:${textSub};font-size:8px;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:4px}
.val{color:${text};font-size:11px}
.btn{background:${accent};color:#fff;border:none;border-radius:6px;padding:5px 12px;font-size:9px;font-weight:600;letter-spacing:0.04em;cursor:pointer;display:inline-block;margin-top:6px}
.row{display:flex;gap:6px}
.row .card{flex:1}
</style></head><body>
<div class="bar"><div class="dot"></div><div class="title">AgentBox Preview</div></div>
<div class="row">
  <div class="card"><div class="label">Status</div><div class="val">Building...</div></div>
  <div class="card"><div class="label">Phase</div><div class="val">Structure</div></div>
</div>
<div class="card"><div class="label">Current task</div><div class="val">Generating layout components</div></div>
<div class="btn">Approve &amp; continue</div>
</body></html>`;
}

export const PHILOSOPHY_PREVIEWS: Record<DesignPhilosophy, string> = {
  void_glass: previewHtml('#050508', '#3b82f6', '#e8e8f0', '#6666a0', 'rgba(100,100,255,0.10)', 'Inter'),
  editorial_precision: previewHtml('#fafafa', '#111111', '#111111', '#666666', 'rgba(0,0,0,0.10)', "'Times New Roman'"),
  raw_signal: previewHtml('#040f04', '#22c55e', '#c8f0c8', '#5a8a5a', 'rgba(34,197,94,0.10)', "'Courier New'"),
  terra_warmth: previewHtml('#0f0c09', '#d97706', '#f0e8d8', '#9a8870', 'rgba(217,119,6,0.10)', 'Georgia'),
  neon_flux: previewHtml('#07030f', '#e040fb', '#f0e0ff', '#8060a0', 'rgba(224,64,251,0.10)', 'Inter'),
};
