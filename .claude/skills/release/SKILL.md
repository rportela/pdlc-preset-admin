---
name: release
description: Prepares and publishes a release on the PDLC platform — changelog from the commits and stories since the last tag, semver version and git tag. Use when the user asks to "release", "publish a version", "generate the changelog" or "tag".
---

# Publish a release

Call services locally from `PDLC_LOCAL_ROOT`: `pnpm service --account <PDLC_ACCOUNT> --product <slug> <name> --input <json-file>`.
The installed kit uses local files; remote workflows require separate OAuth configuration.

1. **Clean state:** `git status` with no pending changes and tests passing on HEAD.
2. **Changelog:** `node .pdlc/bin/report.mjs changelog --json`
   returns `base` (previous tag), `storyKeys` and the `markdown` grouped by story.
   Review the text: rewrite it in user language, keeping the story keys.
3. **Version:** `node .pdlc/bin/report.mjs next-version` suggests the version from the conventional
   commits (`feat` → minor, `fix` → patch, `!`/`BREAKING CHANGE` → major).
   Confirm with the user before moving on.
4. **Publish:** call the `publish_release` tool with `version`, `changelog` (the reviewed markdown),
   `commitSha` (`git rev-parse HEAD`) and `storyKeys`. The included stories move to `done`.
5. **Tag:** if the project has a `CHANGELOG.md`, add the version section and commit
   `chore: release vX.Y.Z`. Then `git tag vX.Y.Z` (annotated if the project uses them).
   **Do not push** unless the user asks: pushing the tag triggers the workflow, which reports tests and
   deployment and resends the release (idempotent by version).
6. Check with `get_trace` on one of the stories that the release shows up.
