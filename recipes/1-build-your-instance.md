# 1. Build your instance

Open this folder in Claude Code or Codex and paste the prompt.

If you were sent here without these values filled in, ask the person for each `{{value}}` you need, one simple question at a time, before you use it.

<!-- prompt -->
Set up Open Grantmaking for {{funder_name}} on this computer. Read AGENTS.md first and follow its rules.

1. Check for PostgreSQL 16, Node 24 and Python 3. Install anything missing and tell me what you installed.
2. Run database/build.sh and confirm both sample funders end with ALL CHECKS PASSED. Start the app (cd app, npm install, npm run dev) and give me the link so I can see a working instance first.
3. Make it ours. Copy database/funders/template.py to database/funders/{{key}}.py and fill it in:
   - Name: {{funder_name}}. Fiscal year starts in {{fy_month}}. Grant code prefix: {{prefix}}.
   - How we fund: {{how_we_fund}}.
   - Our words: {{words}}.
   - Strategic areas: {{areas}}.
   - People and their roles: {{people}}.
   Run database/build-funder.sh {{key}}, then set GRANTMAKING_FUNDERS in app/.env.local so the app serves {{funder_name}}.
4. Set up our process as configuration, never by changing the schema: {{process}}. Use the stage transitions, review processes, forms and message templates the sample funders show.
5. Connect our tools: {{tools}}. For each one, add its connection to database/funders/{{key}}.py, tell me exactly which secret to create and how, and run it with FIXTURES before it touches a live account. Ask me before the first live run.
6. Sign in as me and walk one grant from Idea to Active. Tell me what works, what you checked and anything you could not finish.
<!-- /prompt -->
