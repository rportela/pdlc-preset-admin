// Test report parsers. No dependencies: they run in the hooks and in CI.
// All return { suite, passed, failed, skipped, durationMs } or null.

const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const num = (v) => (v === undefined || v === '' ? 0 : Number(v) || 0);

const xmlText = (value) => value.replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, code) =>
  String.fromCodePoint(code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Individual JUnit cases for a preset proof; skipped cases do not prove a behavior. */
export function junitCases(xml) {
  if (!xml || !/<testsuites?[\s>]/.test(xml)) return null;
  const clean = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  return [...clean.matchAll(/<testcase\b((?:[^"'<>]|"[^"]*"|'[^']*')*?)(\/>|>([\s\S]*?)<\/testcase\s*>)/g)].map(([, attrs, , body = '']) => ({
    name: xmlText(attrs.match(/\sname\s*=\s*(["'])([\s\S]*?)\1/)?.[2] ?? ''),
    passed: !/<(?:failure|error|skipped)\b/.test(body),
  }));
}

/** JUnit XML (vitest, jest-junit, pytest --junitxml, go-junit-report, surefire). */
export function parseJUnit(xml, suite) {
  if (!xml || !/<testsuites?[\s>]/.test(xml)) return null;
  xml = xml.replace(/<!--[\s\S]*?-->/g, '');
  const cases = [...xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let seconds = 0;
  if (cases.length) {
    for (const [, attrs, , body = ''] of cases) {
      seconds += num(attr(attrs, 'time'));
      if (/<(failure|error)\b/.test(body)) failed++;
      else if (/<skipped\b/.test(body)) skipped++;
      else passed++;
    }
  } else {
    // report with totals only
    for (const [tag] of xml.matchAll(/<testsuite\b[^>]*>/g)) {
      const tests = num(attr(tag, 'tests'));
      const f = num(attr(tag, 'failures')) + num(attr(tag, 'errors'));
      const s = num(attr(tag, 'skipped')) + num(attr(tag, 'disabled'));
      failed += f;
      skipped += s;
      passed += Math.max(0, tests - f - s);
      seconds += num(attr(tag, 'time'));
    }
  }
  const root = xml.match(/<testsuites\b[^>]*>/)?.[0];
  if (root && attr(root, 'time')) seconds = num(attr(root, 'time'));
  const name = suite || (root && attr(root, 'name')) || attr(xml.match(/<testsuite\b[^>]*>/)?.[0] ?? '', 'name') || 'junit';
  return { suite: name, passed, failed, skipped, durationMs: Math.round(seconds * 1000) };
}

/** jest/vitest JSON (--json / --reporter=json) or pytest-json-report. */
export function parseJsonReport(text, suite) {
  let data;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (typeof data.numTotalTests === 'number') {
    const ends = (data.testResults ?? []).map((r) => r.endTime ?? r.perfStats?.end ?? 0);
    const end = ends.length ? Math.max(...ends) : 0;
    return {
      suite: suite || 'jest',
      passed: data.numPassedTests ?? 0,
      failed: (data.numFailedTests ?? 0) + (data.numRuntimeErrorTestSuites ?? 0),
      skipped: (data.numPendingTests ?? 0) + (data.numTodoTests ?? 0),
      durationMs: end && data.startTime ? Math.max(0, end - data.startTime) : 0,
    };
  }
  if (data.summary && typeof data.summary === 'object') {
    const s = data.summary;
    return {
      suite: suite || 'pytest',
      passed: s.passed ?? 0,
      failed: (s.failed ?? 0) + (s.error ?? 0),
      skipped: (s.skipped ?? 0) + (s.xfailed ?? 0),
      durationMs: Math.round((data.duration ?? 0) * 1000),
    };
  }
  return null;
}

const count = (text, re) => Number(text.match(re)?.[1] ?? 0);
const ms = (m) => (m ? Math.round(Number(m[1]) * (m[2] === 'ms' ? 1 : 1000)) : 0);

/** Last resort: summary printed to the terminal (vitest, jest, pytest). */
export function parseStdout(raw, suite) {
  if (!raw) return null;
  const text = String(raw).replace(ANSI, '');

  // vitest: "Tests  1 failed | 13 passed | 2 skipped (16)"   "Duration  1.20s"
  const vitest = [...text.matchAll(/^\s*Tests\s+(.+\(\d+\))\s*$/gm)].at(-1);
  if (vitest) {
    const line = vitest[1];
    return {
      suite: suite || 'vitest',
      passed: count(line, /(\d+) passed/),
      failed: count(line, /(\d+) failed/),
      skipped: count(line, /(\d+) skipped/) + count(line, /(\d+) todo/),
      durationMs: ms(text.match(/^\s*Duration\s+([\d.]+)\s*(ms|s)/m)),
    };
  }
  // jest: "Tests:       1 failed, 2 skipped, 12 passed, 15 total"   "Time:        3.2 s"
  const jest = [...text.matchAll(/^Tests:\s+(.+total)\s*$/gm)].at(-1);
  if (jest) {
    return {
      suite: suite || 'jest',
      passed: count(jest[1], /(\d+) passed/),
      failed: count(jest[1], /(\d+) failed/),
      skipped: count(jest[1], /(\d+) skipped/) + count(jest[1], /(\d+) todo/),
      durationMs: ms(text.match(/^Time:\s+([\d.]+)\s*(ms|s)/m)),
    };
  }
  // node --test (spec or tap): "ℹ pass 4" / "# pass 4", "ℹ duration_ms 52.1"
  const nodePass = [...text.matchAll(/^[#ℹ]\s+pass\s+(\d+)\s*$/gm)].at(-1);
  if (nodePass) {
    const last = (k) => Number([...text.matchAll(new RegExp(`^[#ℹ]\\s+${k}\\s+([\\d.]+)\\s*$`, 'gm'))].at(-1)?.[1] ?? 0);
    return {
      suite: suite || 'node-test',
      passed: Number(nodePass[1]),
      failed: last('fail') + last('cancelled'),
      skipped: last('skipped') + last('todo'),
      durationMs: Math.round(last('duration_ms')),
    };
  }
  // pytest: "==== 1 failed, 10 passed, 2 skipped in 1.23s ===="
  const pytest = [...text.matchAll(/^=+ (.*\b(?:passed|failed|errors?|skipped)\b.*) in ([\d.]+)s/gm)].at(-1);
  if (pytest) {
    const line = pytest[1];
    return {
      suite: suite || 'pytest',
      passed: count(line, /(\d+) passed/),
      failed: count(line, /(\d+) failed/) + count(line, /(\d+) errors?/),
      skipped: count(line, /(\d+) skipped/) + count(line, /(\d+) xfailed/),
      durationMs: Math.round(Number(pytest[2]) * 1000),
    };
  }
  return null;
}

/** format: "junit" | "json" | "stdout" */
export function parseReport(format, content, suite) {
  if (format === 'junit') return parseJUnit(content, suite);
  if (format === 'json') return parseJsonReport(content, suite);
  return parseStdout(content, suite);
}
