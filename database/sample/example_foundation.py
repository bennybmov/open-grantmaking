import zlib
"""Example Foundation: open calls, scored review, board approval, gated payments, restricted gifts, co-funding,
international grants, fellowships, an employee match, a program-related investment and in-kind support."""
from domain import Funder, TODAY
from lib import D

def build():
    f = Funder("example", fy_start=7); w = f.w
    w.comment("Configuration: Example Foundation's suit")
    w.sql("update setting set value = '7' where key = 'fiscal_year_start_month';")
    w.sql("update setting set value = '\"EXF\"' where key = 'grant_code_prefix';")
    w.sql("update setting set value = '{\"ratio\": 1, \"annual_cap\": 5000}' where key = 'employee_match';")
    for r in [("organization", "Organization", "Organizations"), ("engagement", "Grant", "Grants"), ("application_program", "Open Call", "Open Calls")]:
        w.ins("word", {"key": r[0], "singular": r[1], "plural": r[2]})
    for key, label, perms in [("admin", "Admin", {"all": "edit"}), ("approver", "Approver", {"engagements": "edit", "reviews": "edit"}),
                              ("program_staff", "Program Staff", {"engagements": "edit", "organizations": "edit", "contacts": "edit"}),
                              ("grants_operations", "Grants Operations", {"agreements": "edit", "disbursements": "edit", "reports": "edit"}),
                              ("finance", "Finance", {"disbursements": "edit", "budgets": "edit", "funding_sources": "edit"}),
                              ("reviewer", "Reviewer", {"reviews": "own", "form_responses": "read"}), ("grantee", "Grantee", {"engagements": "own"}),
                              ("advisor", "Advisor", {"engagements": "read"}), ("service", "Service Account", {"findings": "edit", "activities": "edit"})]:
        w.ins("access_role", {"key": key, "label": label, "permissions": perms})
    for t in [("idea", "invited", []), ("idea", "under_review", ["has_budget_lines"]), ("idea", "declined", []), ("invited", "under_review", ["has_budget_lines"]),
              ("invited", "withdrawn", []), ("under_review", "decision_pending", ["eligible", "diligence_clear", "reviews_complete"]),
              ("under_review", "declined", []), ("under_review", "withdrawn", []), ("decision_pending", "declined", []),
              ("approved", "active", ["agreement_executed", "payments_scheduled"]), ("approved", "withdrawn", []),
              ("active", "paused", []), ("paused", "active", []), ("active", "complete", ["reports_closed", "payments_settled"])]:
        w.ins("transition", {"list": "engagements.stage", "from_value": t[0], "to_value": t[1], "checks": t[2]})
    w.ins("transition", {"list": "engagements.stage", "from_value": "decision_pending", "to_value": "approved", "checks": ["approved"], "allowed_access_roles": ["approver"]})
    w.ins("field_definition", {"table_name": "engagements", "key": "rural_designation", "label": "Rural Designation", "type": "select",
                               "choices": ["Frontier", "Rural", "Micropolitan"], "help": "USDA rural-urban category of the service area."})
    w.ins("field_definition", {"table_name": "organizations", "key": "leadership_reflects_community", "label": "Leadership Reflects Community", "type": "boolean"})
    for key, version, purpose, title in [("rural-clinics-loi", 1, "letter_of_inquiry", "Rural Clinics Letter of Inquiry"),
                                         ("rural-clinics-application", 2, "application", "Rural Clinics Application"),
                                         ("project-budget", 1, "budget", "Project Budget"), ("annual-report", 1, "report", "Annual Report"),
                                         ("climate-application", 1, "application", "Climate Resilience Application"), ("expert-review", 1, "review", "Expert Review Rubric")]:
        w.ins("form_definition", {"key": key, "version": version, "purpose": purpose, "title": title, "status": "published",
                                  "questions": {"summary": {"label": "Summary", "type": "longtext"}, "need": {"label": "Need", "type": "longtext"}}})
    for stage_order, name, mode, n, blind in [(1, "Expert review", "parallel", 2, True), (2, "Program director review", "sequential", 1, False)]:
        w.ins("review_process", {"key": "open-call-standard", "stage_order": stage_order, "stage_name": name, "mode": mode,
                                 "rubric_form_key": "expert-review" if stage_order == 1 else None, "reviewers_per_application": n, "is_blind": blind})
    for key, event, audience, channel, subject in [("application-received", "form_response.submitted:application", "applicant", "email", "We received your application"),
                                                   ("review-assigned", "review.assigned", "reviewer", "email", "You have a new application to review"),
                                                   ("approval-needed", "engagement.stage:decision_pending", "approver", "slack", "A grant is ready for your decision"),
                                                   ("payment-sent", "disbursement.status:paid", "grantee", "email", "Your payment is on its way"),
                                                   ("report-due", "report.due_in:14", "grantee", "email", "Your report is due in two weeks"),
                                                   ("report-overdue", "report.overdue:1", "grantee", "email", "Your report is overdue")]:
        w.ins("message_template", {"key": key, "trigger_event": event, "audience": audience, "channel": channel, "subject": subject,
                                   "body": f"{{{{contact.first_name}}}}, {subject.lower()}. {{{{engagement.project_title}}}}."})

    w.comment("Own entities and staff")
    exf = f.org("exf", "Example Foundation", "foundation", "Denver", "CO", ein="00-9000001", subsection="031", foundation="04", ntee="T20", ruling=1998,
                own=True, website="https://example.org", domains=["example.org"], checks=False, filings=[(2024, 9100000, 7800000, 182000000, 179000000, 6900000)])
    daf = f.org("exf-daf", "Example Foundation Fund", "foundation", "Denver", "CO", own=True, checks=False)
    staff = {}
    for key, name, title, roles in [("maya", "Maya Okafor", "President", ["admin", "approver"]), ("sam", "Sam Ortiz", "Program Director, Health", ["program_staff"]),
                                    ("priya", "Priya Nair", "Program Officer, Climate", ["program_staff"]), ("lena", "Lena Brooks", "Grants Manager", ["grants_operations"]),
                                    ("tom", "Tom Reyes", "Finance Director", ["finance"])]:
        c = f.person(key, name, f"{key}@example.org", exf, "employee", title, start=D("2020-01-06"))
        staff[key] = c
        f.user(key, name, c, provider="google", roles=roles, last=D("2026-11-27"))
    for key in ["sam", "priya", "lena", "tom"]:
        w.ins("contact_relationships", {"from_contact_id": staff[key], "to_contact_id": staff["maya"], "relationship": "reports_to"})
    w.ins("identifiers", {"contact_id": staff["lena"], "scheme": "HR-EMPLOYEE", "value": "E-0042", "is_primary": True})
    trustee = f.person("maria", "Maria Chen", "maria.chen@example.org", exf, "board_member", "Board Chair")
    f.user("maria", "Maria Chen", trustee, roles=["approver"], last=D("2026-11-02"))
    services = {k: f.user(k, n, kind="service_account", roles=["service"]) for k, n in
                [("svc-org-profiles", "Organization Profiles"), ("svc-checks", "Charity and Sanctions Checks"), ("svc-email", "Email and Calendar Capture"),
                 ("svc-messages", "Automated Messages"), ("svc-accounting", "Accounting and ERP"),
                 ("svc-people", "People Profiles"), ("svc-landscape", "Funding Landscape"), ("svc-web", "Website Inquiries"), ("svc-signin", "Sign-In"), ("svc-hr", "HR Sync"), ("svc-payments", "Payment Processing"), ("svc-storage", "Document Storage"), ("svc-docgen", "Document Generation"), ("svc-esign", "E-Signature"), ("svc-exchange", "Data Exchange")]}
    for key, kind, provider, svc in [("google", "sign_in", "Google Workspace", None), ("propublica", "public_data", "ProPublica", "svc-org-profiles"),
                                     ("irs-ofac", "public_data", "IRS and OFAC", "svc-checks"), ("gmail", "email", "Gmail", "svc-email"),
                                     ("resend", "messages", "Resend", "svc-messages"), ("slack", "messages", "Slack", "svc-messages"),
                                     ("quickbooks", "accounting", "QuickBooks Online", "svc-accounting"), ("docusign", "e_signature", "DocuSign", None)]:
        w.ins("connection", {"key": key, "kind": kind, "provider": provider, "is_enabled": True, "service_user_id": services.get(svc)})
    reviewers = {}
    for key, name, org_name, title in [("patel", "Amir Patel", "Rocky Mountain School of Public Health", "Professor of Rural Health"),
                                       ("liu", "Grace Liu", "Great Plains Health Policy Institute", "Senior Fellow"),
                                       ("hart", "Owen Hart", "Gulf Climate Lab", "Research Director")]:
        o = f.org(f"rev-{key}", org_name, "university" if "School" in org_name or "Lab" in org_name else "nonprofit", checks=False)
        reviewers[key] = f.person(key, name, f"{key}@{key}-review.example", o, "employee", title, personas=["Researcher"])
    advisor = f.person("martin", "Jules Martin", "jules@coastal-advisors.example", personas=["Peer Funder"])

    w.comment("Strategy and money in")
    health = w.ins("strategic_areas", {"id": f.id("program", "health"), "name": "Health Access", "type": "strategic_area", "status": "active", "owner_id": staff["sam"],
                                "thesis": "Every rural family can reach primary care within thirty minutes.", "start_date": D("2018-07-01")})
    rural = w.ins("strategic_areas", {"id": f.id("program", "rural"), "name": "Rural Clinics", "type": "initiative", "parent_area_id": health, "status": "active",
                               "owner_id": staff["sam"], "thesis": "Open and sustain clinics in counties with none.", "start_date": D("2024-07-01")})
    climate = w.ins("strategic_areas", {"id": f.id("program", "climate"), "name": "Climate Resilience", "type": "strategic_area", "status": "active", "owner_id": staff["priya"],
                                 "thesis": "Gulf and Plains communities are ready for the floods and heat already coming.", "start_date": D("2021-07-01")})
    fellows = w.ins("strategic_areas", {"id": f.id("program", "fellows"), "name": "Fellowships", "type": "strategic_area", "status": "active", "owner_id": staff["sam"]})
    giving = w.ins("strategic_areas", {"id": f.id("program", "giving"), "name": "Employee Giving", "type": "strategic_area", "status": "active", "owner_id": staff["lena"]})
    f.classify("pcs_subject", "SE020000", program=health, primary=True); f.classify("pcs_subject", "SC020000", program=climate, primary=True)
    f.classify("sdg", "3", program=health, primary=True); f.classify("sdg", "13", program=climate, primary=True)
    round26 = w.ins("application_programs", {"id": f.id("round", "rc26"), "name": "Rural Clinics 2026 Open Call", "strategic_area_id": health, "status": "decided",
        "opens_date": D("2026-02-01"), "closes_date": D("2026-03-31"), "decision_date": D("2026-06-15"), "minimum_award_amount": 50000,
        "maximum_award_amount": 300000, "application_form": "rural-clinics-application", "review_process": "open-call-standard",
        "application_link": "https://example.org/apply/rural-clinics-2026"})
    round27 = w.ins("application_programs", {"id": f.id("round", "cr27"), "name": "Climate Resilience 2027 Open Call", "strategic_area_id": climate, "status": "open",
        "opens_date": D("2026-11-01"), "closes_date": D("2027-01-31"), "decision_date": D("2027-04-30"), "minimum_award_amount": 75000,
        "maximum_award_amount": 250000, "application_form": "climate-application", "review_process": "open-call-standard"})
    hale = f.org("hale", "Hale Family Foundation", "foundation", "Boulder", "CO", ein="00-9000022", subsection="031", foundation="04", ntee="T20", ruling=2005,
                 filings=[(2024, 2100000, 1900000, 41000000, 40500000, 1700000)])
    draw25 = w.ins("funding_sources", {"id": f.id("fs", "draw25"), "name": "FY2025 Endowment Draw", "type": "endowment_draw", "status": "closed",
                                       "holding_entity_id": exf, "amount": 2800000, "received_date": D("2024-07-01")})
    draw26 = w.ins("funding_sources", {"id": f.id("fs", "draw26"), "name": "FY2026 Endowment Draw", "type": "endowment_draw", "status": "available",
                                       "holding_entity_id": exf, "amount": 3000000, "received_date": D("2025-07-01")})
    draw27 = w.ins("funding_sources", {"id": f.id("fs", "draw27"), "name": "FY2027 Endowment Draw", "type": "endowment_draw", "status": "available",
                                       "holding_entity_id": exf, "amount": 3200000, "received_date": D("2026-07-01")})
    halegift = w.ins("funding_sources", {"id": f.id("fs", "hale"), "name": "Hale Family Gift for Rural Health", "type": "restricted_gift", "status": "available",
        "provider_id": hale, "holding_entity_id": exf, "amount": 500000, "received_date": D("2026-03-15"),
        "restrictions": "Rural primary care in Colorado, Nebraska and Kansas, committed by June 2028."})
    budgets = {}
    for prog, pname, fy, src, amt in [(health, "Health Access", 2025, draw25, 1100000), (health, "Health Access", 2026, draw26, 1200000),
                                      (health, "Health Access", 2027, draw27, 1300000), (climate, "Climate Resilience", 2025, draw25, 700000),
                                      (climate, "Climate Resilience", 2026, draw26, 800000), (climate, "Climate Resilience", 2027, draw27, 900000),
                                      (fellows, "Fellowships", 2026, draw26, 300000), (fellows, "Fellowships", 2027, draw27, 300000),
                                      (giving, "Employee Giving", 2026, draw26, 100000), (giving, "Employee Giving", 2027, draw27, 120000)]:
        budgets[(prog, fy)] = w.ins("budgets", {"id": f.id("budget", f"{pname}:{fy}"), "name": f"{pname} FY{fy}", "strategic_area_id": prog, "fiscal_year": fy,
                                                "funding_source_id": src, "budget_amount": amt, "status": "approved"})
    hale_budget = w.ins("budgets", {"id": f.id("budget", "health:2026:hale"), "name": "Health Access FY2026 (Hale gift)", "strategic_area_id": health, "fiscal_year": 2026,
                                    "funding_source_id": halegift, "budget_amount": 500000, "status": "approved"})
    for applies, match, gl, fund, dept in [("strategic_area", "Health Access", "7100", "Unrestricted", "Health"), ("strategic_area", "Climate Resilience", "7100", "Unrestricted", "Climate"),
                                           ("funding_source", "Hale Family Gift for Rural Health", "7100", "Hale Restricted", "Health"),
                                           ("disbursement_type", "loan", "1450", "Unrestricted", "Finance")]:
        w.ins("finance_mapping", {"applies_to": applies, "match_value": match, "gl_account": gl, "fund": fund, "department": dept})

    w.comment("The showcase grant: Riverbend Health Clinic, walked through every stage")
    rhc = f.org("rhc", "Riverbend Health Clinic", "nonprofit", "Salida", "CO", ein="00-1234567", subsection="031", foundation="15", ntee="E32", ruling=2009,
                mission="Primary care for the Upper Arkansas Valley, regardless of ability to pay.", website="https://riverbendhealth.example",
                domains=["riverbendhealth.example"], custom={"leadership_reflects_community": True},
                filings=[(2024, 4200000, 3900000, 2600000, 1800000, None), (2023, 3800000, 3700000, 2300000, 1500000, None)])
    f.classify("pcs_subject", "SE020000", org=rhc, primary=True); f.classify("pcs_population", "PG090000", org=rhc); f.classify("geography", "US-CO", org=rhc)
    dana = f.person("dana", "Dana Lee", "dana.lee@riverbendhealth.example", rhc, "employee", "Executive Director", personas=["Executive Director"])
    raj = f.person("raj", "Raj Patel", "raj@riverbendhealth.example", rhc, "employee", "Finance Manager")
    f.role(raj, "finance_contact", org=rhc)
    w.ins("contact_relationships", {"from_contact_id": dana, "to_contact_id": trustee, "relationship": "introduced_by"})
    dana_user = f.user("dana", "Dana Lee", dana, provider="email_link", roles=[], last=D("2026-11-20"))
    mountain = f.org("mountain", "Mountain Fund", "foundation", "Golden", "CO", ein="00-9000033", subsection="031", foundation="04", ntee="T20", ruling=2011)
    w.as_user(f.id("user", "sam"), "Sam Ortiz")
    gr = f.engagement("rhc-2026", "Second clinic in Chaffee County", org=rhc, round_=round26, initiative=rural, grant_type="project", source="application_program",
                      purpose="Open and staff a second clinic in Buena Vista so families no longer drive an hour for primary care.",
                      start=D("2026-07-01"), end=D("2029-06-30"), custom={"rural_designation": "Frontier"})
    w.ins("user_access_roles", {"user_id": dana_user, "access_role": "grantee", "engagement_id": gr})
    f.role(dana, "primary_contact", engagement=gr, primary=True); f.role(dana, "signatory", engagement=gr); f.role(staff["sam"], "relationship_owner", engagement=gr, primary=True)
    f.role(trustee, "referrer", engagement=gr)
    loi = f.form("rhc-loi", gr, "letter_of_inquiry", "rural-clinics-loi", D("2026-02-10"), dana, {"summary": "A second clinic in Buena Vista.", "need": "Nearest care is 58 minutes away."})
    f.form("rhc-app", gr, "application", "rural-clinics-application", D("2026-03-20"), dana, {"summary": "Second clinic, three years.", "need": "4,000 visits a year unmet."})
    bl = {}
    for i, (cat, req, appr, y) in enumerate([("personnel", 120000, 110000, 1), ("equipment", 60000, 50000, 1), ("personnel", 100000, 100000, 2), ("personnel", 50000, 40000, 3)]):
        bl[i] = f.budget_line(f"rhc-{i}", gr, cat, req, appr, D(f"{2025 + y}-07-01"), D(f"{2026 + y}-06-30"), cost_share=20000 if cat == "personnel" else None,
                              why="Nurse practitioner and front desk" if cat == "personnel" else "Exam rooms and point-of-care lab")
    f.activity("rhc-confirm", "We received your application", "message", [("contact", dana, "recipient"), ("engagement", gr)], date=D("2026-03-20"),
               status="delivered", channel="email", template="application-received", source="automation")
    f.stage(gr, "under_review")
    f.review("rhc:eligibility", gr, "eligibility_screen", "program_lead", staff["sam"], "eligible", D("2026-04-01"), D("2026-04-02"))
    for step, out in [("tax_status", "clear"), ("sanctions", "clear"), ("financial", "clear")]:
        f.review(f"rhc:{step}", gr, "diligence_check", step, staff["lena"], out, D("2026-04-03"), D("2026-04-08"))
    f.role(reviewers["liu"], "conflict_of_interest", org=rhc, notes="Served on Riverbend's advisory council until 2025.")
    f.review("rhc:patel", gr, "expert_review", None, reviewers["patel"], "recommend", D("2026-04-10"), D("2026-05-02"), amount=300000, round_=1,
             summary="Strong need, credible team, sensible staffing plan.", scores={"fit": 5, "feasibility": 4, "team": 5, "impact": 4, "budget": 4})
    f.review("rhc:hart", gr, "expert_review", None, reviewers["hart"], "recommend_with_changes", D("2026-04-10"), D("2026-05-05"), amount=280000, round_=1,
             summary="Trim equipment; phase year 3.", scores={"fit": 4, "feasibility": 4, "team": 4, "impact": 4, "budget": 3})
    f.review("rhc:liu", gr, "expert_review", None, reviewers["liu"], "recused", D("2026-04-10"), D("2026-04-11"), round_=1, summary="Declared a conflict.")
    for k in ["patel", "hart", "liu"]:
        f.activity(f"rhc-assign-{k}", "You have a new application to review", "message", [("contact", reviewers[k], "recipient"), ("review", f.id("review", f"rhc:{k}"))],
                   date=D("2026-04-10"), status="delivered", channel="email", template="review-assigned", source="automation")
    f.stage(gr, "decision_pending")
    docket = f.activity("board-2026-06", "Board meeting, 15 June 2026", "docket", [("contact", trustee, "attendee"), ("contact", staff["maya"], "attendee")], date=D("2026-06-15"))
    w.as_user(f.id("user", "maya"), "Maya Okafor")
    appr = f.review("rhc:board", gr, "approval", "board", trustee, "approved_with_conditions", D("2026-06-01"), D("2026-06-15"), amount=300000,
                    summary="Approved for $300,000 over three years: the highest-need county in the round and a proven operator.",
                    conditions="Year 3 funding depends on the second clinic opening by March 2027.")
    w.ins("activity_links", {"activity_id": docket, "review_id": appr})
    f.stage(gr, "approved")
    ga = f.agreement("rhc-2026-ga", "Riverbend Health Clinic grant agreement", eid=gr, our=exf, effective=D("2026-07-01"), executed=D("2026-06-28"), expires=D("2029-06-30"),
                     terms="$300,000 over three years; annual reports; year 3 contingent on clinic opening.")
    f.document("rhc-ga-signed", "Riverbend grant agreement, signed", "agreement", [("agreement", ga), ("engagement", gr)], date=D("2026-06-28"), source="e_signature")
    f.document("rhc-audit-2025", "Riverbend FY2025 audited financial statements", "audit", [("organization", rhc), ("engagement", gr)], date=D("2025-11-30"),
               received=D("2026-03-20"), expires=D("2026-12-31"))
    f.document("rhc-insurance", "Riverbend certificate of insurance", "insurance_certificate", [("organization", rhc)], date=D("2025-12-15"), expires=D("2026-12-15"))
    p1 = f.payment("rhc-p1", gr, 100000, D("2026-07-15"), payer=exf, name="Riverbend year 1")
    p2 = f.payment("rhc-p2", gr, 100000, D("2027-07-15"), payer=exf, name="Riverbend year 2")
    p3 = f.payment("rhc-p3", gr, 100000, D("2028-07-15"), payer=exf, name="Riverbend year 3")
    f.allocate(gr, budgets[(health, 2026)], 200000); f.allocate(gr, hale_budget, 100000)
    f.allocate_payment(p1, budgets[(health, 2027)], 100000)
    w.ins("engagement_parties", {"engagement_id": gr, "organization_id": mountain, "party_role": "co_funder", "amount": 100000, "notes": "Mountain Fund funds clinic equipment."})
    f.stage(gr, "active")
    w.as_user(f.id("user", "tom"), "Tom Reyes")
    w.upd("disbursements", p1, status="approved"); w.upd("disbursements", p1, status="paid", paid_date=D("2026-07-16"), external_reference="qbo:bill:88231")
    f.activity("rhc-paid", "Your payment is on its way", "message", [("contact", dana, "recipient"), ("disbursement", p1)], date=D("2026-07-16"),
               status="delivered", channel="email", template="payment-sent", source="automation")
    y1 = f.report("rhc-y1", gr, "annual", D("2026-07-01"), D("2027-06-30"), D("2027-07-31"), releases=p2)
    f.report("rhc-y2", gr, "annual", D("2027-07-01"), D("2028-06-30"), D("2028-07-31"), releases=p3)
    f.report("rhc-final", gr, "final", D("2028-07-01"), D("2029-06-30"), D("2029-07-31"))
    f.milestone("rhc-m1", gr, "Second clinic open in Buena Vista", target_date=D("2027-03-31"), releases=p3, criteria="Clinic seeing patients five days a week.")
    f.milestone("rhc-m2", gr, "Patient visits at the new clinic", "indicator", D("2028-06-30"), 0, 4000, "visits a year", "increase", order=2)
    w.as_user(f.id("user", "sam"), "Sam Ortiz")
    f.activity("rhc-visit", "Site visit to the Buena Vista build-out", "site_visit", [("contact", dana, "attendee"), ("contact", staff["sam"], "attendee"),
               ("organization", rhc), ("engagement", gr)], date=D("2026-10-14"), summary="Walls up; equipment ordered; opening on track for February.")
    f.activity("rhc-task", "Confirm the clinic's opening date with Dana", "task", [("engagement", gr), ("contact", dana, "about")], due=D("2026-12-15"),
               status="to_do", assigned=staff["sam"])
    f.activity("rhc-portal", "Question about year 1 report template", "message", [("contact", dana, "sender"), ("contact", staff["lena"], "recipient"),
               ("engagement", gr)], date=D("2026-11-18"), status="delivered", channel="portal", source="portal", summary="Can we report visits by month?")
    f.activity("rhc-reminder", "Your report is due in two weeks", "message", [("contact", dana, "recipient"), ("report", y1)], due=D("2027-07-17"),
               status="scheduled", channel="email", template="report-due", source="automation")
    f.activity("rhc-email", "Re: equipment delivery dates", "email", [("contact", dana, "sender"), ("contact", staff["sam"], "recipient"), ("engagement", gr)],
               date=D("2026-11-03"), source="email_capture", summary="Exam tables arrive 12 January.")
    f.classify("pcs_subject", "SE020000", engagement=gr, primary=True, share=70); f.classify("pcs_subject", "SE130000", engagement=gr, share=30)
    f.classify("pcs_population", "PG090000", engagement=gr, primary=True); f.classify("geography", "US-CO", engagement=gr, primary=True)
    f.classify("sdg", "3", engagement=gr, primary=True); f.classify("location_scope", "GLS060", engagement=gr)
    w.ins("identifiers", {"engagement_id": gr, "scheme": "360G", "value": "360G-exf-EXF-00100", "is_primary": True})

    f.backdate(gr, {"idea": D("2026-02-10"), "under_review": D("2026-03-31"), "decision_pending": D("2026-05-10"), "approved": D("2026-06-15"), "active": D("2026-07-01")})

    w.comment("A grant from the same round that was declined")
    delta = f.org("delta", "Delta Clinic Network", "nonprofit", "Clarksdale", "MS", ein="00-2345678", subsection="031", foundation="15", ntee="E32", ruling=2014)
    w.as_user(f.id("user", "sam"), "Sam Ortiz")
    dg = f.engagement("delta-2026", "Mobile clinic for the Delta", org=delta, round_=round26, grant_type="project", source="application_program")
    f.budget_line("delta-0", dg, "equipment", 250000)
    f.form("delta-app", dg, "application", "rural-clinics-application", D("2026-03-28"), None, {"summary": "A mobile clinic van."})
    f.stage(dg, "under_review")
    f.review("delta:eligibility", dg, "eligibility_screen", "program_lead", staff["sam"], "eligible", D("2026-04-01"), D("2026-04-02"))
    f.review("delta:patel", dg, "expert_review", None, reviewers["patel"], "do_not_recommend", D("2026-04-10"), D("2026-05-01"), round_=1,
             summary="Operating costs after year 1 are unfunded.", scores={"fit": 3, "feasibility": 2, "team": 3, "impact": 3, "budget": 2})
    w.upd("engagements", dg, stage="declined", close_reason="capacity")
    f.backdate(dg, {"idea": D("2026-03-28"), "under_review": D("2026-03-31"), "declined": D("2026-05-20")})

    w.comment("Second grant in the round, active")
    hpc = f.org("hpc", "High Plains Community Health", "nonprofit", "Ogallala", "NE", ein="00-3456789", subsection="031", foundation="15", ntee="E32", ruling=2001,
                filings=[(2024, 6100000, 5900000, 3900000, 2200000, None)])
    hpc_dir = f.person("ana", "Ana Ruiz", "ana@highplainshealth.example", hpc, "employee", "Chief Executive")
    hg = f.simple_grant("hpc-2026", hpc, "Telehealth for Keith County", health, 150000, D("2026-06-15"), 2, budgets, staff["sam"], trustee, exf, contact=hpc_dir,
                        grant_type="project", source="application_program", subject="SE020000", population="PG090000", place="US-NE", initiative=rural)
    w.upd("engagements", hg, application_program_id=round26)

    w.comment("Fiscal sponsorship")
    commonfield = f.org("commonfield", "Commonfield Fiscal Partners", "nonprofit", "Denver", "CO", ein="00-4567890", subsection="031", foundation="16", ntee="T50", ruling=1995)
    vyp = f.org("vyp", "Valley Youth Project", "fiscally_sponsored_project", "Alamosa", "CO", checks=False)
    w.ins("organization_relationships", {"from_organization_id": commonfield, "to_organization_id": vyp, "relationship": "fiscally_sponsors", "start_date": D("2022-01-01")})
    vg = f.simple_grant("vyp-2026", vyp, "Valley Youth Project general support", health, 60000, D("2025-12-10"), 2, budgets, staff["sam"], staff["maya"], exf,
                        subject="SS050000", population="PA010000", place="US-CO")
    w.ins("engagement_parties", {"engagement_id": vg, "organization_id": commonfield, "party_role": "fiscal_sponsor"})

    w.comment("International: a UK charity paid in pounds after an equivalency determination")
    gct = f.org("gct", "Green Corridor Trust", "nonprofit", "Bristol", None, "GB", other_ids=[("GB-CHC", "1187654")], checks=False,
                mission="Restores river corridors in South West England for flood resilience.")
    gg = f.engagement("gct-2026", "River restoration for flood resilience", org=gct, program=climate, grant_type="project", source="invited", stage="active",
                      start=D("2026-04-01"), end=D("2028-03-31"), currency="GBP", compliance="equivalency_determination")
    f.budget_line("gct-0", gg, "other_direct", 160000, 160000, D("2026-04-01"), D("2028-03-31"))
    f.review("gct:ed", gg, "diligence_check", "equivalency_determination", staff["lena"], "clear", D("2026-01-10"), D("2026-02-20"),
             summary="Equivalency determination by a qualified preparer: equivalent to a 501(c)(3) public charity.")
    f.review("gct:approval", gg, "approval", "executive", staff["maya"], "approved", D("2026-03-01"), D("2026-03-10"), amount=160000)
    f.agreement("gct-ga", "Green Corridor Trust grant agreement", eid=gg, our=exf, effective=D("2026-04-01"), executed=D("2026-03-25"))
    gp1 = f.payment("gct-p1", gg, 80000, D("2026-04-15"), "paid", D("2026-04-17"), method="wire", payer=exf, original=63200, name="Green Corridor year 1")
    f.payment("gct-p2", gg, 80000, D("2027-04-15"), payer=exf, original=63200, name="Green Corridor year 2")
    f.allocate(gg, budgets[(climate, 2026)], 160000); f.allocate_payment(gp1, budgets[(climate, 2026)], 80000)
    f.classify("pcs_subject", "SC020000", engagement=gg, primary=True); f.classify("geography", "GB", engagement=gg)

    w.comment("A completed grant and its renewal, with accepted reports, results and budget versus actual")
    cra = f.org("cra", "Coastal Resilience Alliance", "nonprofit", "Houma", "LA", ein="00-5678901", subsection="031", foundation="16", ntee="C01", ruling=2012,
                filings=[(2024, 2700000, 2500000, 1400000, 900000, None)])
    cra_dir = f.person("jo", "Jo Thibodeaux", "jo@coastalresilience.example", cra, "employee", "Executive Director")
    old = f.engagement("cra-2024", "Community flood readiness, phase 1", org=cra, program=climate, grant_type="project", source="invited", stage="complete",
                       start=D("2024-07-01"), end=D("2026-06-30"), close="completed")
    f.role(cra_dir, "primary_contact", engagement=old, primary=True); f.role(staff["priya"], "relationship_owner", engagement=old, primary=True)
    f.role(advisor, "advisor", engagement=old)
    olines = [f.budget_line("cra24-0", old, "personnel", 90000, 90000, D("2024-07-01"), D("2026-06-30")),
              f.budget_line("cra24-1", old, "supplies", 30000, 30000, D("2024-07-01"), D("2026-06-30"))]
    f.review("cra24:approval", old, "approval", "board", trustee, "approved", D("2024-06-01"), D("2024-06-12"), amount=120000)
    f.agreement("cra24-ga", "Coastal Resilience Alliance phase 1 agreement", eid=old, our=exf, effective=D("2024-07-01"), executed=D("2024-06-25"))
    op = [f.payment(f"cra24-p{i}", old, 60000, D(f"{2024 + i - 1}-07-15"), "paid", D(f"{2024 + i - 1}-07-17"), payer=exf, name=f"Coastal phase 1 payment {i}") for i in (1, 2)]
    f.allocate(old, budgets[(climate, 2025)], 120000)
    f.allocate_payment(op[0], budgets[(climate, 2025)], 60000); f.allocate_payment(op[1], budgets[(climate, 2026)], 60000)
    m1 = f.milestone("cra24-m1", old, "Flood plans adopted by 12 parishes", "outcome", D("2026-06-30"), 0, 12, "parishes", "increase")
    r1 = f.report("cra24-y1", old, "interim", D("2024-07-01"), D("2025-06-30"), D("2025-07-31"), "accepted", note="Solid year.")
    r2 = f.report("cra24-final", old, "final", D("2025-07-01"), D("2026-06-30"), D("2026-07-31"), "accepted")
    f.form("cra24-r1", old, "report", "annual-report", D("2025-07-28"), cra_dir, {"summary": "Seven parishes adopted plans."}, report=r1)
    f.form("cra24-r2", old, "report", "annual-report", D("2026-07-30"), cra_dir, {"summary": "All twelve parishes adopted plans."}, report=r2)
    f.result("cra24-r1-ms", "milestone_progress", r1, m1, value=7, unit="parishes", progress="on_track", pct=58)
    f.result("cra24-r2-ms", "milestone_progress", r2, m1, value=12, unit="parishes", progress="complete", pct=100)
    f.result("cra24-r1-exp0", "expenditure", r1, budget_line=olines[0], value=44000, unit="USD")
    f.result("cra24-r2-exp0", "expenditure", r2, budget_line=olines[0], value=46500, unit="USD")
    f.result("cra24-r2-exp1", "expenditure", r2, budget_line=olines[1], value=27400, unit="USD")
    f.result("cra24-r2-out", "output", r2, output_type="curriculum", link="https://coastalresilience.example/flood-plan-toolkit")
    new = f.simple_grant("cra-2026", cra, "Community flood readiness, phase 2", climate, 200000, D("2026-06-15"), 2, budgets, staff["priya"], trustee, exf,
                         contact=cra_dir, grant_type="project", source="renewal", subject="SC020000", population="PG060000", place="US-LA")
    w.ins("engagement_relationships", {"from_engagement_id": new, "to_engagement_id": old, "relationship": "renewal_of"})
    f.classify("pcs_subject", "SJ060000", org=cra, primary=True); f.classify("geography", "US-LA", org=cra)

    w.comment("A payment held back by an overdue report, and an amendment extending the term")
    nu = f.org("nu", "Northfield University", "university", "Northfield", "MN", ein="00-6789012", subsection="032", foundation="11", ntee="B43", ruling=1951,
               other_ids=[("XI-ROR", "05abc1234")])
    pi = f.person("okoro", "Chidi Okoro", "okoro@northfield.example", nu, "employee", "Professor of Hydrology", personas=["Researcher"])
    w.ins("identifiers", {"contact_id": pi, "scheme": "ORCID", "value": "0000-0002-1825-0097", "is_primary": True})
    ng = f.engagement("nu-2025", "Prairie flood forecasting", org=nu, program=climate, grant_type="project", source="invited", stage="active",
                      start=D("2025-07-01"), end=D("2027-06-30"))
    f.role(pi, "principal_investigator", engagement=ng, primary=True); f.role(staff["priya"], "relationship_owner", engagement=ng, primary=True)
    f.budget_line("nu-0", ng, "personnel", 180000, 180000, D("2025-07-01"), D("2027-06-30")); f.budget_line("nu-1", ng, "indirect", 20000, 20000, D("2025-07-01"), D("2027-06-30"))
    f.review("nu:approval", ng, "approval", "executive", staff["maya"], "approved", D("2025-06-01"), D("2025-06-20"), amount=200000)
    nga = f.agreement("nu-ga", "Northfield University grant agreement", eid=ng, our=exf, effective=D("2025-07-01"), executed=D("2025-06-28"), expires=D("2027-06-30"))
    np1 = f.payment("nu-p1", ng, 100000, D("2025-07-15"), "paid", D("2025-07-18"), payer=exf, name="Northfield year 1")
    np2 = f.payment("nu-p2", ng, 100000, D("2026-08-15"), "due", payer=exf, name="Northfield year 2")
    f.allocate(ng, budgets[(climate, 2025)], 200000); f.allocate_payment(np1, budgets[(climate, 2026)], 100000)
    f.report("nu-y1", ng, "annual", D("2025-07-01"), D("2026-06-30"), D("2026-08-31"), "upcoming", releases=np2)
    f.activity("nu-overdue", "Your report is overdue", "message", [("contact", pi, "recipient"), ("report", f.id("report", "nu-y1"))], date=D("2026-09-01"),
               status="delivered", channel="email", template="report-overdue", source="automation")
    amend = f.agreement("nu-amend-1", "Northfield amendment 1: no-cost extension", eid=ng, our=exf, type="amendment", effective=D("2026-10-01"),
                        executed=D("2026-10-05"), supersedes=nga, amendment="timeline", terms="End date moves from 30 June 2027 to 31 December 2027; no new funds.")
    w.upd("engagements", ng, end_date=D("2027-12-31"))

    w.comment("A fellowship to a person")
    nia = f.person("nia", "Nia Thompson", "nia.thompson@scholar.example", personas=["Researcher"], bio="Rural health economist.")
    fg = f.engagement("nia-2026", "Rural health economics fellowship", person=nia, program=fellows, grant_type="project", source="invited", stage="active",
                      start=D("2026-09-01"), end=D("2027-08-31"))
    f.budget_line("nia-0", fg, "participant_support", 50000, 50000, D("2026-09-01"), D("2027-08-31"))
    f.review("nia:approval", fg, "approval", "executive", staff["maya"], "approved", D("2026-07-01"), D("2026-07-20"), amount=50000)
    f.agreement("nia-ga", "Fellowship award letter", eid=fg, our=exf, effective=D("2026-09-01"), executed=D("2026-08-15"))
    fp = f.payment("nia-p1", fg, 25000, D("2026-09-05"), "paid", D("2026-09-06"), payee_contact=nia, payer=exf, name="Fellowship stipend 1")
    f.payment("nia-p2", fg, 25000, D("2027-03-05"), payee_contact=nia, payer=exf, name="Fellowship stipend 2")
    f.allocate(fg, budgets[(fellows, 2027)], 50000); f.allocate_payment(fp, budgets[(fellows, 2027)], 25000)

    w.comment("An employee match")
    sfb = f.org("sfb", "Sunrise Food Bank", "nonprofit", "Amarillo", "TX", ein="00-7890123", subsection="031", foundation="15", ntee="K31", ruling=1987)
    mg = f.engagement("match-lena", "Match: Lena Brooks to Sunrise Food Bank", org=sfb, program=giving, source="employee_match", stage="complete",
                      start=D("2026-02-01"), end=D("2026-02-01"), close="completed", cadence="none")
    f.role(staff["lena"], "matched_employee", engagement=mg)
    f.budget_line("match-lena-0", mg, "general_operating", 1000, 1000)
    f.review("match-lena:approval", mg, "approval", "executive", staff["tom"], "approved", D("2026-01-20"), D("2026-01-22"), amount=1000)
    mp = f.payment("match-lena-p", mg, 1000, D("2026-02-01"), "paid", D("2026-02-02"), payer=exf, name="Employee match")
    f.allocate(mg, budgets[(giving, 2026)], 1000); f.allocate_payment(mp, budgets[(giving, 2026)], 1000)

    w.comment("A program-related investment: a loan out, repayments back")
    cdfi = f.org("cdfi", "Valley Community Loan Fund", "nonprofit", "Pueblo", "CO", ein="00-8901234", subsection="031", foundation="15", ntee="S30", ruling=2003)
    pg = f.engagement("cdfi-2025", "Clinic construction loan pool", org=cdfi, program=health, grant_type="capital", source="invited", stage="active",
                      start=D("2025-09-01"), end=D("2030-08-31"), cadence="annual")
    f.budget_line("cdfi-0", pg, "other_direct", 200000, 200000)
    f.review("cdfi:approval", pg, "approval", "board", trustee, "approved", D("2025-08-01"), D("2025-08-14"), amount=200000)
    f.agreement("cdfi-ga", "Program-related investment loan agreement", eid=pg, our=exf, effective=D("2025-09-01"), executed=D("2025-08-28"), terms="2% over five years.")
    lp = f.payment("cdfi-loan", pg, 200000, D("2025-09-05"), "paid", D("2025-09-05"), type="loan", method="wire", payer=exf, name="Loan disbursement")
    f.payment("cdfi-repay-1", pg, -40000, D("2026-09-05"), "paid", D("2026-09-08"), type="repayment", method="ach", payer=exf, name="Repayment 1")
    f.allocate(pg, budgets[(health, 2026)], 200000); f.allocate_payment(lp, budgets[(health, 2026)], 200000)

    w.comment("In-kind support: donated equipment")
    msc = f.org("msc", "Makerspace Collective", "nonprofit", "Lamar", "CO", ein="00-9012345", subsection="031", foundation="16", ntee="B60", ruling=2018)
    kg = f.engagement("msc-2026", "Donated laptops for adult learners", org=msc, program=health, grant_type="capacity_building", source="inbound", stage="active",
                      start=D("2026-05-01"), end=D("2026-12-31"))
    f.budget_line("msc-0", kg, "equipment", 18000, 18000)
    f.review("msc:approval", kg, "approval", "executive", staff["maya"], "approved", D("2026-04-01"), D("2026-04-10"), amount=18000)
    f.agreement("msc-ga", "In-kind gift letter", eid=kg, our=exf, effective=D("2026-05-01"), executed=D("2026-04-28"))
    f.payment("msc-goods", kg, 18000, D("2026-05-20"), "paid", D("2026-05-22"), type="goods", method="other", payer=exf, estimated=26000, name="40 refurbished laptops")

    w.comment("The open 2027 climate call: applications in flight")
    w.as_user(f.id("user", "priya"), "Priya Nair")
    bwk = f.org("bwk", "Bayou Water Keepers", "nonprofit", "Lafitte", "LA", ein="00-1112223", subsection="031", foundation="15", ntee="C32", ruling=2016)
    b1 = f.engagement("bwk-2027", "Marsh restoration with fishing families", org=bwk, round_=round27, grant_type="project", source="application_program")
    f.budget_line("bwk-0", b1, "personnel", 140000); f.budget_line("bwk-1", b1, "supplies", 40000)
    f.form("bwk-app", b1, "application", "climate-application", D("2026-11-20"), None, {"summary": "Marsh restoration."})
    f.stage(b1, "under_review"); f.backdate(b1, {"idea": D("2026-11-20"), "under_review": D("2026-11-21")})
    f.review("bwk:eligibility", b1, "eligibility_screen", "program_lead", staff["priya"], "eligible", D("2026-11-21"), D("2026-11-22"))
    f.review("bwk:hart", b1, "expert_review", None, reviewers["hart"], None, D("2026-11-23"), due=D("2026-12-20"), round_=1)
    w.ins("user_access_roles", {"user_id": f.user("hart", "Owen Hart", reviewers["hart"], roles=[]), "access_role": "reviewer", "application_program_id": round27})
    msol = f.org("msol", "Mesa Solar Schools", "nonprofit", "Gallup", "NM", ein="00-2223334", subsection="031", foundation="15", ntee="B90", ruling=2019)
    b2 = f.engagement("msol-2027", "Solar cooling centers at rural schools", org=msol, round_=round27, grant_type="capital", source="application_program")
    f.form("msol-loi", b2, "letter_of_inquiry", "climate-application", D("2026-11-12"), None, {"summary": "Cooling centers."})
    f.stage(b2, "invited"); f.backdate(b2, {"idea": D("2026-11-12"), "invited": D("2026-11-14")})
    ghs = f.org("ghs", "Gulf Heat Shelters Network", "nonprofit", "Lake Charles", "LA", ein="00-4441212", subsection="031", foundation="15", ntee="P60", ruling=2015,
                filings=[(2024, 1300000, 1250000, 640000, 410000, None)])
    ghs_ed = f.person("ghs-ed", "Marisol Vega", "marisol@gulfheatshelters.example", ghs, "employee", "Executive Director")
    b5 = f.engagement("ghs-2027", "Cooling centers for heat emergencies", org=ghs, round_=round27, grant_type="project", source="application_program",
                      purpose="Open six cooling centers in churches and schools across Calcasieu Parish, with transport for older residents during heat alerts.",
                      start=D("2027-05-01"), end=D("2029-04-30"))
    f.role(ghs_ed, "primary_contact", engagement=b5, primary=True); f.role(ghs_ed, "signatory", engagement=b5); f.role(staff["priya"], "relationship_owner", engagement=b5, primary=True)
    f.budget_line("ghs-0", b5, "personnel", 90000, None, D("2027-05-01"), D("2029-04-30")); f.budget_line("ghs-1", b5, "equipment", 60000, None, D("2027-05-01"), D("2029-04-30"))
    f.form("ghs-app", b5, "application", "climate-application", D("2026-11-05"), ghs_ed, {"summary": "Six cooling centers with transport.", "need": "Heat deaths among older residents rose three years running."})
    f.stage(b5, "under_review")
    f.review("ghs:eligibility", b5, "eligibility_screen", "program_lead", staff["priya"], "eligible", D("2026-11-06"), D("2026-11-07"))
    for step in ["tax_status", "sanctions", "financial"]:
        f.review(f"ghs:{step}", b5, "diligence_check", step, staff["lena"], "clear", D("2026-11-08"), D("2026-11-12"))
    f.review("ghs:hart", b5, "expert_review", None, reviewers["hart"], "recommend", D("2026-11-10"), D("2026-11-20"), amount=150000, round_=1,
             summary="Clear need, credible partners, realistic budget.", scores={"fit": 5, "feasibility": 4, "team": 4, "impact": 5, "budget": 4})
    f.stage(b5, "decision_pending")
    f.backdate(b5, {"idea": D("2026-11-05"), "under_review": D("2026-11-06"), "decision_pending": D("2026-11-21")})
    f.activity("board-2026-12", "Board meeting, 10 December 2026", "docket", [("contact", trustee, "attendee"), ("contact", staff["maya"], "attendee"), ("engagement", b5)], due=D("2026-12-10"))
    pwc = f.org("pwc", "Prairie Wind Cooperative", "company", "Hays", "KS", checks=False)
    f.engagement("pwc-2027", "Community wind for grain elevators", org=pwc, round_=round27, grant_type="project", source="website")
    hhn = f.org("hhn", "Harbor Heat Network", "nonprofit", "Galveston", "TX", ein="00-3334445", subsection="031", foundation="15", ntee="C20", ruling=2021)
    b4 = f.engagement("hhn-2027", "Heat alerts for dock workers", org=hhn, round_=round27, grant_type="project", source="application_program")
    f.budget_line("hhn-0", b4, "personnel", 90000)
    f.stage(b4, "under_review"); f.stage(b4, "withdrawn"); f.backdate(b4, {"idea": D("2026-11-05"), "under_review": D("2026-11-06"), "withdrawn": D("2026-11-18")}); w.upd("engagements", b4, close_reason="withdrawn_by_applicant")

    w.comment("Findings waiting for a person: a revoked organization, a duplicate, and an unknown sender")
    w.as_user(f.id("user", "svc-checks"), "Charity and Sanctions Checks")
    oma = f.org("oma", "Old Mill Arts Council", "nonprofit", "Trinidad", "CO", ein="00-4445556", subsection="031", foundation="15", ntee="A20", ruling=1990, checks=False)
    f.finding("oma-revoked", "irs_auto_revocation", "exemption_status", "accepted", "Old Mill Arts Council on the IRS auto-revocation list", D("2026-10-01"), org=oma,
              summary="Exemption automatically revoked 15 May 2025 for three years of missed filings.")
    w.as_user(f.id("user", "svc-org-profiles"), "Organization Profiles")
    rbhc = f.org("rbhc", "River Bend Health Clinic Inc", "nonprofit", "Salida", "CO", domains=["riverbendhealth.example"], checks=False)
    f.person("dana-old", "Dana Lee", "dlee@riverbendhealth.example", rbhc, "employee", "Director", source="import")
    f.finding("unknown-sender", "email_capture", "unknown_sender", "pending", "Email from casey@prairiewind.example, not in the CRM", D("2026-11-26"),
              changes={"_create_contact": {"name": "Casey Morgan", "email": "casey@prairiewind.example", "organization_id": pwc}},
              summary="Casey wrote to Priya about the wind application. Accepting adds Casey as a contact at Prairie Wind Cooperative.")
    f.finding("rhc-profile-2026", "propublica", "profile", "pending", "Riverbend 2025 Form 990 available", D("2026-11-25"), org=rhc,
              changes={"mission": "Primary care for the Upper Arkansas Valley and Lake County, regardless of ability to pay.", "ruling_year": 2009},
              summary="The 2025 Form 990 describes a wider service area than the CRM's mission.")

    w.comment("More of the portfolio")
    extra = [("lcc", "Lakeside Community Clinic", "Burlington", "CO", "E32", health, 90000, "2025-06-10", 2, "SE020000", "US-CO"),
             ("scc", "Sandhills Care Collective", "Valentine", "NE", "E32", health, 120000, "2026-06-15", 3, "SE020000", "US-NE"),
             ("kfm", "Kansas Frontier Medicine", "Colby", "KS", "E32", health, 75000, "2025-12-10", 1, "SE020000", "US-KS"),
             ("gcl", "Gulf Coast Lighthouse", "Port Arthur", "TX", "C01", climate, 110000, "2025-06-10", 2, "SC020000", "US-TX"),
             ("mwr", "Mississippi Wetlands Restoration", "Pascagoula", "MS", "C32", climate, 95000, "2026-03-10", 2, "SC030000", "US-MS"),
             ("hpa", "High Plains Aquifer Alliance", "Garden City", "KS", "C32", climate, 130000, "2024-06-12", 2, "SC030000", "US-KS")]
    for key, name, city, st, ntee, prog, amt, appr, yrs, subj, place in extra:
        o = f.org(key, name, "nonprofit", city, st, ein=f"00-55{zlib.crc32(key.encode()) % 100000:05d}", subsection="031", foundation="15", ntee=ntee, ruling=2010)
        c = f.person(f"{key}-ed", f"{name.split()[0]} Director", f"director@{key}.example", o, "employee", "Executive Director")
        f.simple_grant(f"{key}-g", o, f"{name} general support", prog, amt, D(appr), yrs, budgets, staff["sam"] if prog == health else staff["priya"],
                       staff["maya"], exf, contact=c, subject=subj, place=place)

    w.comment("People who sign in to the portal, review and advise")
    w.as_user(None, "Setup")
    f.user("patel", "Amir Patel", reviewers["patel"], provider="email_link", roles=[("reviewer", "application_program_id", round26)], last=D("2026-05-02"))
    f.user("liu", "Grace Liu", reviewers["liu"], provider="email_link", roles=[("reviewer", "application_program_id", round26)], last=D("2026-04-11"))
    f.user("martin", "Jules Martin", advisor, provider="email_link", roles=[("advisor", "engagement_id", new), ("advisor", "engagement_id", old)], last=D("2026-10-02"))
    f.role(advisor, "advisor", engagement=new)
    f.user("jo", "Jo Thibodeaux", cra_dir, provider="email_link", roles=[("grantee", "engagement_id", new), ("grantee", "engagement_id", old)], last=D("2026-11-10"))
    f.user("okoro", "Chidi Okoro", pi, provider="email_link", roles=[("grantee", "engagement_id", ng)], last=D("2026-09-30"))
    lou = f.person("lou", "Lou Arceneaux", "lou@bayouwaterkeepers.example", bwk, "employee", "Director", source="portal")
    f.role(lou, "primary_contact", engagement=b1, primary=True)
    f.user("lou", "Lou Arceneaux", lou, provider="email_link", roles=[("grantee", "engagement_id", b1)], last=D("2026-11-20"))
    f.role(staff["priya"], "relationship_owner", engagement=b1, primary=True)
    f.finalize()
    return w
