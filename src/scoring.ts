import type { CodeScanResult } from './code-scanner.js';
import type { GitAnalysisResult } from './git-analyzer.js';

export interface Archetype {
  title: string;
  tagline: string;
  accentColor: string;
  tier: 'low' | 'moderate' | 'elevated' | 'high' | 'critical';
}

export interface HeuristicScore {
  id: 'panic' | 'mega' | 'comments' | 'aiCommits' | 'naming';
  label: string;
  weight: number;
  score: number; // 0-100 normalized sub-index
  weightedContribution: number;
  summary: string;
}

export interface SlopScoreReport {
  slopScore: number; // 0-100 integer
  archetype: Archetype;
  breakdown: HeuristicScore[];
  highlights: {
    panicCommits: number;
    megaCommits: number;
    commentBloatPercent: number;
    aiCommitPercent: number;
    genericNamingPercent: number;
    tryCatchBloatPercent: number;
    peakBurstSpeed: number;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function classifyArchetype(slopScore: number): Archetype {
  if (slopScore <= 20) {
    return {
      title: 'ARTISANAL HAND-CODER',
      tagline: 'Forged by human hands under candlelight.',
      accentColor: '#00F5D4',
      tier: 'low',
    };
  }
  if (slopScore <= 45) {
    return {
      title: 'CYBORG COPILOT',
      tagline: 'Balanced synergy between human intent and silicon.',
      accentColor: '#3B82F6',
      tier: 'moderate',
    };
  }
  if (slopScore <= 70) {
    return {
      title: 'TAB-KEY WARRIOR',
      tagline: 'Your Tab key has seen things no key should see.',
      accentColor: '#EAB308',
      tier: 'elevated',
    };
  }
  if (slopScore <= 89) {
    return {
      title: 'VIBE ARCHITECT',
      tagline: "You don't read the diff; you feel the vibes.",
      accentColor: '#F97316',
      tier: 'high',
    };
  }
  return {
    title: 'PROMPT-AND-PRAY DEITY',
    tagline: 'Zero idea how it works, 100% shipped to prod.',
    accentColor: '#FF2A5F',
    tier: 'critical',
  };
}

export function calculateSlopScore(
  git: GitAnalysisResult,
  code: CodeScanResult
): SlopScoreReport {
  const commitDenom = Math.max(git.nonMergeCommits, git.totalCommits, 1);

  // 1. Panic Commit Loop Index (25% weight)
  const panicRate = git.totalCommits > 0 ? git.panicCommits / commitDenom : 0;
  const panicScore =
    git.panicCommits === 0
      ? 0
      : clamp(
          Math.round((panicRate / 0.25) * 85 + Math.min(git.panicCommits * 1.5, 15)),
          0,
          100
        );

  // 2. Mega-Diff / Copy-Paste Surge Index (25% weight)
  // Avoid overly penalizing a brand-new 1-commit repo for its single initial commit
  const effectiveMegaCount =
    git.nonMergeCommits <= 1 && git.megaCommits === 1 ? 0.35 : git.megaCommits;
  const megaRate = git.totalCommits > 0 ? effectiveMegaCount / commitDenom : 0;
  const megaRateComponent = clamp((megaRate / 0.2) * 75, 0, 75);
  const burstComponent =
    git.nonMergeCommits > 1 ? clamp((git.peakBurstSpeed / 800) * 25, 0, 25) : 0;
  const megaScore = clamp(Math.round(megaRateComponent + burstComponent), 0, 100);

  // 3. Comment Bloat & Obvious-Comment Index (20% weight)
  const commentRatioComponent = clamp(((code.commentToCodeRatio - 0.08) / 0.32) * 55, 0, 55);
  const obviousToCodeRatio =
    code.totalCodeLines > 0 ? code.obviousComments / code.totalCodeLines : 0;
  const obviousComponent = clamp((obviousToCodeRatio / 0.03) * 35, 0, 35);
  const tryCatchComponent = clamp(((code.tryCatchBloat - 0.15) / 0.5) * 10, 0, 10);
  const commentScore =
    code.filesScanned === 0
      ? 0
      : clamp(Math.round(commentRatioComponent + obviousComponent + tryCatchComponent), 0, 100);

  // 4. LLM Commit Message Fingerprint (15% weight)
  const aiCommitRate = git.totalCommits > 0 ? git.aiCommitMessages / commitDenom : 0;
  const aiCommitScore =
    git.aiCommitMessages === 0 ? 0 : clamp(Math.round((aiCommitRate / 0.5) * 100), 0, 100);

  // 5. Generic Variable Naming Density (15% weight)
  const namingScore =
    code.filesScanned === 0 || code.totalIdentifierCount === 0
      ? 0
      : clamp(Math.round(((code.genericNamingDensity - 0.01) / 0.07) * 100), 0, 100);

  const breakdown: HeuristicScore[] = [
    {
      id: 'panic',
      label: 'Panic Commit Loop Index',
      weight: 0.25,
      score: panicScore,
      weightedContribution: Number((panicScore * 0.25).toFixed(2)),
      summary: `${git.panicCommits} rapid (<3m) same-file ${git.panicCommits === 1 ? 'burst' : 'bursts'}`,
    },
    {
      id: 'mega',
      label: 'Mega-Diff / Copy-Paste Surge',
      weight: 0.25,
      score: megaScore,
      weightedContribution: Number((megaScore * 0.25).toFixed(2)),
      summary: `${git.megaCommits} ${git.megaCommits === 1 ? 'mega-diff' : 'mega-diffs'} (>400 LOC), peak ${git.peakBurstSpeed} LOC/min`,
    },
    {
      id: 'comments',
      label: 'Comment & Defensive Bloat',
      weight: 0.2,
      score: commentScore,
      weightedContribution: Number((commentScore * 0.2).toFixed(2)),
      summary: `${(code.commentToCodeRatio * 100).toFixed(1)}% comment ratio, ${code.obviousComments} obvious ${code.obviousComments === 1 ? 'comment' : 'comments'}`,
    },
    {
      id: 'aiCommits',
      label: 'LLM Commit Fingerprint',
      weight: 0.15,
      score: aiCommitScore,
      weightedContribution: Number((aiCommitScore * 0.15).toFixed(2)),
      summary: `${git.aiCommitMessages}/${commitDenom} commits match LLM phrasing`,
    },
    {
      id: 'naming',
      label: 'Generic Variable Naming',
      weight: 0.15,
      score: namingScore,
      weightedContribution: Number((namingScore * 0.15).toFixed(2)),
      summary: `${(code.genericNamingDensity * 100).toFixed(1)}% generic identifiers (${code.genericNameCount} hits)`,
    },
  ];

  const rawTotal = breakdown.reduce((sum, item) => sum + item.score * item.weight, 0);
  const slopScore = clamp(Math.round(rawTotal), 0, 100);
  const archetype = classifyArchetype(slopScore);

  return {
    slopScore,
    archetype,
    breakdown,
    highlights: {
      panicCommits: git.panicCommits,
      megaCommits: git.megaCommits,
      commentBloatPercent: Number((code.commentToCodeRatio * 100).toFixed(1)),
      aiCommitPercent: git.totalCommits > 0 ? Math.round(aiCommitRate * 100) : 0,
      genericNamingPercent: Number((code.genericNamingDensity * 100).toFixed(1)),
      tryCatchBloatPercent: Number((code.tryCatchBloat * 100).toFixed(1)),
      peakBurstSpeed: git.peakBurstSpeed,
    },
  };
}
