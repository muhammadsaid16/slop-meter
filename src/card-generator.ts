import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { GitAnalysisResult } from './git-analyzer.js';
import type { SlopScoreReport } from './scoring.js';

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 675;
const PADDING_X = 56;
const CONTENT_WIDTH = CARD_WIDTH - PADDING_X * 2;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawRoundedRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
  maxFontSize: number,
  minFontSize: number,
  weight: string,
  family: string
): { fontSize: number; displayText: string } {
  let fontSize = maxFontSize;
  while (fontSize > minFontSize) {
    ctx.font = `${weight} ${fontSize}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return { fontSize, displayText: text };
    }
    fontSize -= 2;
  }

  ctx.font = `${weight} ${minFontSize}px ${family}`;
  let truncated = text;
  while (truncated.length > 3 && ctx.measureText(`${truncated}...`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  const displayText =
    ctx.measureText(text).width <= maxWidth ? text : `${truncated}...`;
  return { fontSize: minFontSize, displayText };
}

export interface GenerateCardOptions {
  git: GitAnalysisResult;
  report: SlopScoreReport;
  outPath: string;
}

export function generateShareCard({ git, report, outPath }: GenerateCardOptions): string {
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');
  const accent = report.archetype.accentColor;

  // 1. Deep Obsidian Base Background (#09090B)
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle ambient glow under the hero score
  const ambientGlow = ctx.createRadialGradient(220, 260, 10, 220, 260, 420);
  ambientGlow.addColorStop(0, hexToRgba(accent, 0.14));
  ambientGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = ambientGlow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 2. Architectural Dot-Grid Pattern
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  const gridSpacing = 24;
  for (let gx = 24; gx < CARD_WIDTH; gx += gridSpacing) {
    for (let gy = 24; gy < CARD_HEIGHT; gy += gridSpacing) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // 3. Glowing Top Border in Archetype Accent Color
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, CARD_WIDTH, 5);

  const topGlow = ctx.createLinearGradient(0, 5, 0, 56);
  topGlow.addColorStop(0, hexToRgba(accent, 0.24));
  topGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 5, CARD_WIDTH, 51);

  // Outer subtle frame line
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2);

  // 4. Header Bar
  // Left indicator + title
  ctx.fillStyle = accent;
  ctx.fillRect(PADDING_X, 46, 10, 10);

  ctx.font = '700 16px monospace';
  ctx.fillStyle = '#E4E4E7';
  ctx.textBaseline = 'middle';
  ctx.fillText('SLOP-METER // GIT FORENSIC AUDIT', PADDING_X + 20, 51);

  // Right badge: 100% LOCAL • ZERO AI TELEMETRY
  const badgeText = '100% LOCAL • ZERO AI TELEMETRY';
  ctx.font = '700 12px monospace';
  const badgeTextW = ctx.measureText(badgeText).width;
  const badgePadX = 14;
  const badgeW = badgeTextW + badgePadX * 2;
  const badgeH = 28;
  const badgeX = CARD_WIDTH - PADDING_X - badgeW;
  const badgeY = 37;

  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 4);
  ctx.fillStyle = '#121216';
  ctx.fill();
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#A1A1AA';
  ctx.fillText(badgeText, badgeX + badgePadX, badgeY + badgeH / 2 + 0.5);

  // Header divider
  ctx.fillStyle = '#1F1F24';
  ctx.fillRect(PADDING_X, 84, CONTENT_WIDTH, 1);

  // 5. Main Hero Section
  // Target metadata eyebrow
  ctx.font = '600 13px monospace';
  ctx.fillStyle = '#71717A';
  const commitWord = git.totalCommits === 1 ? 'COMMIT' : 'COMMITS';
  const rawMeta = `TARGET REPOSITORY  •  BRANCH: ${git.branch}  •  ${git.totalCommits} ${commitWord} SCANNED`;
  const fittedMeta = fitText(ctx, rawMeta, CONTENT_WIDTH, 13, 10, '600', 'monospace');
  ctx.font = `600 ${fittedMeta.fontSize}px monospace`;
  ctx.fillText(fittedMeta.displayText, PADDING_X, 118);

  // Repository Name (dynamically scaled so it never clips)
  const fittedRepo = fitText(ctx, git.repoName, CONTENT_WIDTH, 46, 22, '800', 'sans-serif');
  ctx.font = `800 ${fittedRepo.fontSize}px sans-serif`;
  ctx.fillStyle = '#FAFAFA';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fittedRepo.displayText, PADDING_X, 174);

  // Massive Percentage Readout + VIBE CODED + Archetype Pill
  const scoreStr = `${report.slopScore}%`;
  ctx.font = '800 108px monospace';
  const scoreWidth = ctx.measureText(scoreStr).width;

  const scoreY = 292;
  // Soft shadow behind huge percentage
  ctx.save();
  ctx.shadowColor = hexToRgba(accent, 0.35);
  ctx.shadowBlur = 24;
  ctx.fillStyle = accent;
  ctx.fillText(scoreStr, PADDING_X, scoreY);
  ctx.restore();

  // Right column beside massive score
  const rightColX = PADDING_X + scoreWidth + 28;
  const rightColMaxW = CARD_WIDTH - PADDING_X - rightColX;

  // "VIBE CODED" label + Archetype Pill on upper tier
  ctx.font = '800 19px monospace';
  ctx.fillStyle = '#E4E4E7';
  const vibeLabel = 'VIBE CODED';
  const vibeLabelW = ctx.measureText(vibeLabel).width;
  ctx.fillText(vibeLabel, rightColX, 232);

  // Archetype Pill next to VIBE CODED (or below if narrow)
  const pillText = report.archetype.title;
  ctx.font = '800 14px monospace';
  const pillTextW = ctx.measureText(pillText).width;
  const pillPadX = 14;
  const pillW = pillTextW + pillPadX * 2;
  const pillH = 30;

  const pillFitsInline = vibeLabelW + 16 + pillW <= rightColMaxW;
  const pillX = pillFitsInline ? rightColX + vibeLabelW + 16 : rightColX;
  const pillY = pillFitsInline ? 210 : 244;

  drawRoundedRect(ctx, pillX, pillY, Math.min(pillW, rightColMaxW), pillH, 5);
  ctx.fillStyle = hexToRgba(accent, 0.16);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const fittedPill = fitText(
    ctx,
    pillText,
    Math.min(pillW, rightColMaxW) - pillPadX * 2,
    14,
    10,
    '800',
    'monospace'
  );
  ctx.font = `800 ${fittedPill.fontSize}px monospace`;
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(fittedPill.displayText, pillX + pillPadX, pillY + pillH / 2 + 0.5);

  // Tagline below
  ctx.textBaseline = 'alphabetic';
  const taglineY = pillFitsInline ? 276 : 298;
  const fittedTagline = fitText(
    ctx,
    report.archetype.tagline,
    rightColMaxW,
    20,
    13,
    '500',
    'sans-serif'
  );
  ctx.font = `500 ${fittedTagline.fontSize}px sans-serif`;
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText(fittedTagline.displayText, rightColX, taglineY);

  // 6. Sleek Horizontal Progress Bar with Segmented Ticks
  const barX = PADDING_X;
  const barY = 332;
  const barW = CONTENT_WIDTH;
  const barH = 26;

  drawRoundedRect(ctx, barX, barY, barW, barH, 4);
  ctx.fillStyle = '#121216';
  ctx.fill();
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Fill bar
  const fillW = report.slopScore > 0 ? Math.max(12, Math.round((report.slopScore / 100) * barW)) : 0;
  if (fillW > 0) {
    ctx.save();
    drawRoundedRect(ctx, barX + 1, barY + 1, barW - 2, barH - 2, 3);
    ctx.clip();

    const barGrad = ctx.createLinearGradient(barX, barY, barX + fillW, barY);
    barGrad.addColorStop(0, hexToRgba(accent, 0.72));
    barGrad.addColorStop(1, accent);
    ctx.fillStyle = barGrad;
    ctx.fillRect(barX, barY, fillW, barH);
    ctx.restore();
  }

  // Segmented ticks (20 segments -> every 5%)
  ctx.fillStyle = '#09090B';
  const segments = 20;
  for (let i = 1; i < segments; i++) {
    const tickX = Math.round(barX + (barW / segments) * i);
    ctx.fillRect(tickX - 1, barY + 1, 2, barH - 2);
  }

  // Scale labels under progress bar
  ctx.font = '600 11px monospace';
  ctx.fillStyle = '#52525B';
  ctx.textBaseline = 'top';
  const ticks = [
    { label: '0% ARTISANAL', pct: 0, align: 'left' as const },
    { label: '25%', pct: 0.25, align: 'center' as const },
    { label: '50% TAB-WARRIOR', pct: 0.5, align: 'center' as const },
    { label: '75%', pct: 0.75, align: 'center' as const },
    { label: '100% PURE SLOP', pct: 1, align: 'right' as const },
  ];
  for (const t of ticks) {
    const tx = barX + barW * t.pct;
    ctx.textAlign = t.align;
    ctx.fillText(t.label, tx, barY + barH + 8);
  }
  ctx.textAlign = 'left';

  // 7. 4-Column Metric Grid Cards
  const gridY = 412;
  const gridGap = 20;
  const cardW = (CONTENT_WIDTH - gridGap * 3) / 4;
  const cardH = 166;

  const metrics = [
    {
      label: 'PANIC COMMITS',
      value: `${report.highlights.panicCommits} ${report.highlights.panicCommits === 1 ? 'burst' : 'bursts'}`,
      sub: '< 3m same-file loops',
      active: report.highlights.panicCommits > 0,
    },
    {
      label: 'MEGA DIFFS',
      value: `${report.highlights.megaCommits} ${report.highlights.megaCommits === 1 ? 'dump' : 'dumps'}`,
      sub: '> 400 LOC single commit',
      active: report.highlights.megaCommits > 0,
    },
    {
      label: 'COMMENT BLOAT',
      value: `${report.highlights.commentBloatPercent.toFixed(1)}%`,
      sub: 'comment-to-code ratio',
      active: report.highlights.commentBloatPercent >= 15,
    },
    {
      label: 'AI COMMIT STYLE',
      value: `${report.highlights.aiCommitPercent}% match`,
      sub: 'LLM phrasing heuristics',
      active: report.highlights.aiCommitPercent > 0,
    },
  ];

  metrics.forEach((metric, index) => {
    const cx = PADDING_X + index * (cardW + gridGap);

    drawRoundedRect(ctx, cx, gridY, cardW, cardH, 6);
    ctx.fillStyle = '#111115';
    ctx.fill();
    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Top micro-accent bar
    ctx.fillStyle = metric.active ? accent : '#3F3F46';
    ctx.fillRect(cx + 20, gridY + 20, 28, 3);

    // Metric label
    ctx.font = '700 13px monospace';
    ctx.fillStyle = '#A1A1AA';
    ctx.textBaseline = 'top';
    ctx.fillText(metric.label, cx + 20, gridY + 36);

    // Metric main value (fitted to card inner width)
    const innerW = cardW - 40;
    const fittedVal = fitText(ctx, metric.value, innerW, 34, 20, '800', 'monospace');
    ctx.font = `800 ${fittedVal.fontSize}px monospace`;
    ctx.fillStyle = '#FAFAFA';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fittedVal.displayText, cx + 20, gridY + 110);

    // Metric sub-caption
    const fittedSub = fitText(ctx, metric.sub, innerW, 13, 10, '500', 'sans-serif');
    ctx.font = `500 ${fittedSub.fontSize}px sans-serif`;
    ctx.fillStyle = '#71717A';
    ctx.fillText(fittedSub.displayText, cx + 20, gridY + 140);
  });

  // 8. Footer Watermark
  ctx.fillStyle = '#1F1F24';
  ctx.fillRect(PADDING_X, 604, CONTENT_WIDTH, 1);

  ctx.font = '600 14px monospace';
  ctx.fillStyle = '#71717A';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'Run on your repo: npx slop-meter  •  github.com/muhammadsaid16/slop-meter',
    PADDING_X,
    636
  );

  // Right side subtle build stamp
  ctx.textAlign = 'right';
  ctx.fillStyle = '#52525B';
  ctx.font = '700 12px monospace';
  ctx.fillText('OFFLINE FORENSIC REPORT', CARD_WIDTH - PADDING_X, 636);
  ctx.textAlign = 'left';

  // Write PNG to disk
  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const pngBuffer = canvas.toBuffer('image/png');
  fs.writeFileSync(resolvedOut, pngBuffer);

  return resolvedOut;
}
