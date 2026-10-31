#!/usr/bin/env node
// Kit CLI, used by the git hook, the CI workflow and the skills.
// Network failures never change the exit code; ci-tests/ci-deploy exit with the code of the command they ran.
//
//   report.mjs story                                  active story key
//   report.mjs commit [--sha HEAD] [--branch B]       sends one commit
//   report.mjs commits --range A..B                   sends several commits (CI)
//   report.mjs tests --file F --format junit|json|stdout [--source ci] [--suite S]
//   report.mjs ci-setup [--command "..."]             runs ci.setup (dependency install)
//   report.mjs ci-tests [--command "..."]             runs the tests, reports (source=ci) and exits with the tests' code
//   report.mjs deploy --status S [--env E] [--id ID] [--version V]
//   report.mjs ci-deploy [--command "..."] [--env E] [--version V]
//   report.mjs changelog [--from TAG] [--to REF] [--json]
//   report.mjs next-version [--from TAG]
//   report.mjs release --version V [--from TAG] [--sha REF] [--changelog-file F]
//   report.mjs flush                                  resends the outbox
//   report.mjs standards --preset F                    runs all preset standards and reports each one
//   report.mjs proof --preset F --junit J --standards S --app-url U --run-url R [--screenshot P]
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { activeStoryKey, currentBranch, flushOutbox, get, git, headSha, loadConfig, post, storyKeyInMessage } from '../lib/core.mjs';
import { parseReport } from '../lib/parsers.mjs';
import { collectTestResult } from '../lib/tests.mjs';
import { runProof, runStandards } from '../lib/proof.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const { values: opt } = parseArgs({
  args: rest,
  allowPositionals: true,
  strict: false,
  options: {
    sha: { type: 'string' },
    branch: { type: 'string' },
    range: { type: 'string' },
    file: { type: 'string' },
    format: { type: 'string' },
    source: { type: 'string' },
    suite: { type: 'string' },
    command: { type: 'string' },
    status: { type: 'string' },
    env: { type: 'string' },
    id: { type: 'string' },
    version: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    json: { type: 'boolean' },
    'changelog-file': { type: 'string' },
    preset: { type: 'string' },
    junit: { type: 'string' },
    standards: { type: 'string' },
    'app-url': { type: 'string' },
    'run-url': { type: 'string' },
    screenshot: { type: 'string' },
  },
});

const cfg = loadConfig();
const inCI = !!process.env.GITHUB_ACTIONS;
const actor = inCI ? 'ci' : 'agent';
const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;
const branchName = () => process.env.GITHUB_HEAD_REF || (process.env.GITHUB_REF_TYPE === 'branch' ? process.env.GITHUB_REF_NAME : null) || currentBranch(cfg.root);
const out = (v) => process.stdout.write(`${typeof v === 'string' ? v : JSON.stringify(v, null, 2)}\n`);
const warn = (m) => process.stderr.write(`[pdlc] ${m}\n`);

// ---------- git ----------

const SEP = '\x1f';
const REC = '\x1e';
function readCommits(rangeOrSha, single = false) {
  const args = ['log', `--format=%H${SEP}%an <%ae>${SEP}%cI${SEP}%B${REC}`];
  if (single) args.push('-1');
  args.push(rangeOrSha);
  return git(args, cfg.root)
    .split(REC)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [sha, author, committedAt, message] = r.split(SEP);
      return { sha, author, committedAt, message: message.trim(), branch: branchName(), storyKey: storyKeyInMessage(cfg, message) };
    });
}

const lastTag = (ref = 'HEAD') => git(['describe', '--tags', '--abbrev=0', `${ref}`], cfg.root) || null;
const previousTag = (ref) => git(['describe', '--tags', '--abbrev=0', `${ref}^`], cfg.root) || null;

/** Release commits: from the previous tag up to `to`. */
function releaseCommits(from, to = 'HEAD') {
  const base = from ?? (git(['tag', '--points-at', to], cfg.root) ? previousTag(to) : lastTag(to));
  return { base, commits: readCommits(base ? `${base}..${to}` : to) };
}

async function changelog(from, to) {
  const { base, commits } = releaseCommits(from, to);
  const groups = new Map();
  for (const c of commits) {
    const k = c.storyKey ?? '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const storyKeys = [...groups.keys()].filter(Boolean);
  const lines = [];
  for (const key of storyKeys) {
    const story = await get(cfg, `/stories/${key}`);
    lines.push(`### ${key}${story?.title ? ` — ${story.title}` : ''}`);
    for (const c of groups.get(key)) lines.push(`- ${c.message.split('\n')[0]} (${c.sha.slice(0, 7)})`);
    lines.push('');
  }
  if (groups.has('')) {
    lines.push('### Other changes');
    for (const c of groups.get('')) lines.push(`- ${c.message.split('\n')[0]} (${c.sha.slice(0, 7)})`);
    lines.push('');
  }
  return { base, storyKeys, commits, markdown: lines.join('\n').trim() || '_No changes._' };
}

function nextVersion(from) {
  const { base, commits } = releaseCommits(from);
  const current = (base ?? '0.0.0').replace(/^v/, '').split('-')[0].split('.').map(Number);
  const msgs = commits.map((c) => c.message);
  let [maj, min, pat] = current;
  if (msgs.some((m) => /^[a-z]+(\(.+\))?!:/m.test(m) || /BREAKING CHANGE/.test(m))) [maj, min, pat] = [maj + 1, 0, 0];
  else if (msgs.some((m) => /^feat(\(.+\))?:/m.test(m))) [min, pat] = [min + 1, 0];
  else [pat] = [pat + 1];
  return `${maj}.${min}.${pat}`;
}

// ---------- running commands ----------

function run(command) {
  return new Promise((done) => {
    let output = '';
    const child = spawn(command, { cwd: cfg.root, shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
    const tee = (stream, sink) => stream.on('data', (d) => { sink.write(d); output = (output + d).slice(-200_000); });
    tee(child.stdout, process.stdout);
    tee(child.stderr, process.stderr);
    child.on('close', (code) => done({ code: code ?? 1, output }));
    child.on('error', (e) => done({ code: 1, output: String(e) }));
  });
}

// ---------- commands ----------

const deploymentId = (env) => opt.id ?? `${process.env.GITHUB_RUN_ID ?? `local-${Date.now()}`}-${env}`;

async function sendDeploy(status, env = opt.env ?? cfg.ci.environment) {
  const version = opt.version?.replace(/^v/, '');
  return post(cfg, '/ingest/deployments', { externalId: deploymentId(env), environment: env, status, commitSha: opt.sha ?? headSha(cfg.root), ciRunUrl: runUrl, releaseVersion: version || undefined }, { actor });
}

const commands = {
  standards: () => runStandards(cfg, opt),
  proof: () => runProof(cfg, opt),
  story: async () => out(activeStoryKey(cfg) ?? ''),

  commit: async () => {
    const commits = readCommits(opt.sha ?? 'HEAD', true);
    if (!commits.length) return;
    // post-commit runs in the background: the branch comes from commit time
    const branch = opt.branch || currentBranch(cfg.root);
    commits[0].branch = branch;
    commits[0].storyKey ??= activeStoryKey(cfg, branch);
    await post(cfg, '/ingest/commits', { commits }, { actor });
  },

  commits: async () => {
    if (!opt.range) return warn('--range is required');
    const commits = readCommits(opt.range).slice(0, 500);
    if (commits.length) await post(cfg, '/ingest/commits', { commits }, { actor });
    out(`${commits.length} commit(s) sent`);
  },

  tests: async () => {
    const format = opt.format ?? cfg.tests.report.format;
    const content = opt.file ? readFileSync(opt.file, 'utf8') : readFileSync(0, 'utf8');
    const parsed = parseReport(format, content, opt.suite);
    if (!parsed) return warn('unrecognized report');
    const r = await post(cfg, '/ingest/test-reports', { ...parsed, source: opt.source ?? (inCI ? 'ci' : 'local'), commitSha: opt.sha ?? headSha(cfg.root), branch: branchName(), ciRunUrl: runUrl, storyKey: activeStoryKey(cfg) }, { actor });
    out({ ...parsed, sent: !!r });
  },

  'ci-setup': async () => {
    const command = opt.command || process.env.PDLC_SETUP_COMMAND || cfg.ci.setup;
    if (!command) return 0;
    warn(`setup: ${command}`);
    return (await run(command)).code;
  },

  'ci-tests': async () => {
    const command = opt.command || process.env.PDLC_TEST_COMMAND || cfg.tests.command;
    if (!command) {
      warn('no test command (tests.command in pdlc.config.json)');
      return 0;
    }
    const start = Date.now();
    const { code, output } = await run(command);
    const result = collectTestResult(cfg, { output, sinceMs: start - 1000, suite: opt.suite });
    if (result) {
      const { from, ...report } = result;
      await post(cfg, '/ingest/test-reports', { ...report, durationMs: report.durationMs || Date.now() - start, source: inCI ? 'ci' : 'local', commitSha: headSha(cfg.root), branch: branchName(), ciRunUrl: runUrl }, { actor });
      warn(`tests (${from}): ${report.passed} ok, ${report.failed} failed, ${report.skipped} skipped`);
    } else warn('could not read the test results');
    return code;
  },

  deploy: async () => {
    if (!opt.status) return warn('--status is required');
    await sendDeploy(opt.status);
  },

  'ci-deploy': async () => {
    const command = opt.command || process.env.PDLC_DEPLOY_COMMAND || cfg.ci.deploy;
    await sendDeploy('in_progress');
    const { code } = command ? await run(command) : (warn('no deploy command: simulated deployment'), { code: 0 });
    await sendDeploy(code === 0 ? 'success' : 'failure');
    return code;
  },

  changelog: async () => {
    const c = await changelog(opt.from, opt.to);
    out(opt.json ? { base: c.base, storyKeys: c.storyKeys, markdown: c.markdown } : c.markdown);
  },

  'next-version': async () => out(nextVersion(opt.from)),

  release: async () => {
    const version = (opt.version ?? process.env.GITHUB_REF_NAME ?? '').replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+/.test(version)) return warn('--version semver is required');
    const to = opt.sha ?? 'HEAD';
    const c = await changelog(opt.from, to);
    const markdown = opt['changelog-file'] && statSync(opt['changelog-file'], { throwIfNoEntry: false }) ? readFileSync(opt['changelog-file'], 'utf8') : c.markdown;
    const r = await post(cfg, '/ingest/releases', { version, changelog: markdown, commitSha: git(['rev-parse', to], cfg.root), storyKeys: c.storyKeys }, { actor });
    out({ version, storyKeys: c.storyKeys, sent: !!r });
  },

  flush: async () => out(`${await flushOutbox(cfg)} pending item(s) resent`),
};

const fn = commands[cmd];
if (!fn) {
  warn(`unknown command: ${cmd ?? '(empty)'} — see the header of .pdlc/bin/report.mjs`);
  process.exit(0);
}
try {
  const code = await fn();
  process.exit(typeof code === 'number' ? code : 0);
} catch (err) {
  warn(`error: ${err?.message ?? err}`);
  process.exit(cmd === 'proof' || cmd === 'standards' || cmd?.startsWith('ci-') ? 1 : 0);
}
