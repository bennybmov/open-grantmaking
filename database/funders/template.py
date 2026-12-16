"""Starter for a real funder. Copy to funders/<key>.py, fill in each section, then run:

    database/build-funder.sh <key>

It builds the database grantmaking_<key> from the shared schema, rules, views and code sets, then this file.
Only configuration and your own people go here, as the starting point. After the first build, add people, strategic areas
and open calls in the app (People, Strategy) and change the process under Admin: rebuilding deletes everything in the
database, so build-funder.sh refuses to rebuild once there is real data unless you pass --force. Your grants, organizations and history come in through the Data Exchange
utility (recipe 2), so this file stays short and safe to rebuild. Files in this folder other than this template are ignored
by git: they describe a real funder and stay in your private copy.
"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "sample"))
from domain import Funder
from lib import D

KEY = "acme"                       # lowercase, no spaces; the database becomes grantmaking_acme
NAME = "Acme Foundation"
FISCAL_YEAR_STARTS = 1             # month number: 1 for January, 7 for July
GRANT_CODE_PREFIX = "ACME"
WEBSITE = "https://acme.example"
CITY, STATE, COUNTRY = "Denver", "CO", "US"   # where you are, for letters and agreements
# The email domains your staff use. Sign-In and Email Capture only consider accounts on these domains.
DOMAINS = ["acme.example"]

# Your words for the core things, keyed by object: organization, engagement, application_program, report and so on.
# For example ("organization", "Partner", "Partners") if you say Partner instead of Grantee. Leave a line out to keep the default.
WORDS = [("organization", "Organization", "Organizations"), ("engagement", "Grant", "Grants"), ("report", "Report", "Reports")]
# Your labels for stages. The stage values stay the same for every funder; only the labels change.
STAGE_LABELS = {"idea": "Idea", "invited": "Invited", "under_review": "Under Review", "decision_pending": "Decision Pending",
                "approved": "Approved", "active": "Active", "complete": "Complete"}
# Your strategic areas: (key, name, thesis).
STRATEGIC_AREAS = [("community", "Community", "One sentence on what this area is trying to change.")]
# Your staff and board: (key, name, email, title, access roles). Roles: admin, approver, program_staff, grants_operations, finance.
PEOPLE = [("admin", "Your Name", "you@acme.example", "Executive Director", ["admin", "approver"])]
# Service accounts: each utility acts as one, so the audit log names it. (key, name). Keep the ones for utilities you use.
SERVICES = [("svc-org-profiles", "Organization Profiles"), ("svc-checks", "Charity and Sanctions Checks"), ("svc-email", "Email and Calendar Capture"),
            ("svc-messages", "Automated Messages"), ("svc-accounting", "Accounting and ERP"), ("svc-signin", "Sign-In"), ("svc-hr", "HR Sync"),
            ("svc-storage", "Document Storage"), ("svc-docgen", "Document Generation"), ("svc-esign", "E-Signature"), ("svc-exchange", "Data Exchange"),
            ("svc-schedules", "Grant Schedules"), ("svc-duplicates", "Duplicate Finder")]
# Connections you use: (key, kind, provider, service account key or None, settings). Secrets go in environment variables named
# CONNECTION_<KEY>_<NAME>, never here. Settings are the non-secret parts, such as {"mailboxes": ["you@acme.example"]} for
# Email Capture or {"root_folder_id": "..."} for Document Storage; each utility's error says which setting it needs.
CONNECTIONS = [("google", "sign_in", "Google Workspace", "svc-signin", {}), ("propublica", "public_data", "ProPublica", "svc-org-profiles", {}),
               ("irs-ofac", "public_data", "IRS and OFAC", "svc-checks", {})]
# How a grant moves: (from stage, to stage, checks that must pass, access roles allowed; empty means any staff).
# Checks: has_budget_lines, eligible, diligence_clear, reviews_complete, approved, agreement_executed, payments_scheduled,
# reports_closed, payments_settled. This starter asks for an approval before Approved and a signed agreement and a payment
# schedule before Active. Change it here, or later in the app under Admin, Stage rules. With no rules at all, stages move freely.
TRANSITIONS = [("idea", "invited", [], []), ("idea", "under_review", ["has_budget_lines"], []), ("idea", "declined", [], []),
               ("invited", "under_review", ["has_budget_lines"], []), ("invited", "withdrawn", [], []),
               ("under_review", "decision_pending", ["eligible", "diligence_clear", "reviews_complete"], []),
               ("under_review", "declined", [], []), ("under_review", "withdrawn", [], []),
               ("decision_pending", "approved", ["approved"], ["approver"]), ("decision_pending", "declined", [], []),
               ("approved", "active", ["agreement_executed", "payments_scheduled"], []), ("approved", "withdrawn", [], []),
               ("active", "paused", [], []), ("paused", "active", [], []), ("active", "complete", ["reports_closed", "payments_settled"], [])]
# Review processes open calls can use: (key, order, stage name, parallel or sequential, reviewers per application, blind).
REVIEW_PROCESSES = [("standard", 1, "Expert review", "parallel", 2, False), ("standard", 2, "Program review", "sequential", 1, False)]
# Messages the Automated Messages utility sends: (key, trigger, audience, channel, subject). Switch them on or off under Admin, Messages.
MESSAGES = [("application-received", "form_response.submitted:application", "applicant", "email", "We received your application"),
            ("review-assigned", "review.assigned", "reviewer", "email", "You have a new application to review"),
            ("approval-needed", "engagement.stage:decision_pending", "approver", "email", "A grant is ready for your decision"),
            ("payment-sent", "disbursement.status:paid", "grantee", "email", "Your payment is on its way"),
            ("report-due", "report.due_in:14", "grantee", "email", "Your report is due in two weeks"),
            ("report-overdue", "report.overdue:1", "grantee", "email", "Your report is overdue")]
ACCESS_ROLES = [("admin", "Admin"), ("approver", "Approver"), ("program_staff", "Program Staff"), ("grants_operations", "Grants Operations"),
                ("finance", "Finance"), ("reviewer", "Reviewer"), ("advisor", "Advisor"), ("grantee", "Grantee"), ("service", "Service Account")]

def build():
    f = Funder(KEY, fy_start=FISCAL_YEAR_STARTS); w = f.w
    w.comment(f"Configuration: {NAME}")
    w.sql(f"update setting set value = '\"{GRANT_CODE_PREFIX}\"' where key = 'grant_code_prefix';")
    w.sql(f"update setting set value = '{int(FISCAL_YEAR_STARTS)}' where key = 'fiscal_year_start_month';")
    for key, one, many in WORDS: w.ins("word", {"key": key, "singular": one, "plural": many})
    for value, label in STAGE_LABELS.items():
        w.sql(f"update option set label = {w.v(label)} where list = 'engagements.stage' and value = {w.v(value)};")
    for key, label in ACCESS_ROLES:
        w.ins("access_role", {"key": key, "label": label, "permissions": {"all": "edit"} if key == "admin" else {}})

    w.comment("Process: stage rules, review processes and messages")
    for frm, to, checks, roles in TRANSITIONS:
        w.ins("transition", {"list": "engagements.stage", "from_value": frm, "to_value": to, "checks": checks, "allowed_access_roles": roles})
    w.ins("form_definition", {"key": "expert-review", "version": 1, "purpose": "review", "title": "Expert Review", "status": "published",
                              "questions": {"summary": {"label": "Summary", "type": "longtext"}}})
    for key, order, name, mode, n, blind in REVIEW_PROCESSES:
        w.ins("review_process", {"key": key, "stage_order": order, "stage_name": name, "mode": mode,
                                 "rubric_form_key": "expert-review" if order == 1 else None, "reviewers_per_application": n, "is_blind": blind})
    for key, event, audience, channel, subject in MESSAGES:
        w.ins("message_template", {"key": key, "trigger_event": event, "audience": audience, "channel": channel, "subject": subject,
                                   "body": f"{{{{contact.first_name}}}}, {subject.lower()}. {{{{engagement.project_title}}}}."})

    w.comment("The funder, its people and its service accounts")
    us = f.org("us", NAME, "foundation", CITY, STATE, COUNTRY, own=True, checks=False, website=WEBSITE, domains=DOMAINS)
    contacts = {}
    for key, name, email, title, roles in PEOPLE:
        contacts[key] = f.person(key, name, email, us, "employee", title)
        f.user(key, name, contacts[key], roles=roles, provider=None, status="invited")  # linked at their first sign-in, by this email
    service_ids = {k: f.user(k, n, kind="service_account", roles=["service"]) for k, n in SERVICES}
    for key, kind, provider, svc, settings in CONNECTIONS:
        w.ins("connection", {"key": key, "kind": kind, "provider": provider, "is_enabled": True,
                             "service_user_id": service_ids.get(svc), "settings": settings})

    w.comment("Strategic areas")
    owner = next(iter(contacts.values()))
    for key, name, thesis in STRATEGIC_AREAS:
        w.ins("strategic_areas", {"id": f.id("program", key), "name": name, "type": "strategic_area", "status": "active", "owner_id": owner, "thesis": thesis})
    return w

if __name__ == "__main__":
    out = pathlib.Path(__file__).with_suffix(".sql")
    build().write(out); print(out.name, "written")
