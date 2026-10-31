import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { parseReport, parseStdout } from './parsers.mjs';

export const DEFAULT_TEST_PATTERN =
  '(^|[\\s;&|/])(vitest|jest|pytest|mocha|node --test|go test|cargo test|(npm|pnpm|yarn|bun)( run)? test|uv run pytest|make test)\\b';

export function isTestCommand(cfg, command) {
  if (!command) return false;
  try {
    return new RegExp(cfg.tests.commandPattern || DEFAULT_TEST_PATTERN).test(command);
  } catch {
    return false;
  }
}

/**
 * Result of a test run: uses the configured report if it was
 * (re)written since `sinceMs`; otherwise the stdout summary.
 */
export function collectTestResult(cfg, { output = '', sinceMs = 0, suite } = {}) {
  const { format, path } = cfg.tests.report;
  if (path && format !== 'stdout') {
    const file = isAbsolute(path) ? path : join(cfg.root, path);
    try {
      if (statSync(file).mtimeMs >= sinceMs) {
        const parsed = parseReport(format, readFileSync(file, 'utf8'), suite);
        if (parsed) return { ...parsed, from: 'report' };
      }
    } catch {}
  }
  const parsed = parseStdout(output, suite);
  return parsed ? { ...parsed, from: 'stdout' } : null;
}

/** Text of the Bash tool_response, whatever the format of the Claude Code version. */
export function toolOutputText(input) {
  const r = input.tool_response;
  const parts = [];
  const walk = (v) => {
    if (v == null) return;
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object') ['stdout', 'stderr', 'text', 'output', 'content'].forEach((k) => walk(v[k]));
  };
  walk(r);
  walk(input.error);
  return parts.join('\n');
}
