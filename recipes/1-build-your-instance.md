# 1. Build your instance

Open this folder in your AI coding tool (Claude Code, Codex, Cursor or similar) and paste the prompt.

If you were sent here without these values filled in, ask the person for each `{{value}}` you need, one simple question at a time, before you use it.

<!-- prompt -->
Set up Open Grantmaking for {{funder_name}} on this computer. Read AGENTS.md first and follow its rules.

1. Check for PostgreSQL 16, Node 24 and Python 3. Install anything missing and tell me what you installed.
2. Run database/build.sh and confirm both sample funders end with ALL CHECKS PASSED. Start the app (cd app, npm install, npm run dev) and give me the link so I can see a working instance first.
3. Make it ours. Copy database/funders/template.py to database/funders/{{key}}.py and fill it in:
   - Name: {{funder_name}}. Website and staff email domains: {{domains}}. Fiscal year starts in {{fy_month}}. Grant code prefix: {{prefix}}.
   - How we fund: {{how_we_fund}}. Use it to choose stage labels, forms and review steps in step 4; it is not a field.
   - Our words, as the names we use for organizations, grants, programs and reports (for example Partner, Award): {{words}}.
   - Strategic areas: {{areas}}.
   - People and their roles: {{people}}. They come in as invited and are linked to their account at their first sign-in.
   Run database/build-funder.sh {{key}}, then set GRANTMAKING_FUNDERS in app/.env.local so the app serves {{funder_name}}.
4. Set up our process as configuration, never by changing the schema: {{process}}. The template starts with a standard process (an approval before Approved, a signed agreement and a payment schedule before Active); change its TRANSITIONS, REVIEW_PROCESSES and MESSAGES to fit, using the sample funders as examples. Once the database holds real data, make changes in the app under Admin instead of rebuilding.
5. Connect our tools: {{tools}}. For each one, add its connection and service account to database/funders/{{key}}.py, with any settings it needs (such as the mailboxes to capture or the Drive folder), and tell me exactly which secret to create and how. Run it with FIXTURES first to check it works; the fixtures hold sample-funder data, so expect them to match nothing of ours. Ask me before the first live run.
6. Pick me on the local sign-in page and walk one test grant from Idea to Active in the app's screens: add an organization, create the grant, record eligibility and diligence, approve it under Decisions, set its dates and signatory, build the schedule, draft the agreement, record it signed and move it to Active. Then clear the test with database/build-funder.sh {{key}} --force, since our real grants come in with recipe 2. Tell me what works, what you checked and anything you could not finish.
<!-- /prompt -->
