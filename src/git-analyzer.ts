import { execSync } from 'node:child_process';
import * as path from 'node:path';

export class GitRepoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitRepoError';
  }
}

export interface CrimeSceneFile {
  file: string;
  panicCount: number;
  totalTouches: number;
}

export interface ParsedCommit {
  hash: string;
  timestamp: number;
  author: string;
  isMerge: boolean;
  subject: string;
  files: string[];
  linesAdded: number;
  linesDeleted: number;
}

export interface GitAnalysisResult {
  repoName: string;
  repoRoot: string;
  branch: string;
  totalCommits: number;
  nonMergeCommits: number;
  panicCommits: number;
  megaCommits: number;
  aiCommitMessages: number;
  peakBurstSpeed: number;
  totalLinesAdded: number;
  crimeSceneFiles: CrimeSceneFile[];
}

const LOCKFILE_NAMES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'bun.lock',
  'cargo.lock',
  'poetry.lock',
  'pipfile.lock',
  'composer.lock',
  'gemfile.lock',
  'go.sum',
  'flake.lock',
  'npm-shrinkwrap.json',
]);

const MINIFIED_SUFFIXES = ['.min.js', '.min.css', '.min.mjs', '.bundle.js', '.map'];

export function isIgnoredDiffAsset(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const base = path.posix.basename(normalized);
  if (LOCKFILE_NAMES.has(base)) {
    return true;
  }
  return MINIFIED_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

function normalizeNumstatPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  // Handle git numstat rename syntax: "dir/{old => new}/file" or "old => new"
  const braceRename = trimmed.match(/^(.*)\{[^}]* => ([^}]*)\}(.*)$/);
  if (braceRename) {
    const prefix = braceRename[1] ?? '';
    const newPart = braceRename[2] ?? '';
    const suffix = braceRename[3] ?? '';
    return `${prefix}${newPart}${suffix}`.replace(/\/+/g, '/');
  }
  const simpleRename = trimmed.match(/^.+ => (.+)$/);
  if (simpleRename && simpleRename[1]) {
    return simpleRename[1].trim();
  }
  return trimmed;
}

function runGit(command: string, cwd: string): string {
  return execSync(command, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function extractRepoName(repoRoot: string): string {
  try {
    const remoteUrl = runGit('git remote get-url origin', repoRoot).trim();
    if (remoteUrl) {
      const cleaned = remoteUrl.replace(/\/+$/, '').replace(/\.git$/i, '');
      const sshMatch = cleaned.match(/[:/]([^/:]+)$/);
      if (sshMatch && sshMatch[1]) {
        return sshMatch[1];
      }
    }
  } catch {
    // No origin remote configured; fall back to directory name
  }
  return path.basename(repoRoot) || 'unknown-repo';
}

function extractBranchName(repoRoot: string): string {
  try {
    const sym = runGit('git symbolic-ref --short HEAD', repoRoot).trim();
    if (sym) return sym;
  } catch {
    // Detached HEAD or other ref state
  }
  try {
    const abbrev = runGit('git rev-parse --abbrev-ref HEAD', repoRoot).trim();
    if (abbrev && abbrev !== 'HEAD') return abbrev;
  } catch {
    // Ignore
  }
  return 'detached-HEAD';
}

export function isAiCommitMessage(subject: string): boolean {
  const s = subject.trim();
  if (!s) return false;

  // Classic direct LLM commit phrasing patterns
  const directPatterns: RegExp[] = [
    /^feat:\s*(implement|add)\s+comprehensive\b/i,
    /^refactor:\s*enhance\b/i,
    /^chore:\s*update\s+dependencies\b/i,
    /^(feat|fix|refactor|chore|docs|style|perf|test|build|ci)(\([^)]+\))?:\s*(implement|introduce|streamline|optimize|leverage|utilize|ensure|establish|add\s+robust|handle\s+edge\s+cases|improve\s+overall)\b/i,
  ];

  if (directPatterns.some((re) => re.test(s))) {
    return true;
  }

  // Overly verbose multi-clause conventional commits (> 75 chars)
  const isConventional = /^(feat|fix|refactor|chore|docs|style|perf|test|build|ci)(\([^)]+\))?:\s+.+/i.test(s);
  if (isConventional && s.length > 75) {
    const clauseSignals = s.match(/,|;|\band\b|\bwith\b|\bfor\b|\bto\b|\bwhile\b|\bincluding\b/gi);
    if ((clauseSignals?.length ?? 0) >= 2) {
      return true;
    }
  }

  // Excessive or repetitive emojis
  const emojis = s.match(/\p{Extended_Pictographic}/gu) ?? [];
  if (emojis.length >= 3) {
    return true;
  }
  if (emojis.length >= 2) {
    const unique = new Set(emojis);
    if (unique.size < emojis.length) {
      return true;
    }
  }

  return false;
}

export function analyzeGitHistory(cwd: string = process.cwd(), limit: number = 150): GitAnalysisResult {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 5000));

  let insideWorkTree = '';
  try {
    insideWorkTree = runGit('git rev-parse --is-inside-work-tree', cwd).trim();
  } catch {
    throw new GitRepoError('Current directory is not a Git repository. Run slop-meter inside a git project.');
  }

  if (insideWorkTree !== 'true') {
    throw new GitRepoError('Current directory is not inside a Git working tree.');
  }

  const repoRoot = runGit('git rev-parse --show-toplevel', cwd).trim();
  const repoName = extractRepoName(repoRoot);
  const branch = extractBranchName(repoRoot);

  // Verify repository has at least one commit
  let hasCommits = false;
  try {
    runGit('git rev-parse --verify HEAD', repoRoot);
    hasCommits = true;
  } catch {
    hasCommits = false;
  }

  if (!hasCommits) {
    return {
      repoName,
      repoRoot,
      branch,
      totalCommits: 0,
      nonMergeCommits: 0,
      panicCommits: 0,
      megaCommits: 0,
      aiCommitMessages: 0,
      peakBurstSpeed: 0,
      totalLinesAdded: 0,
      crimeSceneFiles: [],
    };
  }

  // Single optimized git log call with custom record separator (%x1e) and pipe-delimited metadata
  const rawLog = runGit(
    `git log -n ${safeLimit} --pretty=format:"%x1e%H|%at|%an|%P|%s" --numstat`,
    repoRoot
  );

  const rawChunks = rawLog.split('\x1e').filter((chunk) => chunk.trim().length > 0);
  const commitsNewestFirst: ParsedCommit[] = [];

  for (const chunk of rawChunks) {
    const lines = chunk.split(/\r?\n/);
    const header = lines[0]?.trim();
    if (!header) continue;

    const parts = header.split('|');
    if (parts.length < 5) continue;

    const hash = parts[0] ?? '';
    const timestamp = Number.parseInt(parts[1] ?? '0', 10) || 0;
    const author = parts[2] ?? '';
    const parentsRaw = (parts[3] ?? '').trim();
    const subject = parts.slice(4).join('|').trim();
    const parentCount = parentsRaw ? parentsRaw.split(/\s+/).length : 0;
    const isMerge = parentCount > 1;

    const files: string[] = [];
    let linesAdded = 0;
    let linesDeleted = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;
      const statMatch = line.match(/^(-|\d+)\t(-|\d+)\t(.+)$/);
      if (!statMatch) continue;

      const added = statMatch[1] === '-' ? 0 : Number.parseInt(statMatch[1] ?? '0', 10);
      const deleted = statMatch[2] === '-' ? 0 : Number.parseInt(statMatch[2] ?? '0', 10);
      const filePath = normalizeNumstatPath(statMatch[3] ?? '');

      if (!filePath || isIgnoredDiffAsset(filePath)) {
        continue;
      }

      files.push(filePath);
      linesAdded += added;
      linesDeleted += deleted;
    }

    commitsNewestFirst.push({
      hash,
      timestamp,
      author,
      isMerge,
      subject,
      files,
      linesAdded,
      linesDeleted,
    });
  }

  // Process chronologically (oldest -> newest)
  const commitsChrono = commitsNewestFirst.slice().reverse();

  let panicCommits = 0;
  let megaCommits = 0;
  let aiCommitMessages = 0;
  let peakBurstSpeed = 0;
  let totalLinesAdded = 0;
  let nonMergeCommits = 0;

  const lastTouchByFile = new Map<string, number>();
  const fileStats = new Map<string, { panicCount: number; totalTouches: number }>();
  let prevNonMerge: ParsedCommit | null = null;

  for (const commit of commitsChrono) {
    if (!commit.isMerge) {
      nonMergeCommits += 1;
      totalLinesAdded += commit.linesAdded;

      if (commit.linesAdded > 400) {
        megaCommits += 1;
      }

      if (isAiCommitMessage(commit.subject)) {
        aiCommitMessages += 1;
      }

      if (prevNonMerge) {
        const dtSeconds = commit.timestamp - prevNonMerge.timestamp;
        if (dtSeconds >= 0 && commit.linesAdded > 0) {
          // Clamp minimum window to 15s to prevent division spikes on identical timestamps
          const dtMinutes = Math.max(dtSeconds, 15) / 60;
          const speed = Math.round(commit.linesAdded / dtMinutes);
          if (speed > peakBurstSpeed) {
            peakBurstSpeed = speed;
          }
        }
      }

      let commitTriggeredPanic = false;
      const uniqueFiles = new Set(commit.files);

      for (const file of uniqueFiles) {
        const currentStat = fileStats.get(file) ?? { panicCount: 0, totalTouches: 0 };
        currentStat.totalTouches += 1;

        const prevTouch = lastTouchByFile.get(file);
        if (prevTouch !== undefined) {
          const fileDelta = commit.timestamp - prevTouch;
          if (fileDelta >= 0 && fileDelta < 180) {
            currentStat.panicCount += 1;
            commitTriggeredPanic = true;
          }
        }

        fileStats.set(file, currentStat);
        lastTouchByFile.set(file, commit.timestamp);
      }

      if (commitTriggeredPanic) {
        panicCommits += 1;
      }

      prevNonMerge = commit;
    } else {
      // Still count non-auto-merge messages if desired, or skip merge boilerplate
      if (!/^Merge (pull request|branch|remote-tracking branch)\b/i.test(commit.subject)) {
        if (isAiCommitMessage(commit.subject)) {
          aiCommitMessages += 1;
        }
      }
    }
  }

  const crimeSceneFiles: CrimeSceneFile[] = Array.from(fileStats.entries())
    .filter(([, stat]) => stat.panicCount > 0)
    .map(([file, stat]) => ({
      file,
      panicCount: stat.panicCount,
      totalTouches: stat.totalTouches,
    }))
    .sort((a, b) => b.panicCount - a.panicCount || b.totalTouches - a.totalTouches)
    .slice(0, 5);

  return {
    repoName,
    repoRoot,
    branch,
    totalCommits: commitsNewestFirst.length,
    nonMergeCommits,
    panicCommits,
    megaCommits,
    aiCommitMessages,
    peakBurstSpeed,
    totalLinesAdded,
    crimeSceneFiles,
  };
}
