import zlib
"""Riverbend Family Foundation: trust-based. Invite only, multi-year general operating grants, a check-in conversation
instead of a written report, and its own words, report type and custom field. Same tables as Example Foundation."""
import datetime as dt
from domain import Funder, TODAY
from lib import D

PARTNERS = [
    ("ena", "Eastside Neighbors Alliance", "Riverbend", "OR", "S20", "community", 75000, "2025-01-20", 3, "SN030000", "PG030000"),
    ("sfc", "Southside Food Collective", "Riverbend", "OR", "K31", "community", 60000, "2024-01-22", 3, "SM020000", "PG030000"),
    ("rac", "Riverside Arts Center", "Riverbend", "OR", "A20", "arts", 45000, "2025-01-20", 2, "SA000000", "PB000000"),
    ("lyc", "Lakeview Youth Choir", "Lakeview", "OR", "A6B", "arts", 20000, "2023-01-23", 3, "SA060000", "PA010000"),
    ("hcl", "Hill Country Literacy Project", "Hillsboro", "OR", "B92", "community", 50000, "2026-01-19", 3, "SB070000", "PA020000"),
    ("ods", "Open Door Shelter", "Riverbend", "OR", "L41", "community", 90000, "2025-07-14", 2, "SS070000", "PG030000"),
    ("wcg", "Westbrook Community Garden", "Westbrook", "OR", "C42", "community", 15000, "2026-07-13", 2, "SM010000", "PB000000"),
]

def build():
    f = Funder("riverbend", fy_start=1); w = f.w
    w.comment("Configuration: Riverbend's suit")
    w.sql("update setting set value = '\"RFF\"' where key = 'grant_code_prefix';")
    w.ins("setting", {"key": "default_report_type", "value": "\"check_in\"", "description": "Report type the schedule creates."})
    for r in [("organization", "Partner", "Partners"), ("engagement", "Grant", "Grants"), ("report", "Check-in", "Check-ins")]:
        w.ins("word", {"key": r[0], "singular": r[1], "plural": r[2]})
    w.sql("update option set label = 'Active Partnership' where list = 'engagements.stage' and value = 'active';")
    w.sql("update option set label = 'Exploring' where list = 'engagements.stage' and value = 'idea';")
    w.ins("option", {"list": "reports.type", "value": "check_in", "label": "Check-in Conversation", "sort_order": 0})
    for v in ["interim", "financial", "document"]:
        w.sql(f"update option set is_active = false where list = 'reports.type' and value = '{v}';")
    w.ins("field_definition", {"table_name": "organizations", "key": "relationship_depth", "label": "Relationship Depth", "type": "select",
                               "choices": ["New", "Developing", "Long-standing"]})
    for key, label in [("admin", "Admin"), ("approver", "Approver"), ("program_staff", "Program Staff"), ("grantee", "Partner"), ("service", "Service Account")]:
        w.ins("access_role", {"key": key, "label": label, "permissions": {"all": "edit"} if key == "admin" else {}})
    w.ins("form_definition", {"key": "check-in-notes", "version": 1, "purpose": "report", "title": "Check-in Conversation Notes", "status": "published",
                              "questions": {"what_is_going_well": "longtext", "what_is_hard": "longtext", "how_we_can_help": "longtext"}})
    for key, event, audience, subject in [("checkin-scheduled", "report.due_in:21", "grantee", "Let's find a time to talk"),
                                          ("payment-sent", "disbursement.status:paid", "grantee", "Your grant payment is on its way")]:
        w.ins("message_template", {"key": key, "trigger_event": event, "audience": audience, "channel": "email", "subject": subject,
                                   "body": f"Hi {{{{contact.first_name}}}}, {subject.lower()}."})
    w.ins("finance_mapping", {"applies_to": "grant_type", "match_value": "general_operating", "gl_account": "6500", "fund": "General", "department": "Grants"})

    w.comment("The foundation and its two staff")
    rff = f.org("rff", "Riverbend Family Foundation", "foundation", "Riverbend", "OR", ein="00-9100001", subsection="031", foundation="04", ntee="T20", ruling=2004,
                own=True, website="https://riverbendfamily.example", domains=["riverbendfamily.example"], checks=False)
    eleanor = f.person("eleanor", "Eleanor Hale", "eleanor@riverbendfamily.example", rff, "employee", "Executive Director", start=D("2015-03-01"))
    marcus = f.person("marcus", "Marcus Webb", "marcus@riverbendfamily.example", rff, "employee", "Program and Operations Manager", start=D("2021-09-01"))
    ruth = f.person("ruth", "Ruth Hale", "ruth@riverbendfamily.example", rff, "board_member", "Board Chair")
    w.ins("contact_relationships", {"from_contact_id": ruth, "to_contact_id": eleanor, "relationship": "household_member"})
    w.ins("contact_relationships", {"from_contact_id": marcus, "to_contact_id": eleanor, "relationship": "reports_to"})
    ue = f.user("eleanor", "Eleanor Hale", eleanor, roles=["admin", "approver"], last=D("2026-11-25"))
    f.user("marcus", "Marcus Webb", marcus, roles=["program_staff"], last=D("2026-11-28"))
    f.user("ruth", "Ruth Hale", ruth, roles=["approver"], status="active", last=D("2026-10-30"))
    svc = f.user("svc-org-profiles", "Organization Profiles", kind="service_account", roles=["service"])
    msg = f.user("svc-messages", "Automated Messages", kind="service_account", roles=["service"])
    f.user("svc-checks", "Charity and Sanctions Checks", kind="service_account", roles=["service"])
    f.user("svc-email", "Email and Calendar Capture", kind="service_account", roles=["service"])
    f.user("svc-accounting", "Accounting and ERP", kind="service_account", roles=["service"])
    f.user("svc-people", "People Profiles", kind="service_account", roles=["service"])
    f.user("svc-landscape", "Funding Landscape", kind="service_account", roles=["service"])
    f.user("svc-web", "Website Inquiries", kind="service_account", roles=["service"])
    f.user("svc-signin", "Sign-In", kind="service_account", roles=["service"])
    f.user("svc-hr", "HR Sync", kind="service_account", roles=["service"])
    f.user("svc-payments", "Payment Processing", kind="service_account", roles=["service"])
    f.user("svc-storage", "Document Storage", kind="service_account", roles=["service"])
    f.user("svc-docgen", "Document Generation", kind="service_account", roles=["service"])
    f.user("svc-esign", "E-Signature", kind="service_account", roles=["service"])
    f.user("svc-exchange", "Data Exchange", kind="service_account", roles=["service"])
    for key, kind, provider, s in [("google", "sign_in", "Google Workspace", None), ("gmail", "email", "Gmail", None), ("propublica", "public_data", "ProPublica", svc), ("resend", "messages", "Resend", msg)]:
        w.ins("connection", {"key": key, "kind": kind, "provider": provider, "is_enabled": True, "service_user_id": s})

    w.comment("Programs and money")
    community = w.ins("strategic_areas", {"id": f.id("program", "community"), "name": "Community Wellbeing", "type": "strategic_area", "status": "active", "owner_id": eleanor,
                                   "thesis": "Neighbors who look after each other, with the basics covered."})
    arts = w.ins("strategic_areas", {"id": f.id("program", "arts"), "name": "Arts and Culture", "type": "strategic_area", "status": "active", "owner_id": marcus,
                              "thesis": "Every kid in the valley makes art with other people."})
    budgets = {}
    for year, amt_c, amt_a in [(2023, 300000, 120000), (2024, 350000, 150000), (2025, 380000, 160000), (2026, 400000, 200000), (2027, 420000, 210000)]:
        src = w.ins("funding_sources", {"id": f.id("fs", year), "name": f"{year} Annual Appropriation", "type": "annual_appropriation",
                                        "status": "available" if year >= 2026 else "closed", "holding_entity_id": rff, "amount": amt_c + amt_a, "received_date": D(f"{year}-01-02")})
        budgets[(community, year)] = w.ins("budgets", {"id": f.id("budget", f"community:{year}"), "name": f"Community Wellbeing {year}", "strategic_area_id": community,
                                                       "fiscal_year": year, "funding_source_id": src, "budget_amount": amt_c, "status": "approved"})
        budgets[(arts, year)] = w.ins("budgets", {"id": f.id("budget", f"arts:{year}"), "name": f"Arts and Culture {year}", "strategic_area_id": arts,
                                                  "fiscal_year": year, "funding_source_id": src, "budget_amount": amt_a, "status": "approved"})

    w.comment("Partners: multi-year general operating grants, paid each January, with a yearly check-in conversation")
    w.as_user(ue, "Eleanor Hale")
    depth = {"lyc": "Long-standing", "sfc": "Long-standing", "ods": "Developing", "ena": "Developing", "rac": "Developing", "hcl": "New", "wcg": "New"}
    for key, name, city, st, ntee, prog_key, amt, appr, yrs, subj, pop in PARTNERS:
        prog = community if prog_key == "community" else arts
        o = f.org(key, name, "nonprofit", city, st, ein=f"00-91{zlib.crc32(key.encode()) % 100000:05d}", subsection="031", foundation="15", ntee=ntee,
                  ruling=2008, custom={"relationship_depth": depth[key]})
        ed = f.person(f"{key}-ed", f"{name.split()[0]} Director", f"director@{key}.example", o, "employee", "Executive Director")
        f.classify("pcs_subject", subj, org=o, primary=True); f.classify("pcs_population", pop, org=o); f.classify("geography", "US-OR", org=o)
        eid = f.simple_grant(f"{key}-g", o, f"{name} general support", prog, amt * yrs, D(appr), yrs, budgets, marcus, eleanor, rff, contact=ed, cadence="annual")
        w.sql(f"update reports set type = 'check_in' where engagement_id = '{eid}';")
        for r_key in range(1, yrs + 1):
            rid = f.id("report", f"{key}-g:r{r_key}")
            w.sql(f"with a as (insert into activities (name, type, activity_date, summary, source) select 'Check-in with {name}', 'meeting', r.due_date - 20, "
                  f"'Talked through the year: what went well, what was hard, how we can help.', 'manual' from reports r where r.id = '{rid}' and r.status = 'accepted' returning id) "
                  f"insert into activity_links (activity_id, engagement_id) select id, '{eid}' from a;")
    w.comment("A new partner being explored, and one grant paused at the partner's request")
    mst = f.org("mst", "Main Street Theater", "fiscally_sponsored_project", "Riverbend", "OR", checks=False, custom={"relationship_depth": "New"})
    commons = f.org("commons", "Commons Fiscal Sponsorship", "nonprofit", "Portland", "OR", ein="00-9199999", subsection="031", foundation="16", ntee="T50", ruling=1999)
    w.ins("organization_relationships", {"from_organization_id": commons, "to_organization_id": mst, "relationship": "fiscally_sponsors"})
    ex = f.engagement("mst-2027", "Main Street Theater general support", org=mst, program=arts, source="referral", cadence="annual")
    w.ins("engagement_parties", {"engagement_id": ex, "organization_id": commons, "party_role": "fiscal_sponsor"})
    f.role(ruth, "referrer", engagement=ex); f.role(marcus, "relationship_owner", engagement=ex, primary=True)
    f.budget_line("mst-0", ex, "general_operating", 30000)
    f.activity("mst-meet", "Coffee with Main Street Theater's director", "meeting", [("engagement", ex), ("organization", mst)], date=D("2026-11-12"),
               summary="Strong ensemble; wants help with a youth program.")
    f.activity("mst-task", "Bring Main Street Theater to the January board conversation", "task", [("engagement", ex)], due=D("2027-01-10"), status="to_do", assigned=marcus)
    w.sql(f"update engagements set stage = 'paused' where id = '{f.id('engagement', 'ods-g')}';")
    f.backdate(f.id("engagement", "mst-2027"), {"idea": D("2026-11-12")})
    f.activity("ods-pause", "Open Door asked to pause while they move buildings", "note", [("engagement", f.id("engagement", "ods-g"))], date=D("2026-08-02"))
    w.comment("Partners who sign in to the portal")
    for key in ["ena", "sfc"]:
        ed = f.id("contact", f"{key}-ed")
        f.user(f"{key}-ed", f"{dict((p[0], p[1]) for p in PARTNERS)[key].split()[0]} Director", ed, provider="email_link",
               roles=[("grantee", "engagement_id", f.id("engagement", f"{key}-g"))], last=D("2026-11-01"))
    f.finalize()
    f.backdate(f.id("engagement", "ods-g"), {"paused": D("2026-08-02")})
    return w
