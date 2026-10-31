---
name: sdd-implement
description: Implements a Story from the PDLC platform following its SDD spec. Use when the user asks to implement a story (e.g. "implement ARX-12"), pastes an SDD prompt that cites a story key, or when there is an active story on the branch and the task is to implement it.
---

# Implement a Story (SDD)

The PDLC platform links every piece of work to OKR → KR → Product → Journey → Feature → Story.
The local PDLC services are the source of the spec; the kit hooks report session, tests and commits on their own.
Call a service from the platform directory with `pnpm service --account <PDLC_ACCOUNT> --product <slug> <name> --input <json-file>`.
Use `PDLC_LOCAL_ROOT` to locate the platform and the product slug from `pdlc.config.json`. No MCP is required.

## 1. Load the story

1. Find the key: the one the user cited, the "Active story" in the session context
   (line `pdlc: session_id=...`), the `.story` file or the branch (`feature/ARX-12-...`).
   No key: call `list_ready_stories` and ask the user which one to pick.
2. Call `get_story` with the key. Read the **spec**, the **acceptance criteria** and the **context**
   (journey, feature, KRs): they say what matters and what is out of scope.
3. If the branch does not contain the key, create `feature/<KEY>-<short-slug>` or write the key to `.story`.
4. Call `start_story` with `key`, `sessionId` (from the session context) and `branch`.

## 2. Implement

- Follow the spec. If it conflicts with the code, prefer the code and record the decision in the final summary.
- Write one test per Gherkin scenario of the acceptance criteria, named `<KEY> <scenario name>`; a
  `Scenario Outline` becomes a parameterized test (e.g. `it.each`) over its `Examples` rows, named
  `<KEY> <scenario name> [<row values joined by ", ">]`. Criteria given as a plain list: one test per criterion.
- **Never edit the scenarios.** If one is wrong or missing, stop and tell the user the story must go back to review.
- Work found outside the scope (bug, debt, improvement): **do not implement it**. Record it with
  `create_story` (pass `relatedStoryKey`) and move on.

## 3. Test

- Run the project's test command (`tests.command` in `pdlc.config.json`).
  The PostToolUse hook sends the result; do not call `report_test_results` unless you ran the tests
  in a way the hook does not recognize.
- Fix until green. Do not disable tests to pass.

## 4. Commit

- Message format `type: description [KEY]`, e.g. `feat: group search by topic [ARX-12]`.
  The `[KEY]` links the commit to the story (the `post-commit` git hook sends it).
- Small, coherent commits; do not push unless the user asks.

## 5. Finish

With every criterion met and tests passing, call `complete_story` with `key`,
`sessionId` and a short `summary`: what changed, decisions and open items. The story moves to `in_review`.
Use `get_trace` to check what the platform recorded and tell the user what is missing
(e.g. release and deployment happen in CI).
