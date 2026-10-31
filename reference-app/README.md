# Reference app

The same small application, written once as behavior and contract and implemented by every preset of the
templates catalog (ADR-0022). A template becomes `proven` only when this runner passes against a preset that uses it.

- `openapi.json`: the API contract (one `item` resource). Presets generate their types and client from it.
- `stories/REF-1..REF-5`: the stories, with Gherkin acceptance criteria that describe what a person or an API
  client observes, never a library.
- `runner/`: Playwright specs that run those scenarios against the URL of any implementation, using only roles and
  accessible names on screen and the HTTP contract on the API.

## Prerequisites

Node ≥ 20 and pnpm, present in every preset through the `repository` template, even with a Python backend.

```sh
pnpm --dir <kit>/reference-app/runner install
pnpm --dir <kit>/reference-app/runner exec playwright install --with-deps chromium
```

`<kit>` is where the PDLC kit lives in the preset repository.

## Run

From the root of the preset repository, with the app running:

```sh
REFERENCE_APP_URL=<url> REFERENCE_APP_REPORT="$PWD/reference-app-junit.xml" \
  pnpm --dir <kit>/reference-app/runner exec playwright test
```

PowerShell: `$env:REFERENCE_APP_URL = '<url>'; $env:REFERENCE_APP_REPORT = "$PWD/reference-app-junit.xml"`, then the
same `pnpm` command. `pnpm --dir` changes the working directory, so pass an absolute report path. Without
`REFERENCE_APP_URL` the runner exits with code 1 and runs nothing.

Each test is named `<KEY> <scenario name>`, and each Examples row of a Scenario Outline
`<KEY> <scenario name> [<first column>]`, so test reports can be matched to scenarios (ADR-0019).

If the app is down, every case fails with a refused connection: that is not a contract failure.

## Report

```sh
node .pdlc/bin/report.mjs tests --format junit --file reference-app-junit.xml --suite reference-app
```

It uses the `report.mjs` configuration the kit already installed.
