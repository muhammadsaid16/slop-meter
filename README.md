# `slop-meter`

> **How much of your codebase was forged by hand vs. vibe-coded at 3 AM?**  
> A 100% local, zero-config Git forensic CLI that computes your **Vibe Coding / AI Slop Score (0–100%)** and renders a high-contrast `1200×675` PNG share card.

[![100% Offline](https://img.shields.io/badge/telemetry-0%25%20offline-00F5D4?style=for-the-badge)](https://github.com/muhammadsaid16/slop-meter)
[![Zero Config](https://img.shields.io/badge/setup-zero--config%20npx-3B82F6?style=for-the-badge)](https://github.com/muhammadsaid16/slop-meter)
[![License: MIT](https://img.shields.io/badge/license-MIT-EAB308?style=for-the-badge)](./LICENSE)

<p align="center">
  <img src="./assets/slop-card.png" alt="slop-meter generated share card" width="100%" />
</p>

---

## Quickstart

Run inside any local Git repository — no API keys, no network calls, no setup:

```bash
npx slop-meter
```

That's it. `slop-meter` inspects your local Git history and tracked source files, prints a terminal forensic report (complete with your **Crime Scene Files**), and outputs `./slop-card.png` ready to drop on X/Twitter or in your README.

---

## CLI Options

```bash
npx slop-meter [path] [options]
```

| Argument / Flag | Default | Description |
| :--- | :--- | :--- |
| `[path]` | `.` | Path to the local Git repository to analyze |
| `-n, --commits <number>` | `150` | Number of recent commits to analyze (alias: `--limit`) |
| `-o, --out <path>` | `slop-card.png` | Output file path for the generated PNG share card |
| `--no-card` | `false` | Print the terminal report only without generating a PNG |
| `--json` | `false` | Output raw JSON metrics for CI pipelines and scripting |
| `--max-score <number>` | — | Exit with code `1` if `slopScore` exceeds this threshold (`0–100`) |
| `-V, --version` | — | Show CLI version |
| `-h, --help` | — | Show help |

### Examples

```bash
# Analyze another local repo without changing directories
npx slop-meter ../my-other-project

# Scan the last 300 commits and save the share card to a custom path
npx slop-meter -n 300 -o ./assets/my-slop-card.png

# Terminal report only (skip PNG generation)
npx slop-meter --no-card

# Output machine-readable JSON & fail CI if slop score > 70%
npx slop-meter --json --no-card --max-score 70
```

---

## The 5 Forensic Heuristics

`slop-meter` combines Git commit dynamics with lightweight static code analysis into a weighted `0–100` score:

| Heuristic | Weight | What It Detects |
| :--- | :---: | :--- |
| **1. Panic Commit Loop Index** | **25%** | Commits touching the exact same file within `< 3 minutes` of the previous touch — classic copy-paste debugging loops. |
| **2. Mega-Diff / Copy-Paste Surge** | **25%** | Non-merge commits dumping `> 400` added lines at once (excluding lockfiles & minified assets) plus peak `LOC/min` burst velocity. |
| **3. Comment & Defensive Bloat** | **20%** | Comment-to-code ratio, "Captain Obvious" narration comments (`// Increment counter`, `# Get the user`), and defensive `try/catch` bloat. |
| **4. LLM Commit Message Fingerprint** | **15%** | Classic AI commit phrasing (`feat: implement comprehensive...`, `refactor: enhance...`), verbose multi-clause commits (`> 75` chars), and repetitive emojis. |
| **5. Generic Variable Naming Density** | **15%** | Density of stereotypical LLM identifiers (`data`, `result`, `item`, `response`, `payload`, `handleAction`, `processData`, `updatedData`, `temp`, `res`). |

---

## Archetype Classification

| Score Range | Archetype | Accent | Verdict |
| :---: | :--- | :---: | :--- |
| `0% – 20%` | **ARTISANAL HAND-CODER** | `#00F5D4` | *"Forged by human hands under candlelight."* |
| `21% – 45%` | **CYBORG COPILOT** | `#3B82F6` | *"Balanced synergy between human intent and silicon."* |
| `46% – 70%` | **TAB-KEY WARRIOR** | `#EAB308` | *"Your Tab key has seen things no key should see."* |
| `71% – 89%` | **VIBE ARCHITECT** | `#F97316` | *"You don't read the diff; you feel the vibes."* |
| `90% – 100%` | **PROMPT-AND-PRAY DEITY** | `#FF2A5F` | *"Zero idea how it works, 100% shipped to prod."* |

---

## Privacy & Architecture Guarantee

- **100% Offline & Local:** Zero network requests, zero external APIs, zero API keys, zero telemetry.
- **Native Speed:** Powered directly by `git log --numstat`, `git ls-files`, and `node:fs` (capped at 300 tracked source files for sub-second scans).
- **Zero-Dependency Image Rendering:** Uses `@napi-rs/canvas` (pure Rust-backed Canvas) so PNG generation works cleanly across macOS, Linux, and Windows without system Cairo dependencies.

---

## Local Development

```bash
git clone https://github.com/muhammadsaid16/slop-meter.git
cd slop-meter
npm install
npm run build
npm test
node dist/index.js
```

## License

[MIT](./LICENSE)
