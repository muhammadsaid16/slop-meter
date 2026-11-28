import { intro, log, note, outro, spinner } from '@clack/prompts';
import { Command } from 'commander';
import * as path from 'node:path';
import pc from 'picocolors';
import { generateShareCard } from './card-generator.js';
import { scanCodebase } from './code-scanner.js';
import { analyzeGitHistory, GitRepoError } from './git-analyzer.js';
import { calculateSlopScore, type Archetype } from './scoring.js';

interface CliOptions {
  commits: string;
  limit?: string;
  out: string;
  card: boolean; // Commander maps --no-card to card: false
  json?: boolean;
}

function colorizeByTier(tier: Archetype['tier'], text: string): string {
  switch (tier) {
    case 'low':
      return pc.cyan(text);
    case 'moderate':
      return pc.blue(text);
    case 'elevated':
      return pc.yellow(text);
    case 'high':
      return pc.magenta(text);
    case 'critical':
      return pc.red(text);
  }
}

function renderProgressBar(score: number, width: number, tier: Archetype['tier']): string {
  const clamped = Math.max(0, Math.min(100, score));
  const filledCount = Math.round((clamped / 100) * width);
  const emptyCount = Math.max(0, width - filledCount);
  const filled = colorizeByTier(tier, '█'.repeat(filledCount));
  const empty = pc.dim('░'.repeat(emptyCount));
  return `${filled}${empty}`;
}

function renderMiniBar(score: number, width: number = 12): string {
  const clamped = Math.max(0, Math.min(100, score));
  const filledCount = Math.round((clamped / 100) * width);
  const emptyCount = Math.max(0, width - filledCount);
  const tier: Archetype['tier'] =
    clamped <= 20
      ? 'low'
      : clamped <= 45
        ? 'moderate'
        : clamped <= 70
          ? 'elevated'
          : clamped <= 89
            ? 'high'
            : 'critical';
  return `${colorizeByTier(tier, '█'.repeat(filledCount))}${pc.dim('░'.repeat(emptyCount))}`;
}

function parsePositiveInt(raw: string, flagName: string): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== raw.trim()) {
    throw new Error(`Invalid value for ${flagName}: "${raw}". Expected a positive integer.`);
  }
  return parsed;
}

async function main(): Promise<void> {
  const program = new Command();

  program
    .name('slop-meter')
    .description(
      '100% local Git forensic CLI that calculates your Vibe Coding / AI Slop Score and generates a viral PNG share card.'
    )
    .version('1.0.0')
    .option('-n, --commits <number>', 'Number of commits to analyze', '150')
    .option('--limit <number>', 'Alias for --commits')
    .option('-o, --out <path>', 'Output path for PNG share card', 'slop-card.png')
    .option('--no-card', 'Print terminal report only without generating PNG')
    .option('--json', 'Output raw JSON metrics for CI/scripting');

  program.parse(process.argv);
  const opts = program.opts<CliOptions>();
  const isJson = Boolean(opts.json);

  let commitLimit: number;
  try {
    const rawLimit = opts.limit ?? opts.commits;
    commitLimit = parsePositiveInt(rawLimit, opts.limit ? '--limit' : '--commits');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isJson) {
      console.error(JSON.stringify({ error: message }));
    } else {
      console.error(pc.red(`✖ ${message}`));
    }
    process.exit(1);
  }

  const cwd = process.cwd();

  if (isJson) {
    try {
      const git = analyzeGitHistory(cwd, commitLimit);
      const code = scanCodebase(git.repoRoot);
      const report = calculateSlopScore(git, code);
      const cardPath = opts.card
        ? generateShareCard({ git, report, outPath: opts.out })
        : null;

      console.log(
        JSON.stringify(
          {
            repo: {
              name: git.repoName,
              branch: git.branch,
              root: git.repoRoot,
            },
            slopScore: report.slopScore,
            archetype: report.archetype,
            breakdown: report.breakdown,
            highlights: report.highlights,
            git,
            code,
            cardPath,
          },
          null,
          2
        )
      );
      process.exit(0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(JSON.stringify({ error: message }));
      process.exit(1);
    }
  }

  // Interactive / Rich Clack UI flow
  console.log('');
  intro(pc.bold(pc.bgBlack(pc.cyan(' SLOP-METER // GIT FORENSIC AUDIT '))));

  const spin = spinner();
  spin.start('Inspecting local git commit history...');

  try {
    const git = analyzeGitHistory(cwd, commitLimit);

    spin.message(`Scanning tracked source files in ${pc.bold(git.repoName)}...`);
    const code = scanCodebase(git.repoRoot);

    spin.message('Computing weighted Vibe Coding / AI Slop Score...');
    const report = calculateSlopScore(git, code);

    let generatedCardPath: string | null = null;
    if (opts.card) {
      spin.message(`Rendering 1200x675 share card -> ${opts.out}...`);
      generatedCardPath = generateShareCard({
        git,
        report,
        outPath: opts.out,
      });
    }

    spin.stop(pc.green('Forensic audit complete (100% local, zero network calls).'));

    const { archetype, slopScore, breakdown, highlights } = report;
    const tierBadge = colorizeByTier(archetype.tier, pc.bold(`[ ${archetype.title} ]`));
    const scoreDisplay = colorizeByTier(archetype.tier, pc.bold(`${slopScore}%`));

    const commitLabel = git.totalCommits === 1 ? 'commit' : 'commits';
    const fileLabel = code.filesScanned === 1 ? 'tracked source file' : 'tracked source files';
    const obviousLabel = code.obviousComments === 1 ? 'Captain Obvious comment' : 'Captain Obvious comments';

    const summaryLines = [
      `${pc.dim('Repository:')}  ${pc.bold(git.repoName)} ${pc.dim(`(${git.branch})`)}`,
      `${pc.dim('Scope:')}       ${pc.white(`${git.totalCommits} ${commitLabel}`)} ${pc.dim('•')} ${pc.white(`${code.filesScanned} ${fileLabel}`)} ${pc.dim(`(${code.totalCodeLines.toLocaleString()} LOC)`)}`,
      '',
      `${pc.bold('SLOP SCORE:')}  ${scoreDisplay}  ${tierBadge}`,
      `${renderProgressBar(slopScore, 34, archetype.tier)}  ${pc.dim(`${slopScore}/100`)}`,
      `${pc.italic(pc.dim(`"${archetype.tagline}"`))}`,
    ];

    note(summaryLines.join('\n'), 'Verdict');

    const heuristicLines = breakdown.map((item) => {
      const weightPct = `${Math.round(item.weight * 100)}%`.padStart(3, ' ');
      const scorePct = `${item.score}`.padStart(3, ' ');
      const label = item.label.padEnd(28, ' ');
      return `${pc.bold(label)} ${renderMiniBar(item.score)} ${pc.bold(scorePct)}/100 ${pc.dim(`(w:${weightPct})`)}  ${pc.dim(item.summary)}`;
    });

    heuristicLines.push('');
    heuristicLines.push(
      `${pc.dim('Extra Signals:')} ${pc.white(`${highlights.tryCatchBloatPercent}%`)} try/catch-to-fn ratio ${pc.dim('•')} ${pc.white(`${code.obviousComments}`)} ${obviousLabel} ${pc.dim('•')} peak ${pc.white(`${highlights.peakBurstSpeed} LOC/min`)}`
    );

    note(heuristicLines.join('\n'), 'Forensic Breakdown');

    const topCrimeScenes = git.crimeSceneFiles.slice(0, 3);
    if (topCrimeScenes.length > 0) {
      const crimeLines = topCrimeScenes.map((entry, idx) => {
        const rank = pc.red(`#${idx + 1}`);
        const bursts = pc.yellow(`${entry.panicCount} panic ${entry.panicCount === 1 ? 'burst' : 'bursts'}`);
        const touches = pc.dim(`(${entry.totalTouches} total touches)`);
        return `${rank}  ${pc.bold(entry.file)}  —  ${bursts} ${touches}`;
      });
      note(crimeLines.join('\n'), 'Crime Scene Files (Highest <3m Panic Churn)');
    } else {
      log.info(pc.dim('Crime Scene Files: None detected (zero <3m same-file panic loops).'));
    }

    if (generatedCardPath) {
      const relCard = path.relative(cwd, generatedCardPath) || path.basename(generatedCardPath);
      outro(
        `${pc.green('✔')} Share card saved to ${pc.bold(pc.cyan(relCard))} ${pc.dim('(1200x675 PNG)')}`
      );
    } else {
      outro(`${pc.yellow('ℹ')} Terminal report only (--no-card enabled).`);
    }
  } catch (err) {
    spin.stop(pc.red('Audit aborted.'));
    if (err instanceof GitRepoError) {
      log.error(pc.red(err.message));
    } else {
      const message = err instanceof Error ? err.message : String(err);
      log.error(pc.red(`Unexpected error: ${message}`));
    }
    outro(pc.dim('Run inside a valid Git repository and try again.'));
    process.exit(1);
  }
}

void main();
