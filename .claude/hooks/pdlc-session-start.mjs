#!/usr/bin/env node
// SessionStart: finds the active story, opens the AgentRun and informs the agent.
import { activeStoryKey, currentBranch, flushOutbox, post, runHook } from '../../.pdlc/lib/core.mjs';

runHook(async (input, cfg) => {
  const branch = currentBranch(cfg.root);
  const storyKey = activeStoryKey(cfg, branch);
  const sessionId = input.session_id;

  if (sessionId) {
    await post(cfg, '/ingest/agent-runs', { action: 'start', externalId: sessionId, storyKey, branch, agent: 'claude-code' });
    await flushOutbox(cfg);
  }

  const lines = [
    `pdlc: session_id=${sessionId ?? 'unknown'} · product=${cfg.product || '?'} · branch=${branch ?? '?'}`,
    storyKey
      ? `Active story: ${storyKey}. Load the spec with the local get_story service before implementing and call start_story with this session_id.`
      : 'No active story (no key in the branch and no .story file). To implement, use list_ready_stories and create a feature/<KEY>-<slug> branch.',
    'Tests and commits are reported automatically by the hooks; include [KEY] in the commit message.',
  ];
  if (!(cfg.localRoot && cfg.account) && !(cfg.url && cfg.token)) lines.push('Warning: PDLC_LOCAL_ROOT/PDLC_ACCOUNT not set; nothing will be reported.');

  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } }));
});
