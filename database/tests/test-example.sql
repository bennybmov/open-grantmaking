-- Example Foundation: derived figures and every rule. Runs in a transaction and rolls back.
begin;
set search_path = crm, public;
\set QUIET on

do $$
declare n numeric; t text; d date; gr uuid; nu_p2 uuid; ga uuid; form uuid; rhc uuid; dana uuid; maya uuid; sam uuid; bud uuid; clim27 uuid; p1 uuid;

begin
  select id into gr from engagements where grant_code = 'EXF-00100';
  select id into rhc from organizations where name = 'Riverbend Health Clinic';
  select id into dana from contacts where name = 'Dana Lee';
  select id into maya from users where name = 'Maya Okafor';
  select id into sam from users where name = 'Sam Ortiz';

  -- ---------- derived: insight from connecting the objects ----------
  select requested_amount into n from engagement_summary where id = gr;  assert n = 330000, 'requested = sum of budget lines, got ' || n;
  select committed_amount into n from engagement_summary where id = gr;  assert n = 300000, 'committed = sum of payments';
  select paid_amount into n from engagement_summary where id = gr;       assert n = 100000, 'paid = paid payments';
  select approved_date into d from engagement_summary where id = gr;     assert d = '2026-06-15', 'approved date comes from the approving review';
  select approved_fiscal_year into n from engagement_summary where id = gr; assert n = 2026, 'July fiscal year: June 2026 is FY2026';
  select submitted_date into d from engagement_summary where id = gr;    assert d = '2026-03-20', 'submitted date comes from the application';
  select decision_rationale into t from engagement_summary where id = gr; assert t like 'Approved for $300,000%', 'rationale comes from the approving review';
  select next_step into t from engagement_summary where id = gr;         assert t like 'Confirm the clinic%', 'next step is the earliest open task';
  select owners into t from engagement_summary where id = gr;            assert t = 'Sam Ortiz', 'owners come from roles';
  select count(*) into n from stage_history where engagement_id = gr;    assert n = 5, 'five stages walked, got ' || n;
  select changed_by into t from stage_history where engagement_id = gr and stage_value = 'approved'; assert t = 'Maya Okafor', 'the audit log names the approver';
  select closed_date into d from engagement_summary where grant_code = 'EXF-00101'; assert d = '2026-05-20', 'closed date comes from stage history';
  select instrument into t from engagement_summary where grant_code = 'EXF-00108'; assert t = 'Fellowship or Scholarship', 'a person recipient is a fellowship';
  select instrument into t from engagement_summary where grant_code = 'EXF-00110'; assert t = 'Program-Related Investment', 'a loan disbursement is a PRI';
  select committed_amount into n from engagement_summary where grant_code = 'EXF-00110'; assert n = 200000, 'a repayment does not reduce the commitment';
  select repaid_amount into n from engagement_summary where grant_code = 'EXF-00110'; assert n = 40000, 'repaid comes from repayment rows';
  select instrument into t from engagement_summary where grant_code = 'EXF-00109'; assert t = 'Employee Match', 'the source makes it an employee match';
  select in_kind_estimated_value into n from engagement_summary where grant_code = 'EXF-00111'; assert n = 26000, 'in-kind value is reported apart from cost';
  select reports_overdue into n from engagement_summary where grant_code = 'EXF-00107'; assert n = 1, 'Northfield report is overdue';
  select end_date into d from engagements where grant_code = 'EXF-00107'; assert d = '2027-12-31', 'the timeline amendment moved the end date';

  select tax_status into t from organization_summary where name = 'Riverbend Health Clinic'; assert t = 'Public Charity', 'tax status from IRS codes';
  select tax_status into t from organization_summary where name = 'Hale Family Foundation'; assert t = 'Private Foundation', 'foundation code 04';
  select tax_status into t from organization_summary where name = 'Old Mill Arts Council'; assert t = 'Revoked', 'revocation finding wins';
  select tax_status into t from organization_summary where name = 'Green Corridor Trust'; assert t = 'Foreign Equivalent', 'equivalency determination';
  select tax_status into t from organization_summary where name = 'Valley Youth Project'; assert t = 'Fiscally Sponsored', 'fiscal sponsorship';
  select tax_status_verified_date into d from organization_summary where name = 'Riverbend Health Clinic'; assert d = '2026-10-01', 'verified date from findings';
  select relationship into t from organization_summary where name = 'Delta Clinic Network'; assert t = 'Declined', 'org relationship from engagements';
  select relationship into t from organization_summary where name = 'Coastal Resilience Alliance'; assert t = 'Current Grantee', 'current beats past';
  select ein into t from organization_summary where name = 'Riverbend Health Clinic'; assert t = '00-1234567', 'EIN from identifiers';
  select relationship into t from contact_summary where name = 'Maria Chen'; assert t = 'Board', 'board member of an own entity';
  select relationship into t from contact_summary where name = 'Maya Okafor'; assert t = 'Staff', 'employee of an own entity';
  select title into t from contact_summary where name = 'Dana Lee'; assert t = 'Executive Director', 'title from the employee role';

  select committed_amount into n from budget_summary where name = 'Health Access FY2026 (Hale gift)'; assert n = 100000, 'restricted gift share on commitment basis';
  select committed_amount into n from funding_source_summary where name = 'Hale Family Gift for Rural Health'; assert n = 100000, 'restricted gift committed';
  select paid_amount into n from budget_summary where name = 'Health Access FY2027'; assert n >= 100000, 'year 1 payment lands in FY2027 on payment basis';
  select actual_amount into n from budget_vs_actual where grant_code = 'EXF-00105' and category = 'Personnel'; assert n = 90500, 'actuals from accepted expenditure results, got ' || n;
  select is_achieved::int into n from milestone_progress where name = 'Flood plans adopted by 12 parishes'; assert n = 1, 'milestone achieved from latest accepted result';
  select latest_value into n from milestone_progress where name = 'Flood plans adopted by 12 parishes'; assert n = 12, 'progress is the latest accepted result';
  select status into t from milestone_progress where name = 'Second clinic open in Buena Vista'; assert t = 'Active', 'not superseded';
  select total_score into n from review_facts where name = 'Patel' and grant_code = 'EXF-00100'; assert n = 22, 'total score from review scores';
  select docket into t from review_facts where name = 'Board' and grant_code = 'EXF-00100'; assert t like 'Board meeting%', 'docket from activity links';
  select versions into n from report_tracker where name = 'cra24-final'; assert n = 1, 'report versions from form responses';
  select sum(share_of_committed_amount) into n from classification_facts where grant_code = 'EXF-00100' and scheme = 'pcs_subject'; assert n = 300000, 'shares split the money';
  select coded_on into t from classification_facts where grant_code = 'EXF-00102' and scheme = 'pcs_subject' limit 1; assert t = 'Engagement', 'own codes used';
  select count(*) into n from classification_facts where grant_code = 'EXF-00104' and scheme = 'pcs_population'; assert n = 0, 'no population codes anywhere';
  select count(*) into n from relationship_graph where relationship = 'Fiscally Sponsors'; assert n = 1, 'fiscal sponsorship in the graph';
  select limited_to_application_program into t from user_access where name = 'Owen Hart' and access_role = 'reviewer'; assert t = 'Climate Resilience 2027 Open Call', 'reviewer limited to one round';
  select count(*) into n from activities a join activity_links l on l.activity_id = a.id where a.type = 'message' and l.contact_id = dana and l.party_role = 'recipient';
  assert n >= 3, 'automated and portal messages are activities';
  select to_code into t from term_mapping where from_scheme = 'list:engagements.grant_type' and from_code = 'general_operating'; assert t = 'UA000000', 'grant type maps to Candid';

  -- ---------- rules: each must refuse ----------
  perform set_config('app.user_id', sam::text, true);
  begin update engagements set stage = 'complete' where grant_code = 'EXF-00112'; raise exception 'FAIL: stage jumped'; exception when check_violation then null; end;
  begin update engagements set stage = 'decision_pending' where grant_code = 'EXF-00112'; raise exception 'FAIL: moved with reviews outstanding'; exception when check_violation then null; end;
  update reviews set completed_date = '2026-11-25', outcome = 'recommend' where name = 'Hart' and engagement_id = (select id from engagements where grant_code = 'EXF-00112');
  begin update engagements set stage = 'decision_pending' where grant_code = 'EXF-00112'; raise exception 'FAIL: moved without diligence'; exception when check_violation then null; end;
  insert into reviews (name, engagement_id, type, step, outcome, requested_date, completed_date) select 'Tax', id, 'diligence_check', 'tax_status', 'clear', '2026-11-25', '2026-11-26' from engagements where grant_code = 'EXF-00112';
  update engagements set stage = 'decision_pending' where grant_code = 'EXF-00112';
  insert into reviews (name, engagement_id, type, step, outcome, requested_date, completed_date) select 'Board', id, 'approval', 'board', 'approved', '2026-11-27', '2026-11-28' from engagements where grant_code = 'EXF-00112';
  begin update engagements set stage = 'approved' where grant_code = 'EXF-00112'; raise exception 'FAIL: program staff approved a grant'; exception when insufficient_privilege then null; end;
  perform set_config('app.user_id', maya::text, true);
  update engagements set stage = 'approved' where grant_code = 'EXF-00112';
  begin update engagements set stage = 'active' where grant_code = 'EXF-00112'; raise exception 'FAIL: active without agreement'; exception when check_violation then null; end;

  select id into nu_p2 from disbursements where name = 'Northfield year 2';
  begin update disbursements set status = 'paid' where id = nu_p2; raise exception 'FAIL: paid before report accepted'; exception when check_violation then null; end;
  update reports set status = 'accepted' where name = 'nu-y1';
  update disbursements set status = 'paid', paid_date = '2026-11-29' where id = nu_p2;
  select id into p1 from disbursements where name = 'Riverbend year 3';
  begin update disbursements set status = 'approved' where id = p1; raise exception 'FAIL: paid before milestone achieved'; exception when check_violation then null; end;

  select id into ga from agreements where name = 'Riverbend Health Clinic grant agreement';
  begin update agreements set key_terms = 'changed' where id = ga; raise exception 'FAIL: executed agreement edited'; exception when check_violation then null; end;
  select id into form from form_responses where external_key = 'form:rhc-app';
  begin update form_responses set answers = '{"summary":"changed"}' where id = form; raise exception 'FAIL: submitted form edited'; exception when check_violation then null; end;
  begin update engagements set grant_code = 'EXF-99999' where id = gr; raise exception 'FAIL: grant code changed'; exception when check_violation then null; end;
  begin insert into activities (name, type, activity_date, due_date) values ('x', 'call', '2026-11-01', '2026-12-01'); raise exception 'FAIL: two dates'; exception when check_violation then null; end;
  begin insert into activities (name, type) values ('x', 'call'); raise exception 'FAIL: no date'; exception when check_violation then null; end;
  begin insert into engagements (project_title, strategic_area_id, organization_id, recipient_contact_id) select 'x', strategic_area_id, rhc, dana from engagements where id = gr;
    raise exception 'FAIL: two recipients'; exception when check_violation then null; end;
  begin insert into engagements (project_title, strategic_area_id, organization_id, stage) select 'x', strategic_area_id, rhc, 'made_up' from engagements where id = gr;
    raise exception 'FAIL: unknown stage'; exception when check_violation then null; end;
  begin update organizations set irs_ntee_code = 'ZZ9' where id = rhc; raise exception 'FAIL: unknown NTEE code'; exception when check_violation then null; end;
  begin update organizations set custom = '{"favorite_color": "blue"}' where id = rhc; raise exception 'FAIL: undefined custom field'; exception when check_violation then null; end;
  begin update engagements set custom = '{"rural_designation": "Urban"}' where id = gr; raise exception 'FAIL: bad custom choice'; exception when check_violation then null; end;
  begin insert into engagements (project_title, strategic_area_id, organization_id, application_program_id)
    select 'x', (select id from strategic_areas where name = 'Climate Resilience'), rhc, (select id from application_programs where name = 'Rural Clinics 2026 Open Call');
    raise exception 'FAIL: program differs from round'; exception when check_violation then null; end;
  begin insert into review_scores (review_id, criterion, score) select id, 'fit', 3 from reviews where name = 'Board' and engagement_id = gr;
    raise exception 'FAIL: score on an approval'; exception when check_violation then null; end;
  begin insert into users (name, contact_id, kind, status, sign_in_subject) values ('Dana again', dana, 'person', 'active', 'x|dana2');
    raise exception 'FAIL: second open user'; exception when unique_violation then null; end;
  begin insert into identifiers (organization_id, scheme, value) select id, 'US-EIN', '00-1234567' from organizations where name = 'Delta Clinic Network';
    raise exception 'FAIL: one EIN on two organizations'; exception when unique_violation then null; end;
  begin insert into roles (contact_id, organization_id, engagement_id, role) values (dana, rhc, gr, 'advisor'); raise exception 'FAIL: role with two parents'; exception when check_violation then null; end;
  begin
    insert into payment_budget_allocations (disbursement_id, budget_id, amount) select id, (select id from budgets where name = 'Health Access FY2026'), 50000 from disbursements where name = 'Riverbend year 1';
    set constraints all immediate; raise exception 'FAIL: over-allocated payment';
  exception when check_violation then set constraints all deferred; end;
  begin
    insert into payment_budget_allocations (disbursement_id, budget_id, amount) select id, (select id from budgets where name = 'Climate Resilience FY2027'), 1 from disbursements where name = 'Riverbend year 2';
    set constraints all immediate; raise exception 'FAIL: payment charged to an uncommitted program';
  exception when check_violation then set constraints all deferred; end;

  -- ---------- configuration: the suit changes without a schema change ----------
  update option set label = 'Live Grant' where list = 'engagements.stage' and value = 'active';
  select count(*) into n from engagement_summary where stage = 'Live Grant'; assert n > 10, 'renamed stage shows everywhere';
  insert into option (list, value, label, sort_order, anchor) values ('engagements.stage', 'legal_review', 'Legal Review', 5, 'decision_pending');
  insert into transition (list, from_value, to_value) values ('engagements.stage', 'under_review', 'legal_review');
  insert into field_definition (table_name, key, label, type) values ('organizations', 'board_size', 'Board Size', 'number');
  update organizations set custom = custom || '{"board_size": 11}' where id = rhc;
  select count(*) into n from audit_log where actor_user_id = maya; assert n > 0, 'every change names its user';
  raise notice 'Example Foundation: ALL CHECKS PASSED';
end $$;
rollback;
