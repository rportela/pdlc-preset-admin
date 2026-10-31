// Kit core: config, git, active story and an HTTP client that NEVER blocks the developer.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function projectRoot(start = process.env.CLAUDE_PROJECT_DIR || process.cwd()) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: start, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return resolve(start);
  }
}

const DEFAULTS = {
  product: '',
  storyPattern: '\\[([A-Z][A-Z0-9]*-\\d+)\\]',
  branchPattern: '(?:^|[/_-])([A-Z][A-Z0-9]*-\\d+)(?=$|[/_-])',
  tests: { command: '', commandPattern: '', report: { format: 'stdout', path: '' } },
  ci: { setup: '', deploy: '', environment: 'production' },
  timeoutMs: 2500,
};

export function loadConfig(root = projectRoot()) {
  let file = {};
  try {
    file = JSON.parse(readFileSync(join(root, 'pdlc.config.json'), 'utf8'));
  } catch {}
  const env = readEnvFile(join(root, '.pdlc', 'env'));
  const cfg = {
    ...DEFAULTS,
    ...file,
    tests: { ...DEFAULTS.tests, ...file.tests, report: { ...DEFAULTS.tests.report, ...file.tests?.report } },
    ci: { ...DEFAULTS.ci, ...file.ci },
  };
  cfg.root = root;
  cfg.url = (process.env.PDLC_URL || env.PDLC_URL || '').replace(/\/+$/, '');
  cfg.token = process.env.PDLC_TOKEN || env.PDLC_TOKEN || '';
  cfg.localRoot = process.env.PDLC_LOCAL_ROOT || env.PDLC_LOCAL_ROOT || '';
  cfg.account = process.env.PDLC_ACCOUNT || env.PDLC_ACCOUNT || '';
  cfg.storageDir = process.env.PDLC_STORAGE_DIR || env.PDLC_STORAGE_DIR || '';
  cfg.timeoutMs = Number(process.env.PDLC_TIMEOUT_MS || cfg.timeoutMs);
  return cfg;
}

function readEnvFile(path) {
  const out = {};
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
  return out;
}

// ---------- git ----------

export function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export const currentBranch = (cwd) => git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd) || null;
export const headSha = (cwd) => git(['rev-parse', 'HEAD'], cwd) || null;

/** Active story: the .story file (first key) or, failing that, the branch. */
export function activeStoryKey(cfg, branch = currentBranch(cfg.root)) {
  try {
    const m = readFileSync(join(cfg.root, '.story'), 'utf8').match(/[A-Z][A-Z0-9]*-\d+/);
    if (m) return m[0];
  } catch {}
  return branch?.match(new RegExp(cfg.branchPattern))?.[1] ?? null;
}

export const storyKeyInMessage = (cfg, message) => message?.match(new RegExp(cfg.storyPattern))?.[1] ?? null;

// ---------- log and outbox ----------

function stateDir(cfg) {
  const dir = join(cfg.root, '.pdlc');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function log(cfg, msg) {
  try {
    const file = join(stateDir(cfg), 'hooks.log');
    try {
      if (statSync(file).size > 1_000_000) renameSync(file, `${file}.1`);
    } catch {}
    appendFileSync(file, `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

const outboxPath = (cfg) => join(stateDir(cfg), 'outbox.jsonl');

function enqueue(cfg, item) {
  try {
    const file = outboxPath(cfg);
    const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
    lines.push(JSON.stringify(item));
    writeFileSync(file, `${lines.slice(-200).join('\n')}\n`);
  } catch {}
}

/** Resends what was left pending by network failures. Returns how many were sent. */
export async function flushOutbox(cfg) {
  const file = outboxPath(cfg);
  if (!existsSync(file)) return 0;
  const items = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  if (!items.length) return 0;
  writeFileSync(file, '');
  let sent = 0;
  for (const line of items) {
    try {
      const item = JSON.parse(line);
      if (await post(cfg, item.path, item.body, { actor: item.actor })) sent++;
    } catch {}
  }
  return sent;
}

// ---------- HTTP ----------

const oidcTokens = new Map();
const stderr = (message) => process.stderr.write(`pdlc: ${message}\n`);

async function requestOidc(cfg) {
  let status = 'network';
  try {
    const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    url.searchParams.set('audience', cfg.url);
    const response = await fetch(url, { headers: { authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
      signal: AbortSignal.timeout(cfg.timeoutMs) });
    status = response.status;
    if (!response.ok) throw new Error('OIDC request refused');
    const body = await response.json();
    if (typeof body.value !== 'string' || !body.value) throw new Error('Missing OIDC token');
    return body.value;
  } catch { stderr(`GitHub OIDC token request failed (${status})`); return null; }
}

/** A job identity wins over a local person's token, and an incomplete Actions setup never falls back. */
export async function resolveToken(cfg, path) {
  if (!cfg.url) { log(cfg, `skip ${path}: PDLC_URL/PDLC_TOKEN not set`); return null; }
  const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (requestUrl && requestToken) {
    const key = `${cfg.url}\n${requestUrl}`;
    if (!oidcTokens.has(key)) oidcTokens.set(key, requestOidc(cfg));
    const token = await oidcTokens.get(key);
    if (token) return token;
  } else if (!process.env.GITHUB_ACTIONS && !requestUrl && !requestToken && cfg.token) return cfg.token;
  stderr(`skip ${path}: no GitHub OIDC token (add "permissions: id-token: write" to the job) nor PDLC_TOKEN`);
  return null;
}

function refused(path, status, body) {
  if (status === 401 || status === 403) stderr(`${path} refused ${status}: ${body?.message ?? 'Request refused'}`);
}

/**
 * POST with a short timeout. Never throws: on failure it logs, stores in the outbox
 * (network failure or 5xx; unless queue: false) and returns null.
 */
export async function post(cfg, path, body, { actor = 'agent', queue = true, timeoutMs } = {}) {
  if (cfg.localRoot && cfg.account) {
    try { return await localRequest(cfg, 'POST', path, body, actor, timeoutMs); }
    catch (error) { log(cfg, `local service failure on ${path}: ${error.message}`); if (queue) enqueue(cfg, { path, body, actor }); return null; }
  }
  const token = await resolveToken(cfg, path);
  if (!token) return null;
  try {
    const res = await fetch(cfg.url + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-pdlc-actor': actor },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs ?? cfg.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) {
      let body;
      try { body = JSON.parse(text); } catch {}
      refused(path, res.status, body);
      log(cfg, `error ${res.status} on ${path}: ${text.slice(0, 300)}`);
      // 4xx is a payload problem: resending will not help
      if (res.status >= 500 && queue) enqueue(cfg, { path, body, actor });
      return null;
    }
    log(cfg, `ok ${path}`);
    return text ? JSON.parse(text) : {};
  } catch (err) {
    log(cfg, `network failure on ${path}: ${err?.name === 'TimeoutError' ? 'timeout' : err?.message}`);
    if (queue) enqueue(cfg, { path, body, actor });
    return null;
  }
}

export async function get(cfg, path) {
  if (cfg.localRoot && cfg.account) { try { return await localRequest(cfg, 'GET', path); } catch { return null; } }
  const token = await resolveToken(cfg, path);
  if (!token) return null;
  try {
    const res = await fetch(cfg.url + path, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(cfg.timeoutMs) });
    const body = await res.json();
    refused(path, res.status, body);
    return res.ok ? body : null;
  } catch {
    return null;
  }
}

/** A proof must be explicitly accepted: return HTTP status/body and never enqueue it. */
export async function postJson(cfg, path, body) {
  if (cfg.localRoot && cfg.account) {
    try { const result = await localRequest(cfg, 'POST', path, body, 'ci'); return { status: result.proof?.created ? 201 : 200, body: result }; }
    catch (error) { return { error: error.message }; }
  }
  const token = await resolveToken(cfg, path);
  if (!token) return { error: 'No PDLC authentication token or URL' };
  try {
    const response = await fetch(cfg.url + path, { method: 'POST', headers: { 'content-type': 'application/json',
      authorization: `Bearer ${token}`, 'x-pdlc-actor': 'ci' }, body: JSON.stringify(body), signal: AbortSignal.timeout(cfg.timeoutMs) });
    const text = await response.text();
    let result;
    try { result = JSON.parse(text); } catch { result = { error: 'error', message: text }; }
    refused(path, response.status, result);
    return { status: response.status, body: result };
  } catch (error) { return { error: error.message }; }
}

function localRequest(cfg, method, path, body, actor = 'agent', timeoutMs) {
  return new Promise((resolveRequest, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', join(cfg.localRoot, 'src/cli/bridge.ts'),
      '--account', cfg.account, '--product', cfg.product, '--method', method, '--path', path, '--actor', actor],
      { cwd: cfg.localRoot, windowsHide: true, env: { ...process.env, ...(cfg.storageDir ? { PDLC_STORAGE_DIR: cfg.storageDir } : {}) } });
    let out = '', error = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Local service timeout')); }, timeoutMs ?? Number(process.env.PDLC_LOCAL_TIMEOUT_MS || 5000));
    child.stdout.on('data', (chunk) => out += chunk);
    child.stderr.on('data', (chunk) => error += chunk);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => { clearTimeout(timer); if (code !== 0) reject(new Error(error.trim() || `Local service exited with ${code}`));
      else { try { resolveRequest(JSON.parse(out)); } catch (err) { reject(err); } } });
    child.stdin.end(body ? JSON.stringify(body) : '');
  });
}

// ---------- hooks ----------

/** Reads Claude Code's JSON from stdin (time-limited, so it never hangs). */
export function readHookInput(timeoutMs = 1000) {
  return new Promise((done) => {
    let data = '';
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      try {
        done(data ? JSON.parse(data) : {});
      } catch {
        done({});
      }
    };
    setTimeout(finish, timeoutMs).unref();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

/** Runs the hook body and ALWAYS exits with code 0. */
export async function runHook(fn) {
  setTimeout(() => process.exit(0), 8000).unref();
  let cfg;
  try {
    const input = await readHookInput();
    cfg = loadConfig(projectRoot(input.cwd || undefined));
    await fn(input, cfg);
  } catch (err) {
    if (cfg) log(cfg, `hook error: ${err?.stack ?? err}`);
  }
  process.exit(0);
}
