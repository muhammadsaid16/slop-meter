import * as assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { generateShareCard } from '../src/card-generator.js';
import { scanCodebase } from '../src/code-scanner.js';
import { analyzeGitHistory, GitRepoError, isAiCommitMessage } from '../src/git-analyzer.js';
import { calculateSlopScore, classifyArchetype } from '../src/scoring.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function gitWithDate(repoDir: string, args: string[], isoDate: string): void {
  execFileSync('git', ['-C', repoDir, ...args], {
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: isoDate,
      GIT_COMMITTER_DATE: isoDate,
      GIT_AUTHOR_NAME: 'Test Bot',
      GIT_AUTHOR_EMAIL: 'test@slop-meter.local',
      GIT_COMMITTER_NAME: 'Test Bot',
      GIT_COMMITTER_EMAIL: 'test@slop-meter.local',
    },
  });
}

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('isAiCommitMessage detects LLM patterns and spares normal human commits', () => {
  assert.equal(isAiCommitMessage('feat: implement comprehensive auth middleware'), true);
  assert.equal(isAiCommitMessage('refactor: enhance user session caching'), true);
  assert.equal(isAiCommitMessage('chore: update dependencies'), true);
  assert.equal(
    isAiCommitMessage(
      'feat(api): add structured request validation, rate limiting, and retry handling for webhooks'
    ),
    true
  );
  assert.equal(isAiCommitMessage('fix: handle edge case 🚀🚀'), true);

  assert.equal(isAiCommitMessage('fix null pointer in parser'), false);
  assert.equal(isAiCommitMessage('feat: add --max-score flag'), false);
  assert.equal(isAiCommitMessage('bump timeout to 5s'), false);
});

test('classifyArchetype maps all 5 score tiers accurately', () => {
  assert.equal(classifyArchetype(0).title, 'ARTISANAL HAND-CODER');
  assert.equal(classifyArchetype(20).title, 'ARTISANAL HAND-CODER');
  assert.equal(classifyArchetype(21).title, 'CYBORG COPILOT');
  assert.equal(classifyArchetype(45).title, 'CYBORG COPILOT');
  assert.equal(classifyArchetype(46).title, 'TAB-KEY WARRIOR');
  assert.equal(classifyArchetype(70).title, 'TAB-KEY WARRIOR');
  assert.equal(classifyArchetype(71).title, 'VIBE ARCHITECT');
  assert.equal(classifyArchetype(89).title, 'VIBE ARCHITECT');
  assert.equal(classifyArchetype(90).title, 'PROMPT-AND-PRAY DEITY');
  assert.equal(classifyArchetype(100).title, 'PROMPT-AND-PRAY DEITY');
});

test('analyzeGitHistory throws GitRepoError outside a git repository', () => {
  const nonRepo = makeTempDir('slop-non-git-');
  assert.throws(() => analyzeGitHistory(nonRepo, 50), GitRepoError);
});

test('end-to-end analysis detects panic commits, mega-diffs (ignoring lockfiles), code bloat, and generates PNG', () => {
  const repo = makeTempDir('slop-e2e-repo-');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  execFileSync('git', ['-C', repo, 'init', '-q'], { stdio: 'ignore' });

  // Commit 1: >400 lines in src/app.ts + huge package-lock.json (ignored for mega-diff)
  const appLines = [
    '// Initialize the application handler\n',
    'export function handleAction(data: unknown) {\n',
  ];
  for (let i = 0; i < 420; i++) {
    appLines.push(`  // Increment counter ${i}\n  const temp = data;\n  const result = temp;\n`);
  }
  appLines.push('  try { return data; } catch (res) { return res; }\n}\n');
  fs.writeFileSync(path.join(repo, 'src/app.ts'), appLines.join(''), 'utf8');
  fs.writeFileSync(path.join(repo, 'package-lock.json'), '{\n'.repeat(600) + '}\n', 'utf8');

  gitWithDate(repo, ['add', '.'], '2026-11-28T10:00:00Z');
  gitWithDate(
    repo,
    ['commit', '-m', 'feat: implement comprehensive workflow engine'],
    '2026-11-28T10:00:00Z'
  );

  // Commit 2 & 3: <3m panic loop touching src/app.ts
  fs.appendFileSync(path.join(repo, 'src/app.ts'), '// Return the payload\nconst payload = 1;\n');
  gitWithDate(repo, ['add', '.'], '2026-11-28T10:01:00Z');
  gitWithDate(repo, ['commit', '-m', 'refactor: enhance payload handling'], '2026-11-28T10:01:00Z');

  fs.appendFileSync(path.join(repo, 'src/app.ts'), '// Handle the response\nconst response = 2;\n');
  gitWithDate(repo, ['add', '.'], '2026-11-28T10:02:00Z');
  gitWithDate(repo, ['commit', '-m', 'chore: update dependencies'], '2026-11-28T10:02:00Z');

  const git = analyzeGitHistory(repo, 100);
  assert.equal(git.totalCommits, 3);
  assert.equal(git.panicCommits, 2);
  assert.equal(git.megaCommits, 1);
  assert.equal(git.aiCommitMessages, 3);
  assert.equal(git.crimeSceneFiles[0]?.file, 'src/app.ts');
  assert.equal(git.crimeSceneFiles[0]?.panicCount, 2);

  const code = scanCodebase(git.repoRoot);
  assert.equal(code.filesScanned, 1);
  assert.ok(code.obviousComments >= 400);
  assert.ok(code.genericNamingDensity > 0.3);
  assert.ok(code.tryCatchBloat >= 1);

  const report = calculateSlopScore(git, code);
  assert.ok(report.slopScore >= 75, `expected high slopScore, got ${report.slopScore}`);

  const cardOut = path.join(repo, 'out', 'test-card.png');
  const savedPath = generateShareCard({ git, report, outPath: cardOut });
  assert.equal(fs.existsSync(savedPath), true);
  const pngHeader = fs.readFileSync(savedPath).subarray(0, 4);
  assert.deepEqual(Array.from(pngHeader), [0x89, 0x50, 0x4e, 0x47]);

  // Verify compiled CLI supports positional [path], --json, --no-card, and --max-score
  const cliPath = path.resolve(process.cwd(), 'dist', 'index.js');
  if (fs.existsSync(cliPath)) {
    const jsonOut = execSync(`node "${cliPath}" "${repo}" --json --no-card`, {
      encoding: 'utf8',
    });
    const parsed = JSON.parse(jsonOut) as { slopScore: number; cardPath: string | null };
    assert.equal(parsed.slopScore, report.slopScore);
    assert.equal(parsed.cardPath, null);

    let failedOnThreshold = false;
    try {
      execFileSync('node', [cliPath, repo, '--json', '--no-card', '--max-score', '10'], {
        stdio: 'pipe',
      });
    } catch {
      failedOnThreshold = true;
    }
    assert.equal(failedOnThreshold, true);
  }
});
