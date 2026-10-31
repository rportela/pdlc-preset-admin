---
name: report-progress
description: Explains when and how to report progress to the PDLC platform (session, tests, commits, findings, story status). Use when unsure whether something was already reported, when a hook failed, or before wrapping up work to check the trace.
---

# Report progress to the platform

## What is automatic (do not duplicate)

| Event | Who reports | How to check |
| --- | --- | --- |
| Agent session (AgentRun) | SessionStart / Stop / SessionEnd hooks | `get_trace` → `agentRuns` |
| Local test results | PostToolUse hook on the test command | `get_trace` → `testReports` |
| Commit with `[KEY]` | `post-commit` git hook | `get_trace` → `commits` |
| Local CI tests, deployment and release | `report.mjs ci-tests`, `ci-deploy`, `release` | `get_trace` → `deployments`, `releases` |

## What is yours (call the tool)

| Moment | Tool |
| --- | --- |
| Started working on a story | `start_story` (with `sessionId`) |
| Criteria met and tests green | `complete_story` (with `summary`) |
| Found out-of-scope work | `create_story` (with `relatedStoryKey`) |
| Tests run in a way the hook does not recognize | `report_test_results` |
| Commit made without the git hook installed | `report_commit` |

## When something does not show up

1. Check `.pdlc/hooks.log`: network and configuration failures are logged there.
2. Items pending due to network failures stay in `.pdlc/outbox.jsonl` and are resent on the next
   session; to force it: `node .pdlc/bin/report.mjs flush`.
3. `PDLC_LOCAL_ROOT` and `PDLC_ACCOUNT` must be in the environment (or in `.pdlc/env`).
4. A commit without `[KEY]` is only linked if the branch contains the key.

Hooks never block the work: if the platform is down, keep going and tell the user at the end.

Call services from the platform directory: `pnpm service --account <PDLC_ACCOUNT> --product <slug> <name> --input <json-file>`.
