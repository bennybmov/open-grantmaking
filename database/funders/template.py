"""Starter for a real funder. Copy to funders/<key>.py, fill in each section, then run:

    database/build-funder.sh <key>

It builds the database grantmaking_<key> from the shared schema, rules, views and code sets, then this file.
Only configuration and your own people go here. Your grants, organizations and history come in through the Data Exchange
utility (recipe 3), so this file stays short and safe to rebuild. Files in this folder other than this template are ignored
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

# Your words for the core things. Leave a line out to keep the default.
WORDS = [("organization", "Organization", "Organizations"), ("engagement", "Grant", "Grants"), ("report", "Report", "Reports")]
# Your labels for stages. The stage values stay the same for every funder; only the labels change.
STAGE_LABELS = {"idea": "Idea", "invited": "Invited", "under_review": "Under Review", "decision_pending": "Decision Pending",
                "approved": "Approved", "active": "Active", "complete": "Complete"}
# Your strategic areas: (key, name, thesis).
STRATEGIC_AREAS = [("community", "Community", "One sentence on what this area is trying to change.")]
# Your staff and board: (key, name, email, title, access roles). Roles: admin, approver, program_staff, grants_operations, finance.
PEOPLE = [("admin", "Your Name", "you@acme.example", "Executive Director", ["admin", "approver"])]
# Connections you use: (key, kind, provider). Secrets go in environment variables, never here.
CONNECTIONS = [("google", "sign_in", "Google Workspace"), ("propublica", "public_data", "ProPublica")]
SERVICES = ["Organization Profiles", "Charity and Sanctions Checks", "Automated Messages", "Email and Calendar Capture", "Data Exchange",
            "Grant Schedules", "Duplicate Finder", "Document Generation"]
ACCESS_ROLES = [("admin", "Admin"), ("approver", "Approver"), ("program_staff", "Program Staff"), ("grants_operations", "Grants Operations"),
                ("finance", "Finance"), ("reviewer", "Reviewer"), ("advisor", "Advisor"), ("grantee", "Grantee"), ("service", "Service Account")]

def build():
    f = Funder(KEY, fy_start=FISCAL_YEAR_STARTS); w = f.w
    w.comment(f"Configuration: {NAME}")
    w.sql(f"update setting set value = '\"{GRANT_CODE_PREFIX}\"' where key = 'grant_code_prefix';")
    for key, one, many in WORDS: w.ins("word", {"key": key, "singular": one, "plural": many})
    for value, label in STAGE_LABELS.items():
        w.sql(f"update option set label = {w.v(label)} where list = 'engagements.stage' and value = {w.v(value)};")
    for key, label in ACCESS_ROLES:
        w.ins("access_role", {"key": key, "label": label, "permissions": {"all": "edit"} if key == "admin" else {}})

    w.comment("The funder, its people and its service accounts")
    us = f.org("us", NAME, "foundation", own=True, checks=False)
    contacts = {}
    for key, name, email, title, roles in PEOPLE:
        contacts[key] = f.person(key, name, email, us, "employee", title)
        f.user(key, name, contacts[key], roles=roles)
    service_ids = {s: f.user("svc-" + s.lower().replace(" ", "-"), s, kind="service_account", roles=["service"]) for s in SERVICES}
    for key, kind, provider in CONNECTIONS:
        w.ins("connection", {"key": key, "kind": kind, "provider": provider, "is_enabled": True,
                             "service_user_id": service_ids.get("Organization Profiles") if kind == "public_data" else None})

    w.comment("Strategic areas")
    owner = next(iter(contacts.values()))
    for key, name, thesis in STRATEGIC_AREAS:
        w.ins("strategic_areas", {"id": f.id("program", key), "name": name, "type": "strategic_area", "status": "active", "owner_id": owner, "thesis": thesis})
    return w

if __name__ == "__main__":
    out = pathlib.Path(__file__).with_suffix(".sql")
    build().write(out); print(out.name, "written")
