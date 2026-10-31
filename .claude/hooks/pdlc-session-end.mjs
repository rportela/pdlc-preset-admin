#!/usr/bin/env node
// SessionEnd: closes the AgentRun.
import { post, runHook } from '../../.pdlc/lib/core.mjs';

runHook(async (input, cfg) => {
  if (!input.session_id) return;
  await post(cfg, '/ingest/agent-runs', { action: 'finish', externalId: input.session_id }, { timeoutMs: 1500 });
});
