import { execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface CodeScanResult {
  filesScanned: number;
  totalCodeLines: number;
  totalCommentLines: number;
  commentToCodeRatio: number;
  obviousComments: number;
  obviousCommentRatio: number;
  genericNameCount: number;
  totalIdentifierCount: number;
  genericNamingDensity: number;
  tryCatchCount: number;
  functionCount: number;
  tryCatchBloat: number;
}

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.cpp',
  '.c',
  '.cs',
  '.vue',
  '.svelte',
]);

const IGNORED_PATH_SEGMENTS = ['node_modules/', 'dist/', 'build/', '.next/', 'coverage/', '.git/'];

const LOCKFILES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'bun.lock',
  'cargo.lock',
  'poetry.lock',
  'composer.lock',
  'gemfile.lock',
]);

const MAX_FILES_TO_SCAN = 300;
const MAX_FILE_BYTES = 1024 * 1024; // 1MB guard for generated artifacts

const CAPTAIN_OBVIOUS_REGEX =
  /^(?:\/\/+|#|\*|\/\*+)\s*(?:increment|initialize|init|handle|return|get\s+the|set\s+the|update\s+the|create\s+a|create\s+the|delete\s+the|remove\s+the|check\s+if|loop\s+through|iterate\s+over|define\s+the|declare\s+the|import\s+|export\s+|fetch\s+the|load\s+the|save\s+the|render\s+the|validate\s+the|parse\s+the|format\s+the|calculate\s+the|compute\s+the|log\s+the|print\s+the|store\s+the|add\s+the|convert\s+the|extract\s+the|sort\s+the|filter\s+the)\b/i;

const GENERIC_NAME_REGEX =
  /\b(data|result|item|response|payload|handleAction|processData|updatedData|temp|res)\b/g;

const IDENTIFIER_REGEX = /\b[A-Za-z_$][A-Za-z0-9_$]*\b/g;

function shouldIncludeFile(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/');
  const lower = normalized.toLowerCase();

  for (const segment of IGNORED_PATH_SEGMENTS) {
    if (lower.startsWith(segment) || lower.includes(`/${segment}`)) {
      return false;
    }
  }

  const base = path.posix.basename(lower);
  if (LOCKFILES.has(base)) {
    return false;
  }
  if (base.endsWith('.min.js') || base.endsWith('.min.css') || base.endsWith('.d.ts')) {
    return false;
  }

  const ext = path.posix.extname(base);
  return SOURCE_EXTENSIONS.has(ext);
}

function stripStringsFromLine(line: string): string {
  // Replace single, double, and backtick quoted strings with spaces to avoid false identifier hits
  return line
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

export function scanCodebase(repoRoot: string): CodeScanResult {
  let rawFiles = '';
  try {
    rawFiles = execSync('git ls-files -z', {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    rawFiles = '';
  }

  const trackedFiles = rawFiles
    .split('\0')
    .map((f) => f.trim())
    .filter((f) => f.length > 0 && shouldIncludeFile(f))
    .slice(0, MAX_FILES_TO_SCAN);

  let filesScanned = 0;
  let totalCodeLines = 0;
  let totalCommentLines = 0;
  let obviousComments = 0;
  let genericNameCount = 0;
  let totalIdentifierCount = 0;
  let tryCatchCount = 0;
  let functionCount = 0;

  for (const relPath of trackedFiles) {
    const absPath = path.join(repoRoot, relPath);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(absPath);
    } catch {
      continue;
    }

    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) {
      continue;
    }

    let content = '';
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    filesScanned += 1;
    const ext = path.extname(relPath).toLowerCase();
    const isPython = ext === '.py';
    const lines = content.split(/\r?\n/);

    let inBlockComment = false;
    let inPyDocstring: string | null = null;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      if (isPython) {
        if (inPyDocstring) {
          totalCommentLines += 1;
          if (trimmed.includes(inPyDocstring)) {
            inPyDocstring = null;
          }
          continue;
        }
        if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
          const delim = trimmed.slice(0, 3);
          totalCommentLines += 1;
          const rest = trimmed.slice(3);
          if (!rest.includes(delim)) {
            inPyDocstring = delim;
          }
          continue;
        }
        if (trimmed.startsWith('#')) {
          totalCommentLines += 1;
          if (CAPTAIN_OBVIOUS_REGEX.test(trimmed)) {
            obviousComments += 1;
          }
          continue;
        }
      } else {
        if (inBlockComment) {
          totalCommentLines += 1;
          if (CAPTAIN_OBVIOUS_REGEX.test(trimmed)) {
            obviousComments += 1;
          }
          if (trimmed.includes('*/')) {
            inBlockComment = false;
          }
          continue;
        }

        if (trimmed.startsWith('/*')) {
          totalCommentLines += 1;
          if (CAPTAIN_OBVIOUS_REGEX.test(trimmed)) {
            obviousComments += 1;
          }
          if (!trimmed.includes('*/')) {
            inBlockComment = true;
          }
          continue;
        }

        if (trimmed.startsWith('//')) {
          totalCommentLines += 1;
          if (CAPTAIN_OBVIOUS_REGEX.test(trimmed)) {
            obviousComments += 1;
          }
          continue;
        }
      }

      // Non-empty code line
      totalCodeLines += 1;

      // Strip inline trailing comments before scanning code heuristics
      const withoutInlineComment = isPython
        ? trimmed.replace(/\s+#.*$/, '')
        : trimmed.replace(/\s+\/\/.*$/, '');
      const cleanCode = stripStringsFromLine(withoutInlineComment);

      // Count generic vs total identifiers
      const allIds = cleanCode.match(IDENTIFIER_REGEX);
      if (allIds) {
        totalIdentifierCount += allIds.length;
      }
      const genericIds = cleanCode.match(GENERIC_NAME_REGEX);
      if (genericIds) {
        genericNameCount += genericIds.length;
      }

      // Count try/catch blocks & function definitions
      if (isPython) {
        if (/^try\s*:/.test(cleanCode)) {
          tryCatchCount += 1;
        }
        if (/^(?:async\s+)?def\s+[A-Za-z_]\w*\s*\(/.test(cleanCode)) {
          functionCount += 1;
        }
      } else {
        if (/\btry\s*\{/.test(cleanCode)) {
          tryCatchCount += 1;
        }
        if (
          /\bfunction\b/.test(cleanCode) ||
          /=>\s*\{/.test(cleanCode) ||
          /\bfn\s+[A-Za-z_]\w*/.test(cleanCode) ||
          /\bfunc\s+[A-Za-z_]\w*/.test(cleanCode) ||
          /^(?:export\s+)?(?:public|private|protected|static|async|\s)*(?:[A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::\s*[\w<>\[\]|&.\s]+)?\s*\{/.test(
            cleanCode
          )
        ) {
          // Avoid counting control-flow statements like if (...) { / for (...) { / switch (...) {
          if (!/^(?:if|for|while|switch|catch|else)\b/.test(cleanCode)) {
            functionCount += 1;
          }
        }
      }
    }
  }

  const commentToCodeRatio = totalCodeLines > 0 ? totalCommentLines / totalCodeLines : 0;
  const obviousCommentRatio = totalCommentLines > 0 ? obviousComments / totalCommentLines : 0;
  const genericNamingDensity = totalIdentifierCount > 0 ? genericNameCount / totalIdentifierCount : 0;
  const tryCatchBloat =
    functionCount > 0 ? tryCatchCount / functionCount : tryCatchCount > 0 ? 1 : 0;

  return {
    filesScanned,
    totalCodeLines,
    totalCommentLines,
    commentToCodeRatio,
    obviousComments,
    obviousCommentRatio,
    genericNameCount,
    totalIdentifierCount,
    genericNamingDensity,
    tryCatchCount,
    functionCount,
    tryCatchBloat,
  };
}
