"""Domain helpers shared by both sample funders. Each writes rows through the model's own objects and links."""
import datetime as dt
from lib import Writer, D

TODAY = D("2026-11-29")

class Funder:
    def __init__(self, key, fy_start):
        self.w = Writer(key); self.fy_start = fy_start
        self.ids = {}
    def id(self, kind, key): return self.w.id(kind, key)
    def fy(self, d):
        if self.fy_start == 1: return d.year
        return d.year + 1 if d.month >= self.fy_start else d.year

    # ---------- identity ----------
    def org(self, key, name, type="nonprofit", city=None, state=None, country="US", ein=None, subsection=None, foundation=None, ntee=None,
            ruling=None, mission=None, website=None, domains=(), own=False, legal=None, custom=None, filings=(), checks=True, other_ids=()):
        oid = self.id("org", key)
        self.w.ins("organizations", {"id": oid, "name": name, "legal_name": legal or name, "type": type, "is_own_entity": own,
            "irs_subsection": subsection, "irs_foundation_code": foundation, "irs_ntee_code": ntee, "ruling_year": ruling, "mission": mission,
            "website": website, "domains": list(domains), "city": city, "state_or_region": state, "country": country,
            "custom": custom or {}, "external_key": f"org:{key}"})
        if ein: self.w.ins("identifiers", {"organization_id": oid, "scheme": "US-EIN", "value": ein, "is_primary": True, "verified_date": D("2026-03-01")})
        for scheme, value in other_ids: self.w.ins("identifiers", {"organization_id": oid, "scheme": scheme, "value": value, "is_primary": not ein})
        for year, rev, exp, assets, net, grants in filings:
            fid = self.w.ins("filings", {"id": self.id("filing", f"{key}:{year}"), "organization_id": oid, "form_type": "990_pf" if foundation == "04" else "990",
                "tax_year": year, "tax_period_end_date": D(f"{year}-12-31"), "total_revenue_amount": rev, "total_expenses_amount": exp,
                "total_assets_amount": assets, "net_assets_amount": net, "grants_paid_amount": grants, "external_key": f"filing:{ein}:{year}"})
        if ein and checks and not own:
            self.finding(key, "propublica", "registry_entry", "accepted", f"ProPublica profile for {name}", D("2026-03-01"), org=oid,
                         changes={"irs_subsection": subsection, "irs_foundation_code": foundation, "irs_ntee_code": ntee})
            self.finding(key + ":pub78", "irs_pub_78", "exemption_status", "informational", f"{name} listed in Publication 78", D("2026-10-01"), org=oid)
            self.finding(key + ":ofac", "ofac", "sanctions_screen", "informational", f"{name}: no sanctions match", D("2026-10-01"), org=oid)
        return oid

    def finding(self, key, source, kind, status, name, fetched, org=None, contact=None, engagement=None, changes=None, confidence=None, summary=None):
        return self.w.ins("findings", {"id": self.id("finding", key), "name": name, "source": source, "kind": kind, "status": status,
            "organization_id": org, "contact_id": contact, "engagement_id": engagement, "fetched_date": fetched, "match_confidence": confidence,
            "summary": summary, "proposed_changes": changes, "external_key": f"finding:{source}:{key}"})

    def person(self, key, name, email=None, org=None, role="employee", title=None, personas=(), phone=None, linkedin=None, bio=None, source="manual", start=None):
        cid = self.id("contact", key)
        first, _, last = name.partition(" ")
        self.w.ins("contacts", {"id": cid, "name": name, "first_name": first, "last_name": last, "email": email, "phone": phone, "linkedin": linkedin,
            "personas": list(personas), "source": source, "bio": bio, "external_key": f"contact:{key}"})
        if org: self.w.ins("roles", {"contact_id": cid, "organization_id": org, "role": role, "title": title, "is_primary": True, "start_date": start})
        return cid

    def role(self, contact, role, org=None, engagement=None, title=None, primary=False, start=None, end=None, notes=None):
        self.w.ins("roles", {"contact_id": contact, "organization_id": org, "engagement_id": engagement, "role": role, "title": title,
                             "is_primary": primary, "start_date": start, "end_date": end, "notes": notes})

    def user(self, key, name, contact=None, kind="person", provider="google", roles=(), status="active", last=None):
        uid = self.id("user", key)
        # provider=None is a real person invited by email: no provider or subject until their first sign-in links them.
        self.w.ins("users", {"id": uid, "name": name, "contact_id": contact, "kind": kind, "identity_provider": provider if kind == "person" else None,
            "sign_in_subject": (f"{provider}|{key}" if provider else None) if kind == "person" else f"service|{key}", "status": status, "last_sign_in_date": last})
        for r in roles:
            if isinstance(r, tuple):
                ar, scope_col, scope = r
                self.w.ins("user_access_roles", {"user_id": uid, "access_role": ar, scope_col: scope})
            else:
                self.w.ins("user_access_roles", {"user_id": uid, "access_role": r})
        return uid

    def classify(self, scheme, code, org=None, engagement=None, program=None, primary=False, share=None, source="staff"):
        self.w.ins("classifications", {"organization_id": org, "engagement_id": engagement, "strategic_area_id": program, "scheme": scheme, "code": code,
                                       "is_primary": primary, "share_percent": share, "source": source})

    # ---------- memory ----------
    def activity(self, key, name, type, links=(), date=None, due=None, status=None, channel=None, template=None, assigned=None, summary=None, source="manual"):
        aid = self.id("activity", key)
        self.w.ins("activities", {"id": aid, "name": name, "type": type, "activity_date": date, "due_date": due, "status": status, "channel": channel,
            "template": template, "assigned_to_id": assigned, "summary": summary, "source": source, "external_key": f"activity:{key}"})
        for kind, target, *party in links:
            row = {"activity_id": aid, f"{kind}_id": target}
            if party: row["party_role"] = party[0]
            self.w.ins("activity_links", row)
        return aid

    def document(self, key, name, type, links=(), status="accepted", date=None, received=None, expires=None, source="portal"):
        did = self.id("document", key)
        self.w.ins("documents", {"id": did, "name": name, "type": type, "status": status, "link": f"https://drive.example.org/{key}",
            "file_hash": f"sha256:{did[:16]}", "document_date": date, "expiration_date": expires, "source": source,
            "external_key": f"doc:{key}"})
        for kind, target in links: self.w.ins("document_links", {"document_id": did, f"{kind}_id": target})
        return did

    # ---------- the grant ----------
    def engagement(self, key, title, org=None, person=None, program=None, initiative=None, round_=None, grant_type="general_operating", source="invited",
                   stage="idea", purpose=None, start=None, end=None, cadence="annual", currency=None, compliance=None, publicity="announced", close=None, custom=None):
        eid = self.id("engagement", key)
        self.w.ins("engagements", {"id": eid, "project_title": title, "purpose": purpose or title, "stage": stage, "organization_id": org,
            "recipient_contact_id": person, "strategic_area_id": program, "initiative_id": initiative, "application_program_id": round_, "grant_type": grant_type,
            "source": source, "compliance_basis": compliance, "publicity": publicity, "currency": currency, "start_date": start, "end_date": end,
            "close_reason": close, "reporting_cadence": cadence, "custom": custom or {}, "external_key": f"engagement:{key}"})
        return eid

    def stage(self, eid, stage): self.w.upd("engagements", eid, stage=stage)

    def backdate(self, eid, stages):
        """Give a walked engagement its real history: each stage change gets the date it actually happened."""
        for stage, when in stages.items():
            self.w.sql(f"update audit_log set at = {self.w.v(when)}::timestamptz + interval '9 hours' where table_name = 'engagements' and row_id = {self.w.v(eid)} "
                       f"and new_row ->> 'stage' = {self.w.v(stage)} and (action = 'INSERT' or old_row ->> 'stage' is distinct from new_row ->> 'stage');")

    def finalize(self):
        """History for records loaded in their final state, as an import writes it: dated from the records themselves."""
        self.w.comment("History for records loaded in their final state")
        self.w.sql("update audit_log a set at = (case when e.stage = 'complete' then e.end_date when e.stage in ('active', 'paused', 'approved') then e.start_date end)::timestamptz "
                   "from engagements e where a.table_name = 'engagements' and a.row_id = e.id and a.action = 'INSERT' and a.new_row ->> 'stage' in ('active', 'complete', 'paused', 'approved') "
                   "and e.start_date is not null and a.at::date = current_date;")
        self.w.sql("update audit_log a set at = (r.due_date - 3)::timestamptz from reports r where a.table_name = 'reports' and a.row_id = r.id and a.action = 'INSERT' and r.status = 'accepted';")
        self.w.sql("select set_config('app.user_id', '', false), set_config('app.actor', '', false);")

    def budget_line(self, key, eid, category, requested, approved=None, start=None, end=None, cost_share=None, why=None):
        return self.w.ins("budget_lines", {"id": self.id("bl", key), "engagement_id": eid, "category": category, "requested_amount": requested,
            "approved_amount": approved, "period_start_date": start, "period_end_date": end, "cost_share_amount": cost_share, "justification": why})

    def form(self, key, eid, purpose, form_key, submitted, by, answers, report=None, version=1, previous=None, status="submitted"):
        return self.w.ins("form_responses", {"id": self.id("form", key), "name": f"{form_key} v{version}", "engagement_id": eid, "report_id": report,
            "purpose": purpose, "form_key": form_key, "form_version": version, "status": status, "submitted_by_id": by,
            "submitted_date": submitted, "answers": answers, "previous_version_id": previous, "external_key": f"form:{key}"})

    def review(self, key, eid, type, step=None, reviewer=None, outcome=None, requested=None, completed=None, due=None, amount=None, summary=None,
               conditions=None, round_=None, scores=None):
        rid = self.id("review", key)
        self.w.ins("reviews", {"id": rid, "name": key.split(":")[-1].replace("-", " ").title(), "engagement_id": eid, "reviewer_id": reviewer, "type": type,
            "step": step, "round": round_, "requested_date": requested, "due_date": due, "completed_date": completed, "outcome": outcome,
            "recommended_amount": amount, "conditions": conditions, "summary": summary, "external_key": f"review:{key}"})
        for crit, s in (scores or {}).items():
            self.w.ins("review_scores", {"review_id": rid, "criterion": crit, "score": s, "max_score": 5})
        return rid

    def agreement(self, key, name, eid=None, org=None, our=None, type="grant_agreement", status="executed", effective=None, executed=None,
                  expires=None, supersedes=None, amendment=None, terms=None):
        return self.w.ins("agreements", {"id": self.id("agreement", key), "name": name, "type": type, "status": status, "engagement_id": eid,
            "organization_id": org, "our_entity_id": our, "effective_date": effective, "executed_date": executed, "expiration_date": expires,
            "supersedes_id": supersedes, "amendment_type": amendment, "key_terms": terms, "source": "e_signature", "external_key": f"agreement:{key}"})

    def payment(self, key, eid, amount, scheduled, status="planned", paid=None, type="cash", method="ach", payee=None, payee_contact=None, payer=None,
                original=None, estimated=None, name=None):
        return self.w.ins("disbursements", {"id": self.id("pay", key), "name": name or key, "engagement_id": eid, "type": type, "status": status,
            "amount": amount, "original_amount": original, "payee_id": payee, "payee_contact_id": payee_contact, "payer_id": payer,
            "scheduled_date": scheduled, "paid_date": paid, "method": method, "estimated_value": estimated,
            "external_reference": f"acct:{key}" if status == "paid" else None})

    def report(self, key, eid, type, start, end, due, status="upcoming", releases=None, note=None):
        return self.w.ins("reports", {"id": self.id("report", key), "name": key, "engagement_id": eid, "type": type, "status": status,
            "period_start_date": start, "period_end_date": end, "due_date": due, "releases_disbursement_id": releases, "staff_review_note": note,
            "external_key": f"report:{key}"})

    def milestone(self, key, eid, name, type="deliverable", target_date=None, baseline=None, target=None, unit=None, direction=None, releases=None,
                  program=None, criteria=None, order=1, supersedes=None):
        return self.w.ins("milestones", {"id": self.id("ms", key), "name": name, "engagement_id": eid, "strategic_area_id": program, "type": type,
            "status": "active", "description": name, "completion_criteria": criteria, "target_date": target_date, "baseline_value": baseline,
            "target_value": target, "unit": unit, "direction": direction, "releases_disbursement_id": releases, "supersedes_id": supersedes,
            "sort_order": order, "external_key": f"milestone:{key}"})

    def result(self, key, type, report=None, milestone=None, budget_line=None, value=None, unit=None, progress=None, pct=None, as_of=None,
               output_type=None, link=None, verification="verified"):
        self.w.ins("results", {"id": self.id("result", key), "name": key, "type": type, "report_id": report, "milestone_id": milestone,
            "budget_line_id": budget_line, "value": value, "unit": unit, "progress": progress, "percent_complete": pct, "as_of_date": as_of,
            "output_type": output_type, "link": link, "source": "grantee_report", "verification": verification})

    def allocate(self, eid, budget, amount): self.w.ins("grant_budget_allocations", {"engagement_id": eid, "budget_id": budget, "amount": amount})
    def allocate_payment(self, pay, budget, amount): self.w.ins("payment_budget_allocations", {"disbursement_id": pay, "budget_id": budget, "amount": amount})

    def simple_grant(self, key, org, title, program, amount, approved, years, budgets, owner, approver, our, contact=None, stage=None,
                     grant_type="general_operating", source="invited", cadence="annual", subject=None, population=None, place=None, initiative=None):
        """A grant that went through the funder's usual path before this data begins: approved, agreed, paid on schedule."""
        start = approved + dt.timedelta(days=16)
        end = dt.date(start.year + years, start.month, 1) - dt.timedelta(days=1)
        if stage is None: stage = "complete" if end < TODAY else "active"
        eid = self.engagement(key, title, org=org, program=program, initiative=initiative, grant_type=grant_type, source=source, stage=stage,
                              start=start, end=end, cadence=cadence)
        self.budget_line(f"{key}:gos", eid, "general_operating" if grant_type == "general_operating" else "other_direct", amount, amount, start, end)
        self.review(f"{key}:approval", eid, "approval", "executive", approver, "approved", approved - dt.timedelta(days=10), approved, amount=amount,
                    summary="Strong partner, clear plan, aligned with the program's thesis.")
        self.agreement(f"{key}:ga", f"{title} grant agreement", eid=eid, our=our, effective=start, executed=start - dt.timedelta(days=5))
        if owner: self.role(owner, "relationship_owner", engagement=eid, primary=True)
        if contact: self.role(contact, "primary_contact", engagement=eid, primary=True)
        each = round(amount / years, 2)
        for y in range(years):
            when = dt.date(start.year + y, start.month, min(start.day, 28))
            paid = when <= TODAY
            pid = self.payment(f"{key}:p{y + 1}", eid, each, when, "paid" if paid else "planned", when + dt.timedelta(days=2) if paid else None,
                               payer=our, name=f"{title} payment {y + 1}")
            b = budgets.get((program, self.fy(when)))
            if b: self.allocate_payment(pid, b, each)
        b = budgets.get((program, self.fy(approved)))
        if b: self.allocate(eid, b, amount)
        for y in range(years):
            ps, pe = dt.date(start.year + y, start.month, 1), dt.date(start.year + y + 1, start.month, 1) - dt.timedelta(days=1)
            due = pe + dt.timedelta(days=30)
            st = "accepted" if due < TODAY else "upcoming"
            self.report(f"{key}:r{y + 1}", eid, "final" if y == years - 1 else "annual", ps, pe, due, st)
        if subject: self.classify("pcs_subject", subject, engagement=eid, primary=True)
        if population: self.classify("pcs_population", population, engagement=eid)
        if place: self.classify("geography", place, engagement=eid)
        return eid
