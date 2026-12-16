# Open Grantmaking: instructions for coding agents

Claude Code, Codex, Cursor and other AI coding tools read this file. Follow it whenever you work in this repository.

## What this is

An open source grantmaking system: one shared core data model with sample data, a PostgreSQL database that enforces the model's rules, connection utilities, and a web app with staff, approver, reviewer, advisor and grantee surfaces. Each funder brings its own specifics (words, process, strategy) and its own tools (Google or Microsoft, accounting, e-signature) as configuration. The core never forks.

## Map

| Path | What it is |
| --- | --- |
| `data-model/ideal-model.json` | The model: objects, junctions, value streams, user types and their core stories, principles, configuration, code sets. Source of truth for the schema and the blueprint. |
| `database/` | `build-schema.py` writes `schema.sql` from the model; `rules.sql` and `views.sql`; `build.sh` builds the two sample funders; `build-funder.sh <key>` builds a real one from `funders/<key>.py`; `publish-funder.sh` copies it to a hosted server. |
| `database/sample/` | The two sample funders and the helpers (`domain.py`, `lib.py`) every funder file uses. |
| `database/funders/` | `template.py` to copy. Every other file here is a real funder's and is ignored by git. |
| `utilities/` | Connections and utilities, run with `node src/cli.ts <command>` (Node 24). `DATABASE_URL` picks the funder. |
| `app/` | Next.js app on port 3110. `GRANTMAKING_FUNDERS` lists the funders it serves. Locally you pick who to act as; with `AUTH_MODE=oidc` people sign in with Google, Microsoft or Okta (`app/lib/auth.ts`). |
| `Dockerfile` | One container for a hosted instance, used by recipe 3 on Google Cloud Run or Azure App Service. |
| `blueprint/` | Builds `grantmaking-blueprint.html` from the model. |
| `docs/` | `build-docs.py` writes the one-pager. The setup walkthrough and the IRS foundation lookup live on copaceticsolutions.org; `docs/start.html` forwards to it. |
| `recipes/` | The prompts a funder pastes to set up their instance, bring in their data and put it online. |
| `reference/source/` | Public code sets: Candid PCS, NTEE, IRS, ISO, org-id, 360Giving. |
| `imports/` | Where a funder drops exports from their current system. Ignored by git. |

## Rules

1. A funder's individuality is configuration: words, lists, custom fields, forms, stages and transitions, review processes, message templates, access roles, finance mappings, connections. Never change the schema for one funder.
2. Change the model only in `data-model/ideal-model.json`, then run `database/build.sh` and `python3 blueprint/build-blueprint.py`. A model change must serve every funder.
3. One home per meaning. Never store a total, status or insight that can be derived by connecting objects.
4. Utilities propose, people accept. Outside data lands in Findings. Utilities never create organizations or move stages or money on their own.
5. Secrets live only in environment variables named `CONNECTION_<KEY>_<NAME>`, never in the database, a funder file or a commit.
6. Never handle or store bank account or routing numbers.
7. Imports date each record's history from the record's own dates, so closed dates and days in stage are true.
8. Never commit a real funder's data: `database/funders/*` (except `template.py`), `imports/`, `.env*`, generated SQL for a real funder.
9. Run each connection with `FIXTURES=<dir>` before it touches a live account, and ask the person before the first live run.
10. A hosted instance always runs with `AUTH_MODE=oidc`. The pick-who-you-are page is for your own computer only.

## Commands

```bash
database/build.sh                      # sample funders, then their tests: both end with ALL CHECKS PASSED
database/build-funder.sh <key>         # a real funder from database/funders/<key>.py; refuses to rebuild over real data without --force
database/publish-funder.sh <key> <admin-url> <app-password>   # copy it to a hosted PostgreSQL 16 server
cd utilities && npm install && node src/cli.ts help
utilities/test/run.sh --live           # every utility test, including live public data
cd app && npm install && npm run dev   # http://localhost:3110
cd app && npx tsc --noEmit
python3 blueprint/build-blueprint.py
```

Prerequisites: PostgreSQL 16 (`createdb`, `psql` on the path), Node 24 (see `.nvmrc`), Python 3.

## When you finish a task

Say what works, what you verified and how, and what you could not finish. Do not claim a connection works until it has run against the live account.
