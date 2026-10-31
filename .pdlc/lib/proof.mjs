// Preset proof commands. Deliberately dependency-free so the kit can run in any product.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { headSha, post, postJson } from './core.mjs';
import { junitCases } from './parsers.mjs';

const read = (cfg, path) => readFileSync(resolve(cfg.root, path), 'utf8');
const json = (cfg, path) => JSON.parse(read(cfg, path));
const stderr = (message) => process.stderr.write(`${message}\n`);
const stdout = (message) => process.stdout.write(`${message}\n`);
const requireFlag = (opt, name) => { if (!opt[name]) throw new Error(`--${name} is required`); return opt[name]; };
const isStandard = (s) => s && typeof s.slug === 'string' && s.slug.length > 0 && typeof s.check === 'string' && s.check.trim().length > 0;

function readPreset(cfg, path) {
  if (!path) throw new Error('--preset is required');
  const preset = json(cfg, path);
  if (!Array.isArray(preset?.standards) || !preset.standards.every(isStandard)) throw new Error('standards must be an array of slug/check commands');
  return preset;
}

function runCheck(cfg, check) {
  return new Promise((done) => {
    const child = spawn('sh', ['-c', check], { cwd: cfg.root, stdio: 'inherit', windowsHide: true });
    child.on('error', () => done(1));
    child.on('close', (code) => done(code ?? 1));
  });
}

export async function runStandards(cfg, opt) {
  let preset;
  try { preset = readPreset(cfg, opt.preset); }
  catch (error) { stderr(`pdlc.preset.json: ${error.message}`); return 2; }
  const results = [];
  const commitSha = headSha(cfg.root);
  for (const standard of preset.standards) {
    const code = await runCheck(cfg, standard.check);
    const passed = code === 0;
    results.push({ slug: standard.slug, passed });
    stdout(passed ? `✓ ${standard.slug}` : `✗ ${standard.slug} (exit ${code})`);
    await post(cfg, '/ingest/test-reports', { suite: `standard:${standard.slug}`, source: 'ci', passed: passed ? 1 : 0,
      failed: passed ? 0 : 1, commitSha, storyKey: preset.storyKey }, { actor: 'ci' });
  }
  writeFileSync(resolve(cfg.root, 'standards-results.json'), JSON.stringify(results, null, 2) + '\n');
  const passed = results.filter((r) => r.passed).length;
  stdout(`standards: ${passed} passed, ${results.length - passed} failed`);
  return passed === results.length ? 0 : 1;
}

function proofBody(cfg, opt) {
  const preset = readPreset(cfg, requireFlag(opt, 'preset'));
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(preset.preset ?? '')) throw new Error('invalid preset slug');
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(preset.storyKey ?? '')) throw new Error('invalid storyKey');
  if (!Array.isArray(preset.templates) || !preset.templates.length || !preset.templates.every((t) =>
    t && typeof t.slug === 'string' && Number.isInteger(t.version) && t.version >= 1)) throw new Error('invalid templates');
  const cases = junitCases(read(cfg, requireFlag(opt, 'junit')));
  if (cases === null) throw new Error('not a JUnit report');
  const standards = json(cfg, requireFlag(opt, 'standards'));
  if (!Array.isArray(standards) || !standards.every((s) => s && typeof s.slug === 'string' && typeof s.passed === 'boolean'))
    throw new Error('invalid standards results');
  const appUrl = requireFlag(opt, 'app-url');
  if (new URL(appUrl).protocol !== 'https:') throw new Error('--app-url must use HTTPS');
  const ciRunUrl = requireFlag(opt, 'run-url');
  new URL(ciRunUrl);
  const commitSha = headSha(cfg.root);
  if (!commitSha || !/^[0-9a-f]{40}$/.test(commitSha)) throw new Error('cannot read git HEAD');
  const screenshot = opt.screenshot ? readFileSync(resolve(cfg.root, opt.screenshot)).toString('base64') : undefined;
  return { preset: preset.preset, storyKey: preset.storyKey, templates: preset.templates, cases, standards, appUrl, ciRunUrl, commitSha,
    ...(screenshot !== undefined ? { screenshot } : {}) };
}

export async function runProof(cfg, opt) {
  let body;
  try { body = proofBody(cfg, opt); }
  catch (error) { stderr(`proof: ${error.message}`); return 2; }
  const response = await postJson(cfg, '/ingest/template-proofs', body);
  if (response.error) { stderr(`proof not sent: ${response.error}`); return 1; }
  if (![200, 201].includes(response.status)) {
    stderr(`proof refused: ${response.status} ${response.body?.error}: ${response.body?.message}`); return 1;
  }
  stdout(`proof ${response.body.proof.id}: ${response.body.proof.passed ? 'passed' : 'failed'}`);
  for (const item of body.cases.filter((c) => !c.passed)) stdout(`failed case: ${item.name}`);
  for (const item of body.standards.filter((s) => !s.passed)) stdout(`failed standard: ${item.slug}`);
  for (const template of response.body.templates) stdout(`${template.slug}: ${template.status}`);
  return response.body.proof.passed ? 0 : 1;
}
