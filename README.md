# Open Grantmaking

An open source, full grantmaking system. One shared core every funder runs on, and a custom suit for each one.

Grantmakers spend tens to hundreds of thousands of dollars a year on subscriptions to Salesforce, Fluxx and similar systems, then often as much again on consultants to fit them to their work. All of it serves one job: running the core grantmaking processes, with room to work your own way and one consistent base of data to learn from. Open Grantmaking does that job for the cost of hosting.

**[Start here](https://copaceticsolutions.org/projects/open-source-grantmaking/)** · [What this is](https://bennybmov.github.io/open-grantmaking/docs/) · [Blueprint](https://bennybmov.github.io/open-grantmaking/blueprint/grantmaking-blueprint.html)

## Built around five core processes

| Process | From | To | Centered on |
| --- | --- | --- | --- |
| Grantmaking | Idea | Reality | Engagements |
| Report submission | Due | Submitted and accepted | Reports |
| Payment release | Scheduled | Paid | Disbursements |
| Grantee application | Knows about a program | Submitted | Form Responses |
| Program strategizing | Idea | Defined program area | Strategic Areas |

## Three steps

1. **Your current stuff.** Enter your work email in the [setup walkthrough](https://copaceticsolutions.org/projects/open-source-grantmaking/). It finds your foundation in IRS records, asks about your tools, checks you have an AI coding tool and gives you your recipe prompts.
2. **Pull down and run.** Clone this repository, open it in Claude Code or Codex and paste recipe 1. You get your interface and database.
3. **Send in your data.** Put exports from your current system in `imports/` and paste recipe 2. You get a working setup.

```bash
git clone https://github.com/bennybmov/open-grantmaking.git
```

## What's in the box

| Path | What it is |
| --- | --- |
| [`data-model/ideal-model.json`](data-model/ideal-model.json) | The model: 21 objects, 12 junctions, the five value streams, principles, configuration and code sets |
| [`database/`](database/README.md) | PostgreSQL schema, rules and views generated from the model; two sample funders with tests; a template for your own |
| [`utilities/`](utilities/README.md) | Connections to sign-in, HR, accounting, payments, email, storage, e-signature, public 990 data and sanctions lists |
| [`app/`](app/README.md) | Staff workspace, board docket, reviewer and advisor views, applicant and grantee portal |
| [`recipes/`](recipes/README.md) | The prompts that set up an instance and bring in data |
| [`blueprint/`](blueprint/) | The overview, functional architecture, value streams and ERD as one page |
| [`AGENTS.md`](AGENTS.md) | Rules and commands for Claude Code and Codex |

## Try the samples

Needs PostgreSQL 16, Node 24 and Python 3.

```bash
database/build.sh
```

```bash
cd app && npm install && npm run dev
```

Open http://localhost:3110 and sign in as anyone at Example Foundation (open calls, board approval) or Riverbend Family Foundation (trust-based, invite only).

## Status

The model, database, app and utilities run locally with sample data and pass their tests. Public-data utilities have run live against ProPublica, the IRS and OFAC. Connections that need a funder's own account (Google, Microsoft, QuickBooks, DocuSign and the rest) are tested against recorded provider responses and have not yet run against a live account. Cloud hosting is not set up yet.

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY.md](THIRD-PARTY.md) for the code sets and libraries that keep their own terms.
