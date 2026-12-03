---
name: spec-evidence
description: Local review before a PR. Builds an HTML evidence report against the spec — for each requirement, the unit and integration tests that cover it and live smoke requests to the API with the raw response and log lines. Run by a person with /spec-evidence.
disable-model-invocation: true
argument-hint: "[path to smoke .http file]"
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/scripts/*) Bash(node .claude/skills/spec-evidence/scripts/*) Edit(.evidence/**)
---

# Spec evidence

The person reviewing a change before the PR wants to check the business logic, not read the diff line by line. For every requirement in the spec they need three things: which tests cover it, what the live API answered to a scenario from the ticket, and what the log showed at that moment. Your report is a map from each requirement to the system's raw output, not one more retelling of the work.

So the roles are split:

- Raw output (commands, test results, responses, log lines) is written by the skill's scripts. You do not rewrite or shorten it: the HTML takes it from the files.
- You link requirements to tests and compare each response with its expectation. That is an assessment, and the report labels it as yours.
- Smoke expectations are written by a person in the `.http` file. You do not add to them or derive them from the code: if an expectation is missing, saying so is the most useful thing for the review.

## Boundaries

- Do not change code, tests, seeds, the spec or the `.http` file. The report shows the state as it is. If something is red, that is a finding for the person, not a task for this run.
- Quote requirement text verbatim, in the language of the spec. Everything you write yourself (reasons, notes, the final answer) is in English.
- Put whatever could not be run into `notVerified`, with the reason.

## Steps

Run the script commands below exactly as written, without `| tail`, `2>&1` or `cd`: the scripts already keep their console output short, and permission is granted for them and for writing to `.evidence/`. Claude Code checks a compound command part by part, so it may stop on a permission prompt.

### 1. Find the inputs

- The spec of the change: `spec.md` in the repository root or under `docs/`, not in `node_modules` or `.evidence`. If there are several candidates, take the one for the ticket on the current branch and name your choice in the answer. If the spec points to the ticket text elsewhere (README, a task file), read that too.
- The smoke file: `$ARGUMENTS` if given, otherwise a `*.http` file next to the spec. If there is none, skip smoke and add to `notVerified`: "No smoke scenarios: expectations are written by a person from the ticket."

Read the spec in full: the report is built from it.

### 2. Run the tests

```bash
node ${CLAUDE_SKILL_DIR}/scripts/collect.mjs tests
```

The script runs unit and integration tests once and writes `.evidence/tests.json`. For every test it keeps the line the test runner printed for it: that line is the proof the test actually ran, and the report shows it under the test. It prints every test with its file and line. Do not fix red tests: they go into the report as they are.

A test can also end up not run: for example, integration tests skip when their database container cannot start because Docker is not available. The script marks such tests `not run` with the error the runner printed. Do not try to start Docker or work around it: link the tests as usual, and the report shows that they did not run and why.

### 3. Run smoke

```bash
node ${CLAUDE_SKILL_DIR}/scripts/collect.mjs smoke <path to .http file>
```

The script prepares the test database with the commands from `config.json` (the seed comes from the `# @seed` line), starts the API from the current code at the `@baseUrl` of the `.http` file, sends the requests one at a time and saves the curl command, the raw response and the log lines of each request. Before it touches the database, the script checks that `DATABASE_URL` points to a local host and prints the database and the API address it uses, so you do not need to inspect the environment yourself. If the port is taken by another process, the script stops: otherwise a different build would answer. The API stays running so the person can repeat a request.

If preparing the database or starting the API fails, do not work around the environment. The scenarios are still listed in `.evidence/smoke.json`: link their expectations with the verdict `not run`, record the reason in `notVerified` and go on to step 4.

### 4. Write the links and verdicts

Create `.evidence/mapping.json`:

```json
{
  "ticket": "LN-207",
  "title": "ticket title as written in the spec",
  "sources": { "spec": "docs/ln-207/spec.md", "smoke": "docs/ln-207/smoke.http" },
  "requirements": [
    {
      "id": "R1",
      "text": "requirement text, verbatim from the spec",
      "tests": [{ "file": "packages/search/src/dedup.test.ts", "title": "test name exactly as collect.mjs printed it" }],
      "smoke": [{ "scenario": "S1", "expectation": 2, "verdict": "matches", "reason": "The body has only 5604 and 5310; 5402 is absent." }]
    },
    {
      "id": "R5",
      "text": "…",
      "tests": [],
      "smoke": [],
      "note": "Migration 0042 ran on the test database during smoke setup, but no test checks the backfill."
    }
  ],
  "notVerified": ["Migration on a staging copy: the session has no access to staging."]
}
```

How to fill it:

- **Requirements.** If the spec labels its requirements (R1, R2, …), use those ids and texts. If it does not, number the ticket's conditions R1…Rn in the spec's order and say so in the answer. A spec decision that refines a requirement (an edge case, a tie-break) is not a row of its own: link its tests to the requirement it refines and name the decision in that requirement's `note`. A requirement with nothing linked stays in the list with empty `tests` and `smoke`: the report shows it as not covered, which is exactly what the reviewer needs to see. Add a `note` if you know why.
- **Tests.** Link every test that checks the requirement. `title` is the name exactly as `collect.mjs tests` printed it (the full name with its describe is fine): the renderer looks it up in `.evidence/tests.json`, so you do not need to read the JSON. One test may support several requirements. Do not link tests that check behaviour outside the spec.
- **Smoke.** `expectation` is the number of the expectation line in the scenario, from 1, as the script printed it. Expectation lines name their requirements (`# R1, R4: …`); link each line to every requirement it names. Every expectation must be linked to at least one requirement.
- **Verdict** is one of `matches`, `mismatch`, `no expectation`, `not run`. Compare with the raw response, not with what the code is supposed to do. `reason` is one short sentence with a concrete value from the response. If an expectation line itself says "no expectation", the verdict is `no expectation` too, and `reason` describes what actually happened.

### 5. Build the HTML

```bash
node ${CLAUDE_SKILL_DIR}/scripts/render.mjs
```

The script checks `mapping.json` against the raw output and writes `.evidence/<ticket>.html`. If it prints warnings about links (a test not in the run, an expectation not linked), fix `mapping.json` and run it again. A warning about a `no expectation` line means you judged something the person did not define.

### 6. Answer

Short, without retelling the report:

```
Report: .evidence/LN-214.html
Requirements: 3 of 3 verified
Tests: 14 passed, 0 failed, 0 not run
Smoke: 3 requests, 3 checks — 3 matches, 0 mismatch

Not run: none            (or which tests and checks did not run, and the reason)
Not covered: none
Mismatch: none
Not verified: …

The API is still running (pid …). Stop it: node <path to collect.mjs> stop
```

## Adapting to another project

Everything project-specific lives in `config.json`: the test command (it must write Vitest-style JSON), `integrationMarkers` (a test file that contains one of these strings counts as an integration test), the commands that prepare the smoke database and start the API, and the editor link pattern for test locations.
