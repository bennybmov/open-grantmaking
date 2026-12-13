"""Hand-written content for the grantmaking blueprint page. The data model sections come from ideal-model.json."""

# The functional architecture drawn as a house: foundations at the bottom, work areas above, communications on top, analytics down the side.
# Each area is (name, one-line purpose, blocks). Each block is (label, component number, what it does for the people who use it).
HOUSE = {
    "left": [
        ("Applicant and Grantee Portal", "One place outside the funder where applicants and grantees do their part.", [
            ("Application Submission", 14, "Lets applicants complete inquiries, applications and budgets online, save drafts and see where they stand."),
            ("Report Submission", 14, "Shows grantees exactly what is due and when, and lets them submit reports and documents against it."),
            ("Collaboration", 14, "Lets a grantee add colleagues to an application or grant and message program staff in context."),
            ("Advisor View", 17, "Gives advisors and co-funders a read-only view of the grants they support, nothing more."),
        ]),
        ("Application Programs and Review", "Runs open calls from announcement to decision.", [
            ("Application Program Management", 15, "Lets program staff open a call with its dates, award range, form and review process in one setup."),
            ("Application Intake", 9, "Turns each submitted inquiry or application into a funding opportunity with every answer kept as submitted."),
            ("Scored Review", 16, "Assigns reviewers, collects rubric scores and recusals, and ranks applications for the decision meeting."),
            ("Board Docket", 18, "Assembles the slate for a board or committee meeting and records each decision and its authority."),
        ]),
    ],
    "center": ("Grantmaking", "The core work: from first idea to closed grant, with every decision and dollar on the record.", [
        ("Funding Pipeline", 4, "Shows program staff every opportunity by stage, who holds the ball and the next step, from idea to close."),
        ("Decisions and Approvals", 5, "Records who approved what, for how much and under what authority, so any decision can be explained later."),
        ("Due Diligence", 10, "Gives grants staff a checklist of tax status, sanctions, financial and legal checks with the evidence attached."),
        ("Award Record and Commitments", 6, "Holds the authoritative terms of each grant: amount, term, conditions and the budgets it is charged to."),
        ("Payments", 7, "Lets finance schedule, approve and release payments, and blocks any payment whose report is not yet accepted."),
        ("Reporting and Monitoring", 12, "Tracks every report and milestone a grantee owes, what came in, and progress against agreed targets."),
        ("Amendments and Closeout", 13, "Handles changes to amount, scope or dates with before and after values, then closes the grant with a summary."),
        ("In-Kind Support", 23, "Records goods, services and use of facilities given to grantees, with cost and value kept apart."),
        ("Employee Matching", 27, "Lets staff and trustees request a match for their own gift, checks eligibility and limits, and pays it like any grant."),
    ]),
    "right": [
        ("Agreements", "Gets grant agreements written, signed and kept.", [
            ("Agreement Generation", 11, "Drafts the agreement from the grant's own terms so nobody retypes amounts, dates or conditions."),
            ("Review and Signature", 11, "Routes the agreement for internal review and e-signature and records when it is executed."),
            ("Agreement Record", 11, "Keeps every agreement and amendment with its effective dates and key terms, linked to its grant."),
        ]),
        ("Document Management", "Every file in one place, kept in the funder's own storage.", [
            ("Document Library", 11, "Links every proposal, audit, certificate and report to the records it belongs to, without moving files out of Drive or SharePoint."),
            ("Requirement Checklists", 12, "Shows both the grantee and the funder which documents are required, received and accepted."),
            ("Expiry Tracking", 11, "Warns staff before an insurance certificate, audit or determination letter goes stale."),
        ]),
    ],
    "foundations": [
        ("Contact and Organization Relationships", "Who the funder knows and how they connect.", [
            ("Organization and Contact Database", 1, "One record per organization and person, kept current, with their roles at organizations and on grants."),
            ("Relationship Map", 1, "Shows how people and organizations connect: fiscal sponsors, parents, co-funders, referrals and introductions."),
            ("Activities and Tasks", 2, "Logs meetings, calls and email against everyone involved and keeps each person's next steps in view."),
            ("Identifiers, Filings and Enrichment", 1, "Fills in EINs, 990 financials, IRS codes and profile details from public sources, for a person to accept."),
        ]),
        ("Strategic Areas and Budgets", "What the funder is trying to achieve and the money behind it.", [
            ("Strategic Area Hierarchy", 3, "Files every grant under a strategic area, focus area or initiative, and its application program, so portfolios add up correctly."),
            ("Strategy and Initiatives", 19, "Ties grants to initiatives and objectives so leadership sees what each strategy is funding."),
            ("Funding Sources and Budgets", 21, "Shows finance what money came in, what is budgeted by strategic area and year, and what is committed, paid and left."),
            ("Outcomes and Learning", 20, "Holds indicators, targets, results and lessons so the funder learns from its portfolio over time."),
        ]),
    ],
    "floor": ("Admin Control Center", "Where an admin shapes the system to the funder, in plain language, without a developer.", [
        ("Security Matrix", 8, "Sets who can see and change what, from staff to reviewers, grantees and advisors."),
        ("Rules Engine", 8, "Defines the stages, who can move a grant between them and what must be true first."),
        ("Fields and Forms", 8, "Adds the funder's own fields and builds their inquiry, application, report and review forms."),
        ("Words and Lists", 8, "Uses the funder's own words, such as Partner instead of Grantee, and their own dropdown values."),
        ("Code Sets", 8, "Keeps the shared classifications current: Candid PCS, NTEE, IRS codes, places, SDGs and currencies."),
        ("Connections", 8, "Switches on sign-in, email, storage, e-signature, accounting and public data connections."),
    ]),
}


# Which architecture area owns each table, for coloring the ERD to match the house.
AREA_OF_AREA = {
    "Contact and Organization Relationships": "relationships", "Strategic Areas and Budgets": "program", "Grantmaking": "grantmaking",
    "Application Programs and Review": "rounds", "Applicant and Grantee Portal": "rounds", "Agreements": "agreements", "Document Management": "documents",
    "Admin Control Center": "neutral",
}
R, PC, G, FR, AG, DM = "Contact and Organization Relationships", "Strategic Areas and Budgets", "Grantmaking", "Application Programs and Review", "Agreements", "Document Management"
TABLE_AREA = {
    "Engagements": G, "Disbursements": G, "Budget Lines": G, "Reviews": G, "Reports": G, "Milestones": G, "Results": G, "Engagement Relationships": G,
    "Organizations": R, "Contacts": R, "Roles": R, "Engagement Parties": R, "Organization Relationships": R, "Contact Relationships": R,
    "Identifiers": R, "Filings": R, "Findings": R, "Activities": R, "Activity Links": R,
    "Strategic Areas": PC, "Funding Sources": PC, "Budgets": PC, "Grant Budget Allocations": PC, "Payment Budget Allocations": PC, "Classifications": PC,
    "Application Programs": FR, "Form Responses": FR, "Review Scores": FR,
    "Agreements": AG, "Documents": DM, "Document Links": DM,
    "Users": "Admin Control Center", "User Access Roles": "Admin Control Center",
}
# ERD layout: box centers in pixels on a 1560 x 1000 canvas. The Engagement sits in the middle; identity left, strategy and money above,
# deciding and paying right, accountability below, memory and evidence in the corners. Junctions sit on the line they join.
ERD_LAYOUT = {
    "Engagements": (800, 480),
    "Organizations": (430, 400), "Contacts": (430, 600), "Roles": (620, 580), "Engagement Parties": (620, 420),
    "Organization Relationships": (150, 360), "Identifiers": (150, 500), "Contact Relationships": (150, 640),
    "Filings": (150, 230), "Findings": (150, 100),
    "Funding Sources": (450, 80), "Budgets": (760, 80), "Payment Budget Allocations": (1060, 80),
    "Grant Budget Allocations": (620, 230), "Classifications": (430, 260), "Strategic Areas": (880, 230), "Application Programs": (1090, 230),
    "Disbursements": (1360, 300), "Agreements": (1360, 480), "Engagement Relationships": (1040, 400),
    "Reviews": (1110, 620), "Review Scores": (1370, 650),
    "Form Responses": (620, 760), "Reports": (880, 760), "Budget Lines": (430, 800), "Milestones": (1120, 800), "Results": (880, 920),
    "Activities": (150, 830), "Activity Links": (150, 940), "Users": (300, 720), "User Access Roles": (560, 690), "Documents": (1400, 930), "Document Links": (1400, 820),
}
# Tab 1, in Ben's words.
# The Objective tab and the docs pages read these. Beliefs lead; the steps hand off to the walkthrough on the start page.
BELIEFS = [
    ("🧵", "Every funder deserves a custom suit", "Each one fits the way that funder works, cut from threads every funder shares."),
    ("⚙️", "Technology does the work", "Grantmaking runs smoothly, and nobody pays a consultant for routine technical tasks."),
    ("🌍", "The whole field moves together", "Each funder keeps its own way of working while everyone builds on the same core."),
]
GOAL = "A grantmaker's real goal is to find great organizations and get resources to them safely and collaboratively. Systems exist only to serve that."
MISSION = "The goal is to deliver that to grantmakers without the noise."
PROBLEM = ("Grantmakers spend tens to hundreds of thousands of dollars a year on Salesforce, Fluxx and similar systems, "
           "then often as much again on consultants to make them fit. All to run the same core grantmaking work.")
BUILD = [
    ("🧱", "One shared core", "The database, screens and connections every funder needs. Free and open source."),
    ("✂️", "Your custom suit", "Your words, process, strategy and tools, set up as settings. No custom code."),
    ("🤖", "Your AI helper", "Claude Code or Codex sets it up and moves your data over with you."),
]
STEPS = [("Your current stuff", "Tell us your tools and set up an AI building tool", "Your recipe prompts"),
         ("Pull down and run", "Get the code, open it, paste recipe 1", "Your interface and database"),
         ("Send in your data", "Export from your current system, paste recipe 2", "Your working setup")]
WALKTHROUGH = "https://copaceticsolutions.org/projects/open-source-grantmaking/"
PROMISE = "A better grantmaking system than you have ever had."


# Cross-cutting rails: they run the full height of the house and read or act across every area.
RAILS = [
    ("AI", 26, "Claude works across every area under the person's own permissions, so nobody needs a technical intermediary.", [
        "Ask anything about a grant, an organization or the portfolio",
        "Update records on request, with every change audited",
        "Reconfigure the system in plain language: words, fields, stages and rules",
        "Suggest classifications, summaries and next steps for a person to accept",
        "Draft letters, board memos and grantee updates from the record"]),
    ("Analytics", 22, "Dashboards and board reporting over every area.", [
        "Pipeline and portfolio by strategic area, stage, subject, population and place",
        "Budgets, commitments and payments on both bases",
        "Milestones, indicators and outcomes",
        "Feeds to the funder's own BI tools: BigQuery, Google Sheets, Power BI"]),
]

# Where each connection group sits beside the house when the connections view is on: the grid area it occupies.
# Communications face the portal at the top; identity sits beside the portal and review; documents and signatures beside
# agreements; public data beside diligence and relationships; finance at the bottom beside budgets; stewardship beside admin.
LANE_AREA = {"Grant Communications": "com", "Marketing and Mass Communications": "mkt", "Identity and People": "idp",
             "Public Data": "pub", "Data Stewardship": "stw", "Documents and Signatures": "doc", "Finance": "fin"}

# Connections and utilities, grouped by the organizational system they connect to. Each proposes changes for a person
# to accept or writes evidence; none edits a judgment field on its own.
UTILITY_GROUPS = [
    ("Identity and People", "The organization's sign-in and HR systems", [
        {"name": "Sign-In", "faces": ['Security Matrix', 'Application Submission', 'Advisor View', 'Scored Review'], "does": "Lets staff, reviewers, grantees and advisors sign in with the accounts they already have, and removes access the day someone leaves.",
         "connects": "Google Workspace, Microsoft Entra ID or Okta; email links for grantees", "writes": "Users tied to Contacts and access roles", "when": "At sign-in, and on every change in the identity provider"},
        {"name": "HR Sync", "faces": ['Organization and Contact Database', 'Employee Matching'], "does": "Keeps staff records current from HR: who works here, their title, team and manager, start and end dates, and who is eligible for gift matching.",
         "connects": "Workday, Rippling, BambooHR, Gusto or ADP", "writes": "Contacts, Employee Roles, Users, HR employee IDs in Identifiers, Reports To relationships", "when": "Nightly"},
    ]),
    ("Finance", "The organization's accounting and payment systems", [
        {"name": "Accounting and ERP", "faces": ['Payments', 'Funding Sources and Budgets'], "does": "Posts approved payments to the ledger with the right accounts, funds and departments, and brings back what was actually paid.",
         "connects": "QuickBooks Online, Xero, Sage Intacct, NetSuite or Workday Financials", "writes": "Disbursement status, paid date and payment reference; vendor IDs in Identifiers", "when": "Daily"},
        {"name": "Payment Processing", "faces": ['Payments'], "does": "Sends payments by ACH, wire or check, including international payments, and reports failures and returns.",
         "connects": "Bill.com, the funder's bank, or an international payments service", "writes": "Disbursement status and failure reasons", "when": "On each payment run"},
    ]),
    ("Grant Communications", "One-to-one messages tied to a grant or a person", [
        {"name": "Automated Messages", "faces": ['Application Submission', 'Report Submission', 'Collaboration', 'Scored Review', 'Reporting and Monitoring'], "does": "Sends the right message at the right moment: application received, review assigned, decision, payment sent, report due and overdue. Staff alerts go to email, Slack or Teams.",
         "connects": "Email delivery (Resend, SendGrid, Gmail or Microsoft 365); Slack or Microsoft Teams", "writes": "Activities (messages) with delivery status", "when": "When a trigger fires, and daily for reminders"},
        {"name": "Email and Calendar Capture", "faces": ['Activities and Tasks', 'Organization and Contact Database'], "does": "Logs relationship email and meetings against the right people, organizations and grants, and skips bulk and internal mail.",
         "connects": "Gmail or Microsoft 365", "writes": "Activities; unknown senders in Findings", "when": "Every 15 minutes"},
        {"name": "Website Inquiries", "faces": ['Application Intake', 'Funding Pipeline', 'Organization and Contact Database'], "does": "Turns an inquiry from the funder's website into a contact and an Idea-stage engagement for staff to pick up.",
         "connects": "The funder's website forms", "writes": "Contacts, Engagements at Idea, Form Responses", "when": "On each submission"},
    ]),
    ("Marketing and Mass Communications", "The organization's marketing system: separate from grant communications, connected later", [
        {"name": "Lists and Segments", "faces": ['Organization and Contact Database'], "later": True, "does": "Builds mailing lists from the CRM, such as current grantees in one strategic area, without re-exporting.",
         "connects": "Mailchimp, HubSpot, Constant Contact or Salesforce Marketing Cloud", "writes": "Nothing in the CRM; lists live in the marketing system", "when": "Later"},
        {"name": "Newsletters and Campaigns", "faces": ['Organization and Contact Database'], "later": True, "does": "Sends news, announcements and calls for proposals to large audiences.",
         "connects": "The marketing system", "writes": "Nothing in the CRM", "when": "Later"},
        {"name": "Subscriptions and Consent", "faces": ['Organization and Contact Database'], "later": True, "does": "Keeps who agreed to hear from the funder in one place and honors unsubscribes everywhere.",
         "connects": "The marketing system", "writes": "Consent, when this connection is built", "when": "Later"},
    ]),
    ("Documents and Signatures", "Files and agreements", [
        {"name": "Document Storage", "faces": ['Document Library', 'Requirement Checklists', 'Expiry Tracking'], "does": "Links files in the funder's own storage to the records they belong to and flags certificates and audits about to expire.",
         "connects": "Google Drive, SharePoint or Box", "writes": "Documents and Document Links", "when": "When files are added, and daily for expiry"},
        {"name": "Document Generation", "faces": ['Agreement Generation', 'Decisions and Approvals'], "does": "Produces agreements, award letters and decline letters from the funder's templates using the grant's own terms.",
         "connects": "Google Docs or Microsoft Word templates", "writes": "Documents; draft Agreements", "when": "On request"},
        {"name": "E-Signature", "faces": ['Review and Signature', 'Agreement Record'], "does": "Sends agreements for signature and records when they are executed.",
         "connects": "DocuSign, Dropbox Sign or Adobe Acrobat Sign", "writes": "Agreement status and executed date; the signed file in Documents", "when": "On send and on each signature"},
    ]),
    ("Public Data", "Outside knowledge about organizations and people", [
        {"name": "Organization Profiles", "faces": ['Identifiers, Filings and Enrichment', 'Organization and Contact Database'], "does": "Builds a complete, current profile of any organization from public sources: EIN and IRS status codes, 990 financials by year, mission, website and suggested classifications.",
         "connects": "ProPublica Nonprofit Explorer, IRS data, the organization's website; Candid under a client licence", "writes": "Filings, Identifiers and proposed profile changes in Findings", "when": "When an organization is added, then monthly for active grantees"},
        {"name": "People Profiles", "faces": ['Organization and Contact Database'], "does": "Keeps people current: title, phone, LinkedIn and a short bio, each with its source.",
         "connects": "Captured email signatures and public sources", "writes": "Proposed changes in Findings", "when": "After email capture runs, and on request"},
        {"name": "Funding Landscape", "faces": ['Relationship Map', 'Strategy and Initiatives'], "does": "Shows who funds organizations like this one and what peer funders give, grant by grant.",
         "connects": "IRS e-filed grant schedules (Schedule I and 990-PF)", "writes": "Findings linked to matched organizations", "when": "On request"},
        {"name": "Charity and Sanctions Checks", "faces": ['Due Diligence', 'Payments'], "does": "Confirms tax-exempt standing and screens organizations and people against US sanctions lists, keeping the evidence.",
         "connects": "IRS Publication 78, Auto-Revocation List and Business Master File; Treasury OFAC lists", "writes": "Check results and possible matches in Findings", "when": "Before every approval and payment, and monthly"},
    ]),
    ("Data Stewardship", "Keeps the data clean and moving", [
        {"name": "Grant Schedules", "faces": ['Award Record and Commitments', 'Payments', 'Reporting and Monitoring'], "does": "Builds each grant's payment and report schedule from its terms.",
         "connects": "This system only", "writes": "Planned Disbursements and upcoming Reports", "when": "When a grant is approved or amended"},
        {"name": "Duplicate Finder", "faces": ['Organization and Contact Database'], "does": "Finds likely duplicate organizations and people by EIN, domain, email and name, and merges them keeping every link and the history.",
         "connects": "This system only", "writes": "Duplicate candidates in Findings; merges on a person's accept", "when": "Nightly, and after every import"},
        {"name": "Data Exchange", "faces": ['Code Sets', 'Organization and Contact Database', 'Funding Pipeline'], "does": "Brings records in from spreadsheets and other systems, and publishes grants in the field's shared formats.",
         "connects": "CSV and Excel, Airtable, Fluxx, Blackbaud, Submittable, Salesforce; 360Giving, Candid, IATI, CommonGrants", "writes": "Records with their external keys; ambiguous rows in Findings", "when": "At setup, on request, and yearly for Candid"},
    ]),
]



# Users tab: one icon per user type, so each person reads at a glance.
USER_ICON = {
    "Program and operations staff": "🧑‍💼", "Finance and strategy staff": "📊", "Decision maker": "⚖️", "Administrator": "🛠️",
    "Applicant": "✍️", "Grantee representative": "🤝", "Proposal reviewer": "🔍", "Ongoing advisor": "🧭", "Referrer": "📣",
    "AI or integration client": "🤖",
}

# Core objective tab: what grantmaking costs today next to what this gives you, shown side by side.
TODAY = [
    ("💳", "A licensed system", "Salesforce, Fluxx and similar: tens to hundreds of thousands a year."),
    ("🧑‍💻", "Consultants to make it fit", "Often as much again, every time the work changes."),
    ("🧩", "Spreadsheets in between", "Budgets, reports and payments tracked by hand outside the system."),
]
WITH = [
    ("🧱", "One shared core", "The database, screens and connections every funder needs. Free and open source."),
    ("✂️", "Your custom suit", "Your words, process, strategy and tools, set up as settings. No custom code."),
    ("🤖", "Your AI helper", "Claude Code or Codex sets it up and moves your data over with you."),
]

# Functional architecture: the records each part works with. Tables link to the data model; configuration names show as settings.
BLOCK_OBJECTS = {
    "Application Submission": ["Engagements", "Form Responses", "Budget Lines", "Documents"],
    "Report Submission": ["Reports", "Milestones", "Results", "Documents"],
    "Collaboration": ["Engagement Parties", "Contacts", "Activities"],
    "Advisor View": ["Engagements", "Engagement Parties", "Users"],
    "Application Program Management": ["Application Programs", "Strategic Areas", "Forms", "Review Processes"],
    "Application Intake": ["Engagements", "Form Responses", "Organizations", "Contacts"],
    "Scored Review": ["Reviews", "Review Scores", "Engagement Parties", "Review Processes"],
    "Board Docket": ["Reviews", "Engagements", "Activities"],
    "Funding Pipeline": ["Engagements", "Engagement Parties", "Activities", "Transitions"],
    "Decisions and Approvals": ["Reviews", "Engagements", "Access Roles"],
    "Due Diligence": ["Reviews", "Filings", "Findings", "Documents"],
    "Award Record and Commitments": ["Engagements", "Grant Budget Allocations", "Budget Lines"],
    "Payments": ["Disbursements", "Payment Budget Allocations", "Reports", "Finance Mappings"],
    "Reporting and Monitoring": ["Reports", "Milestones", "Results"],
    "Amendments and Closeout": ["Engagements", "Agreements", "Budget Lines", "Milestones"],
    "In-Kind Support": ["Disbursements", "Engagement Parties"],
    "Employee Matching": ["Engagements", "Contacts", "Roles", "Disbursements"],
    "Agreement Generation": ["Agreements", "Engagements", "Documents", "Message Templates and Triggers"],
    "Review and Signature": ["Agreements", "Documents"],
    "Agreement Record": ["Agreements", "Document Links"],
    "Document Library": ["Documents", "Document Links"],
    "Requirement Checklists": ["Documents", "Reports"],
    "Expiry Tracking": ["Documents", "Document Links"],
    "Organization and Contact Database": ["Organizations", "Contacts", "Roles"],
    "Relationship Map": ["Organization Relationships", "Contact Relationships", "Engagement Parties"],
    "Activities and Tasks": ["Activities", "Activity Links"],
    "Identifiers, Filings and Enrichment": ["Identifiers", "Filings", "Findings"],
    "Strategic Area Hierarchy": ["Strategic Areas", "Application Programs", "Classifications"],
    "Strategy and Initiatives": ["Strategic Areas", "Engagements"],
    "Funding Sources and Budgets": ["Funding Sources", "Budgets", "Grant Budget Allocations", "Payment Budget Allocations"],
    "Outcomes and Learning": ["Milestones", "Results", "Reports"],
    "Security Matrix": ["Users", "User Access Roles", "Access Roles"],
    "Rules Engine": ["Transitions", "Settings"],
    "Fields and Forms": ["Field Definitions", "Forms"],
    "Words and Lists": ["Words", "Lists"],
    "Code Sets": ["Taxonomy Terms", "Identifier Schemes", "Classifications"],
    "Connections": ["Connections", "Audit Log"],
}
