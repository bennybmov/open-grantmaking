# 2. Bring your data

Export your records from your current system into the `imports/` folder, then paste the prompt in the same session.

If you were sent here without these values filled in, ask the person for each `{{value}}` you need, one simple question at a time, before you use it.

<!-- prompt -->
Bring {{funder_name}}'s records in from {{current_system}}. Read AGENTS.md first and follow its rules.

1. List the files in imports/. If anything we need is missing, tell me exactly what to export from {{current_system}}: {{export_hint}}
2. Write utilities/mappings/{{key}}.json. Start from utilities/mappings/generic-csv.json for one flat export, salesforce-csv.json for a folder of related files (one per object, linked by ids), or airtable-example.json for an Airtable base. Map organizations, contacts, grants, payments and reports. Map our statuses to stages and our programs to our strategic areas.
3. Do a dry run against grantmaking_{{key}} (cd utilities; DATABASE_URL=postgres:///grantmaking_{{key}} node src/cli.ts import run --mapping mappings/{{key}}.json --file <the export file, or the imports folder for related files>). Show me the counts and every row that would wait in Findings.
4. When I say go, run it again with --apply. Date each record's history from its own dates.
5. Run duplicates scan, profiles pull --all and checks run, then show me the Findings to review in the app. checks run downloads the IRS list of charities (about 30 MB) the first time, so give it time on a slow connection.
6. Check the totals against {{current_system}}: number of grants and amounts committed and paid, by calendar year and by our fiscal year. Show me any difference and why.
<!-- /prompt -->
