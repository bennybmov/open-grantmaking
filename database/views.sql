-- ================= derived: insight comes from connecting the objects =================

-- People: staff status, title and employer come from their active Employee role.
create view contact_summary as
select c.id, c.name, c.email,
       exists (select 1 from roles r join organizations o on o.id = r.organization_id
               where r.contact_id = c.id and r.role = 'employee' and o.is_own_entity and (r.end_date is null or r.end_date >= current_date)) as is_staff,
       emp.title, emp.employer,
       case when exists (select 1 from roles r join organizations o on o.id = r.organization_id
                         where r.contact_id = c.id and r.role = 'employee' and o.is_own_entity and (r.end_date is null or r.end_date >= current_date)) then 'Staff'
            when exists (select 1 from roles r join organizations o on o.id = r.organization_id
                         where r.contact_id = c.id and r.role = 'board_member' and o.is_own_entity and (r.end_date is null or r.end_date >= current_date)) then 'Board'
            when exists (select 1 from roles r join engagements e on e.id = r.engagement_id join option so on so.list = 'engagements.stage' and so.value = e.stage
                         where r.contact_id = c.id and r.role in ('primary_contact', 'signatory', 'finance_contact', 'principal_investigator', 'project_contact', 'co_applicant')
                           and so.anchor in ('approved', 'active', 'paused')) or
                 exists (select 1 from engagements e join option so on so.list = 'engagements.stage' and so.value = e.stage
                         where e.recipient_contact_id = c.id and so.anchor in ('approved', 'active', 'paused')) then 'Grantee'
            when exists (select 1 from roles r join engagements e on e.id = r.engagement_id join option so on so.list = 'engagements.stage' and so.value = e.stage
                         where r.contact_id = c.id and r.role in ('primary_contact', 'signatory', 'principal_investigator', 'project_contact', 'co_applicant')
                           and so.anchor in ('pre_award', 'decision_pending')) then 'Applicant'
            when exists (select 1 from reviews v where v.reviewer_id = c.id) or exists (select 1 from roles r where r.contact_id = c.id and r.role = 'advisor') then 'Advisor'
            when exists (select 1 from roles r where r.contact_id = c.id and r.role = 'referrer') then 'Referrer'
            else 'Other' end as relationship,
       (select max(a.activity_date) from activity_links l join activities a on a.id = l.activity_id where l.contact_id = c.id) as last_activity_date
from contacts c
left join lateral (select r.title, o.name as employer from roles r join organizations o on o.id = r.organization_id
                   where r.contact_id = c.id and r.role = 'employee' and (r.end_date is null or r.end_date >= current_date)
                   order by r.is_primary desc, r.start_date desc nulls last limit 1) emp on true;

-- Organizations: tax status from IRS codes and revocation; last verified and screened from Findings.
create view organization_summary as
with eng as (
  select e.organization_id, so.anchor, coalesce(d.committed, 0) as committed, coalesce(d.paid, 0) as paid
  from engagements e join option so on so.list = 'engagements.stage' and so.value = e.stage
  left join lateral (select sum(x.amount) filter (where x.status not in ('canceled', 'failed', 'voided')) as committed,
                            sum(x.amount) filter (where x.status = 'paid') as paid from disbursements x where x.engagement_id = e.id) d on true
  where e.organization_id is not null)
select o.id, o.name, label('organizations.type', o.type) as type, o.is_own_entity,
       case when exists (select 1 from findings f where f.organization_id = o.id and f.source = 'irs_auto_revocation' and f.status in ('accepted', 'informational')) then 'Revoked'
            when o.irs_subsection like '03%' and o.irs_foundation_code in ('02', '03') then 'Private Operating Foundation'
            when o.irs_subsection like '03%' and o.irs_foundation_code = '04' then 'Private Foundation'
            when o.irs_subsection like '03%' and o.irs_foundation_code in ('17', '21', '22', '23', '24') then 'Supporting Organization'
            when o.irs_subsection like '03%' and o.irs_foundation_code = '14' then 'Government Unit'
            when o.irs_subsection like '03%' then 'Public Charity'
            when o.irs_subsection = '011' or o.type = 'government' then 'Government Unit'
            when exists (select 1 from organization_relationships x where x.to_organization_id = o.id and x.relationship = 'fiscally_sponsors'
                         and (x.end_date is null or x.end_date >= current_date)) then 'Fiscally Sponsored'
            when o.irs_subsection is not null then 'Other Exempt'
            when exists (select 1 from engagements e join reviews v on v.engagement_id = e.id
                         where e.organization_id = o.id and v.step = 'equivalency_determination' and v.outcome in ('approved', 'clear')) then 'Foreign Equivalent'
            when o.type = 'company' then 'For-Profit'
            else 'Unknown' end as tax_status,
       term_label('irs_foundation', o.irs_foundation_code) as irs_foundation, o.irs_ntee_code, term_label('ntee', o.irs_ntee_code) as ntee,
       (select max(f.fetched_date) from findings f where f.organization_id = o.id and f.kind = 'exemption_status' and f.status in ('accepted', 'informational')) as tax_status_verified_date,
       (select max(f.fetched_date) from findings f where f.organization_id = o.id and f.kind = 'sanctions_screen' and f.status = 'informational') as sanctions_screened_date,
       (select i.value from identifiers i where i.organization_id = o.id and i.scheme = 'US-EIN' limit 1) as ein,
       o.city, o.state_or_region, o.country,
       case when count(eng.*) filter (where eng.anchor in ('approved', 'active', 'paused')) > 0 then 'Current Grantee'
            when count(eng.*) filter (where eng.anchor = 'complete') > 0 then 'Past Grantee'
            when count(eng.*) filter (where eng.anchor in ('pre_award', 'decision_pending')) > 0 then 'Applicant'
            when count(eng.*) > 0 then 'Declined' else 'None' end as relationship,
       count(eng.*) as engagements, coalesce(sum(eng.committed), 0) as committed_amount, coalesce(sum(eng.paid), 0) as paid_amount,
       lf.tax_year as latest_filing_year, lf.total_revenue_amount as latest_revenue_amount, lf.total_assets_amount as latest_assets_amount
from organizations o
left join eng on eng.organization_id = o.id
left join lateral (select * from filings f where f.organization_id = o.id order by f.tax_year desc limit 1) lf on true
group by o.id, lf.tax_year, lf.total_revenue_amount, lf.total_assets_amount;

-- Budget lines that are current: not superseded by a later line.
create view current_budget_lines as
select b.* from budget_lines b where not exists (select 1 from budget_lines n where n.supersedes_id = b.id);

-- The stage history, read from the audit log.
create view stage_history as
select a.row_id as engagement_id, a.new_row ->> 'grant_code' as grant_code, a.new_row ->> 'stage' as stage_value,
       label('engagements.stage', a.new_row ->> 'stage') as stage, a.at as entered_at, lead(a.at) over w as left_at,
       round((extract(epoch from coalesce(lead(a.at) over w, now()) - a.at) / 86400)::numeric, 1) as days_in_stage,
       coalesce(u.name, a.actor) as changed_by
from audit_log a left join users u on u.id = a.actor_user_id
where a.table_name = 'engagements' and a.action <> 'DELETE' and (a.action = 'INSERT' or a.old_row ->> 'stage' is distinct from a.new_row ->> 'stage')
window w as (partition by a.row_id order by a.at, a.id);

-- Engagements: every summary figure and date derived from the records that own it.
create view engagement_summary as
select e.id, e.grant_code, e.project_title,
       coalesce(o.name, rc.name) as recipient, case when e.organization_id is not null then 'Organization' else 'Individual' end as recipient_type,
       label('engagements.stage', e.stage) as stage, so.anchor as stage_anchor,
       label('engagements.grant_type', e.grant_type) as grant_type, label('engagements.source', e.source) as source,
       label('engagements.compliance_basis', e.compliance_basis) as compliance_basis,
       case when e.recipient_contact_id is not null then 'Fellowship or Scholarship'
            when exists (select 1 from disbursements x where x.engagement_id = e.id and x.type = 'loan') then 'Program-Related Investment'
            when e.source = 'employee_match' then 'Employee Match' else 'Grant' end as instrument,
       p.name as strategic_area, i.name as initiative, fr.name as application_program,
       (select string_agg(po.name, ', ') from engagement_parties ep join organizations po on po.id = ep.organization_id
         where ep.engagement_id = e.id and ep.party_role = 'fiscal_sponsor') as fiscal_sponsor,
       (select string_agg(c.name, ', ' order by c.name) from roles r join contacts c on c.id = r.contact_id
         where r.engagement_id = e.id and r.role = 'relationship_owner' and (r.end_date is null or r.end_date >= current_date)) as owners,
       coalesce(e.currency, setting_value('base_currency') #>> '{}') as currency,
       (select sum(b.requested_amount) from current_budget_lines b where b.engagement_id = e.id) as requested_amount,
       (select sum(b.approved_amount) from current_budget_lines b where b.engagement_id = e.id) as approved_budget_amount,
       coalesce(d.committed, 0) as committed_amount, coalesce(d.paid, 0) as paid_amount, coalesce(d.committed, 0) - coalesce(d.paid, 0) as unpaid_amount,
       coalesce(d.in_kind_value, 0) as in_kind_estimated_value, coalesce(d.repaid, 0) as repaid_amount,
       (select min(f.submitted_date) from form_responses f where f.engagement_id = e.id and f.purpose = 'application' and f.status = 'submitted') as submitted_date,
       ap.completed_date as approved_date, fiscal_year(ap.completed_date) as approved_fiscal_year, ap.summary as decision_rationale, ap.conditions,
       e.start_date, e.end_date,
       (select h.entered_at::date from stage_history h where h.engagement_id = e.id and h.stage_value in ('complete', 'declined', 'withdrawn')
         order by h.entered_at desc limit 1) as closed_date,
       (select h.days_in_stage from stage_history h where h.engagement_id = e.id order by h.entered_at desc limit 1) as days_in_stage,
       label('engagements.close_reason', e.close_reason) as close_reason,
       (select a.name || coalesce(' (due ' || a.due_date || ')', '') from activity_links l join activities a on a.id = l.activity_id
         where l.engagement_id = e.id and a.type = 'task' and a.activity_date is null order by a.due_date nulls last limit 1) as next_step,
       (select min(r.due_date) from reports r where r.engagement_id = e.id and r.status in ('upcoming', 'changes_requested')) as next_report_due,
       (select count(*) from reports r where r.engagement_id = e.id and r.status in ('upcoming', 'changes_requested') and r.due_date < current_date) as reports_overdue
from engagements e
join option so on so.list = 'engagements.stage' and so.value = e.stage
left join organizations o on o.id = e.organization_id
left join contacts rc on rc.id = e.recipient_contact_id
left join strategic_areas p on p.id = e.strategic_area_id
left join strategic_areas i on i.id = e.initiative_id
left join application_programs fr on fr.id = e.application_program_id
left join lateral (select sum(x.amount) filter (where x.status not in ('canceled', 'failed', 'voided') and x.type <> 'repayment') as committed,
                          sum(x.amount) filter (where x.status = 'paid' and x.type <> 'repayment') as paid,
                          -sum(x.amount) filter (where x.status = 'paid' and x.type = 'repayment') as repaid,
                          sum(x.estimated_value) filter (where x.status not in ('canceled', 'failed', 'voided') and x.type in ('goods', 'services', 'use_of_facilities')) as in_kind_value
                   from disbursements x where x.engagement_id = e.id) d on true
left join lateral (select v.completed_date, v.summary, v.conditions from reviews v
                   where v.engagement_id = e.id and v.type = 'approval' and v.outcome in ('approved', 'approved_with_conditions')
                   order by v.completed_date desc nulls last limit 1) ap on true;

create view disbursement_facts as
select d.id, d.name, label('disbursements.type', d.type) as type, label('disbursements.status', d.status) as status,
       d.status not in ('canceled', 'failed', 'voided') and d.type <> 'repayment' as counts_as_committed, d.status = 'paid' and d.type <> 'repayment' as counts_as_paid,
       d.amount, d.original_amount, s.currency, d.estimated_value, d.scheduled_date, d.paid_date,
       fiscal_year(coalesce(d.paid_date, d.scheduled_date)) as fiscal_year, label('disbursements.method', d.method) as method,
       coalesce(py.name, pc.name, (select po.name from engagement_parties ep join organizations po on po.id = ep.organization_id
                                   where ep.engagement_id = d.engagement_id and ep.party_role = 'fiscal_sponsor' limit 1), s.recipient) as payee,
       pr.name as payer,
       (select string_agg(r.name, ', ') from reports r where r.releases_disbursement_id = d.id and r.status not in ('accepted', 'waived')) as waiting_on_reports,
       s.id as engagement_id, s.grant_code, s.recipient, s.stage, s.stage_anchor, s.strategic_area, s.initiative, s.application_program, s.grant_type, s.instrument
from disbursements d
join engagement_summary s on s.id = d.engagement_id
left join organizations py on py.id = d.payee_id
left join contacts pc on pc.id = d.payee_contact_id
left join organizations pr on pr.id = d.payer_id;

create view funding_source_summary as
select f.id, f.name, label('funding_sources.type', f.type) as type, label('funding_sources.status', f.status) as status,
       pv.name as provider, he.name as holding_entity, f.amount,
       coalesce((select sum(b.budget_amount) from budgets b where b.funding_source_id = f.id and b.status = 'approved'), 0) as budgeted_amount,
       coalesce((select sum(g.amount) from grant_budget_allocations g join budgets b on b.id = g.budget_id join engagements e on e.id = g.engagement_id
                 join option so on so.list = 'engagements.stage' and so.value = e.stage
                 where b.funding_source_id = f.id and so.anchor in ('approved', 'active', 'paused', 'complete')), 0) as committed_amount,
       coalesce((select sum(x.amount) from payment_budget_allocations x join budgets b on b.id = x.budget_id join disbursements d on d.id = x.disbursement_id
                 where b.funding_source_id = f.id and d.status = 'paid'), 0) as paid_amount
from funding_sources f left join organizations pv on pv.id = f.provider_id left join organizations he on he.id = f.holding_entity_id;

create view budget_summary as
select b.id, b.name, p.name as strategic_area, b.fiscal_year, fs.name as funding_source, he.name as paying_entity,
       label('budgets.status', b.status) as status, b.budget_amount,
       coalesce(g.committed, 0) as committed_amount, coalesce(g.pipeline, 0) as pipeline_amount, b.budget_amount - coalesce(g.committed, 0) as remaining_amount,
       coalesce(pa.paid, 0) as paid_amount, coalesce(pa.scheduled, 0) as scheduled_amount
from budgets b
join strategic_areas p on p.id = b.strategic_area_id
left join funding_sources fs on fs.id = b.funding_source_id
left join organizations he on he.id = fs.holding_entity_id
left join lateral (select sum(ga.amount) filter (where so.anchor in ('approved', 'active', 'paused', 'complete')) as committed,
                          sum(ga.amount) filter (where so.anchor in ('pre_award', 'decision_pending')) as pipeline
                   from grant_budget_allocations ga join engagements e on e.id = ga.engagement_id
                   join option so on so.list = 'engagements.stage' and so.value = e.stage where ga.budget_id = b.id) g on true
left join lateral (select sum(x.amount) filter (where d.status = 'paid') as paid,
                          sum(x.amount) filter (where d.status in ('planned', 'due', 'pending_approval', 'approved', 'processing')) as scheduled
                   from payment_budget_allocations x join disbursements d on d.id = x.disbursement_id where x.budget_id = b.id) pa on true;

create view budget_allocation_facts as
select 'Commitment' as basis, ga.amount, b.name as budget, b.fiscal_year, s.grant_code, s.recipient, s.stage_anchor, s.strategic_area, s.approved_date as basis_date
from grant_budget_allocations ga join budgets b on b.id = ga.budget_id join engagement_summary s on s.id = ga.engagement_id
union all
select 'Payment', x.amount, b.name, b.fiscal_year, d.grant_code, d.recipient, d.stage_anchor, d.strategic_area, coalesce(d.paid_date, d.scheduled_date)
from payment_budget_allocations x join budgets b on b.id = x.budget_id join disbursement_facts d on d.id = x.disbursement_id;

create view review_facts as
select v.id, v.name, label('reviews.type', v.type) as type, label('reviews.step', v.step) as step, label('reviews.outcome', v.outcome) as outcome,
       v.completed_date is null as is_outstanding, v.recommended_amount, v.round,
       (select sum(sc.score) from review_scores sc where sc.review_id = v.id) as total_score,
       (select sum(sc.max_score) from review_scores sc where sc.review_id = v.id) as max_score,
       v.requested_date, v.due_date, v.completed_date, v.completed_date - v.requested_date as days_to_complete,
       c.name as reviewer, s.id as engagement_id, s.grant_code, s.recipient, s.stage, s.strategic_area, s.application_program,
       (select a.name from activity_links l join activities a on a.id = l.activity_id where l.review_id = v.id and a.type = 'docket' limit 1) as docket
from reviews v join engagement_summary s on s.id = v.engagement_id left join contacts c on c.id = v.reviewer_id;

-- Reports: submissions and versions come from Form Responses; acceptance date from the audit log.
create view report_tracker as
select r.id, r.name, label('reports.type', r.type) as type, label('reports.status', r.status) as status,
       r.period_start_date, r.period_end_date, r.due_date,
       fr.submitted_date, fr.versions, fr.submitted_by,
       (select max(a.at)::date from audit_log a where a.table_name = 'reports' and a.row_id = r.id and a.new_row ->> 'status' = 'accepted'
          and a.old_row ->> 'status' is distinct from 'accepted') as accepted_date,
       case when r.status in ('upcoming', 'changes_requested') and r.due_date < current_date then current_date - r.due_date else 0 end as days_overdue,
       (select d.name from disbursements d where d.id = r.releases_disbursement_id) as releases_payment,
       s.id as engagement_id, s.grant_code, s.recipient, s.strategic_area, s.owners
from reports r
join engagement_summary s on s.id = r.engagement_id
left join lateral (select max(f.submitted_date) as submitted_date, count(*) as versions,
                          (select c.name from form_responses f2 join contacts c on c.id = f2.submitted_by_id where f2.report_id = r.id
                           order by f2.form_version desc limit 1) as submitted_by
                   from form_responses f where f.report_id = r.id and f.status = 'submitted') fr on true;

-- Milestones: progress is the latest Result in an accepted report; superseded comes from the Supersedes link.
create view milestone_progress as
select m.id, m.name, label('milestones.type', m.type) as type,
       case when m.status = 'canceled' then 'Canceled' when exists (select 1 from milestones n where n.supersedes_id = m.id) then 'Superseded' else 'Active' end as status,
       m.target_date, m.baseline_value, m.target_value, m.unit,
       lr.progress, lr.percent_complete, lr.value as latest_value, lr.as_of_date, lr.forecast_date,
       milestone_achieved(m.id) as is_achieved,
       e.grant_code, coalesce(p.name, ep.name) as strategic_area
from milestones m
left join engagements e on e.id = m.engagement_id
left join strategic_areas ep on ep.id = e.strategic_area_id
left join strategic_areas p on p.id = m.strategic_area_id
left join lateral (select label('results.progress', x.progress) as progress, x.percent_complete, x.value, coalesce(x.as_of_date, r.period_end_date) as as_of_date, x.forecast_date
                   from results x left join reports r on r.id = x.report_id
                   where x.milestone_id = m.id and (r.status = 'accepted' or x.report_id is null)
                   order by coalesce(x.as_of_date, r.period_end_date) desc nulls last limit 1) lr on true;

-- Budget versus actual, from current Budget Lines and Expenditure results in accepted reports.
create view budget_vs_actual as
select b.id, e.grant_code, term_label('budget_category', b.category) as category, b.period_start_date, b.period_end_date,
       b.requested_amount, b.approved_amount,
       coalesce((select sum(x.value) from results x join reports r on r.id = x.report_id
                 where x.budget_line_id = b.id and x.type = 'expenditure' and r.status = 'accepted'), 0) as actual_amount,
       coalesce(b.approved_amount, b.requested_amount) - coalesce((select sum(x.value) from results x join reports r on r.id = x.report_id
                 where x.budget_line_id = b.id and x.type = 'expenditure' and r.status = 'accepted'), 0) as remaining_amount
from current_budget_lines b join engagements e on e.id = b.engagement_id;

-- Giving by code: an engagement with no codes in a scheme takes its recipient's codes; shares split the money when set.
create view classification_facts as
with direct as (
  select c.engagement_id, c.scheme, c.code, c.is_primary, c.share_percent, 'Engagement' as coded_on from classifications c where c.engagement_id is not null),
inherited as (
  select e.id as engagement_id, c.scheme, c.code, c.is_primary, c.share_percent, 'Recipient' as coded_on
  from engagements e join classifications c on c.organization_id = e.organization_id
  where not exists (select 1 from direct d where d.engagement_id = e.id and d.scheme = c.scheme))
select x.engagement_id, s.grant_code, s.recipient, s.strategic_area, s.stage_anchor, s.approved_fiscal_year, x.scheme, x.code,
       term_label(x.scheme, x.code) as label, x.is_primary, x.coded_on,
       s.committed_amount, s.committed_amount * coalesce(x.share_percent, 100) / 100 as share_of_committed_amount
from (select * from direct union all select * from inherited) x join engagement_summary s on s.id = x.engagement_id;

-- One edge list across every link, for tracing connections.
create view relationship_graph as
select 'Contact' as from_kind, r.contact_id as from_id, case when r.organization_id is not null then 'Organization' else 'Engagement' end as to_kind,
       coalesce(r.organization_id, r.engagement_id) as to_id, label('roles.role', r.role) as relationship, r.start_date, r.end_date from roles r
union all select 'Engagement', e.id, 'Organization', e.organization_id, 'Recipient', e.start_date, e.end_date from engagements e where e.organization_id is not null
union all select 'Engagement', e.id, 'Contact', e.recipient_contact_id, 'Recipient', e.start_date, e.end_date from engagements e where e.recipient_contact_id is not null
union all select 'Engagement', p.engagement_id, 'Organization', p.organization_id, label('engagement_parties.party_role', p.party_role), null, null from engagement_parties p
union all select 'Engagement', x.from_engagement_id, 'Engagement', x.to_engagement_id, label('engagement_relationships.relationship', x.relationship), null, null from engagement_relationships x
union all select 'Organization', x.from_organization_id, 'Organization', x.to_organization_id, label('organization_relationships.relationship', x.relationship), x.start_date, x.end_date from organization_relationships x
union all select 'Contact', x.from_contact_id, 'Contact', x.to_contact_id, label('contact_relationships.relationship', x.relationship), null, null from contact_relationships x
union all select 'Engagement', v.engagement_id, 'Contact', v.reviewer_id, label('reviews.type', v.type), v.requested_date, v.completed_date from reviews v where v.reviewer_id is not null;

-- Who can do what: each user's current roles.
create view user_access as
select u.id as user_id, u.name, label('users.status', u.status) as status, c.email, r.access_role, ar.label as access_role_label,
       p.name as limited_to_strategic_area, fr.name as limited_to_application_program, e.grant_code as limited_to_grant
from users u left join contacts c on c.id = u.contact_id
left join user_access_roles r on r.user_id = u.id and (r.end_date is null or r.end_date >= current_date)
left join access_role ar on ar.key = r.access_role
left join strategic_areas p on p.id = r.strategic_area_id left join application_programs fr on fr.id = r.application_program_id left join engagements e on e.id = r.engagement_id;
