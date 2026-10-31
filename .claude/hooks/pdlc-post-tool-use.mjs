#!/usr/bin/env node
// PostToolUse/PostToolUseFailure on Bash: if the command ran tests, sends the TestReport.
import { activeStoryKey, currentBranch, headSha, log, post, runHook } from '../../.pdlc/lib/core.mjs';
import { collectTestResult, isTestCommand, toolOutputText } from '../../.pdlc/lib/tests.mjs';

runHook(async (input, cfg) => {
  const command = input.tool_input?.command;
  if (input.tool_name && input.tool_name !== 'Bash') return;
  if (!isTestCommand(cfg, command)) return;

  // reports written in the last 30 min count as this run's
  const result = collectTestResult(cfg, { output: toolOutputText(input), sinceMs: Date.now() - 30 * 60_000 });
  if (!result) {
    log(cfg, `test command without a recognizable result: ${command.slice(0, 120)}`);
    return;
  }
  const branch = currentBranch(cfg.root);
  const { from, ...report } = result;
  await post(cfg, '/ingest/test-reports', {
    ...report,
    source: 'local',
    agentRunExternalId: input.session_id,
    storyKey: activeStoryKey(cfg, branch),
    branch,
    commitSha: headSha(cfg.root),
  });
  log(cfg, `tests (${from}): ${report.passed} ok, ${report.failed} failed, ${report.skipped} skipped`);
});
