#!/usr/bin/env node
// Stop: fires at the end of EVERY turn. Updates the AgentRun summary (closing happens on SessionEnd).
import { readFileSync } from 'node:fs';
import { post, runHook } from '../../.pdlc/lib/core.mjs';

runHook(async (input, cfg) => {
  if (!input.session_id) return;
  const summary = (input.last_assistant_message || lastAssistantText(input.transcript_path) || '').trim();
  if (!summary) return;
  await post(cfg, '/ingest/agent-runs', { action: 'update', externalId: input.session_id, summary: summary.slice(0, 4000) });
});

/** Fallback for versions without last_assistant_message: last assistant message in the JSONL transcript. */
function lastAssistantText(path) {
  if (!path) return null;
  try {
    const lines = readFileSync(path, 'utf8').trim().split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      const entry = JSON.parse(lines[i]);
      const msg = entry.message ?? entry;
      if ((entry.type ?? msg.role) !== 'assistant') continue;
      const content = msg.content;
      const text = typeof content === 'string' ? content : (content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
      if (text) return text;
    }
  } catch {}
  return null;
}
