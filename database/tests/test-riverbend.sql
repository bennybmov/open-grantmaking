-- Riverbend Family Foundation: the same tables, a different suit. Runs in a transaction and rolls back.
begin;
set search_path = crm, public;
do $$
declare n numeric; t text; d date;
begin
  select singular into t from word where key = 'organization'; assert t = 'Partner', 'Riverbend calls organizations Partners';
  select count(*) into n from engagement_summary where stage = 'Active Partnership'; assert n = 5, 'renamed stage, got ' || n;
  select count(*) into n from reports where type = 'check_in'; assert n > 10, 'its own report type';
  select count(*) into n from option where list = 'reports.type' and is_active and value in ('interim', 'financial', 'document'); assert n = 0, 'unused report types retired';
  select count(*) into n from transition; assert n = 0, 'no transition rules: trust-based staff move grants freely';
  update engagements set stage = 'complete' where grant_code = 'RFF-00107';
  select count(*) into n from organizations where custom ->> 'relationship_depth' = 'Long-standing'; assert n = 2, 'its own custom field';
  begin update organizations set custom = '{"rural_designation": "Rural"}' where name = 'Main Street Theater';
    raise exception 'FAIL: another funder''s field accepted'; exception when check_violation then null; end;
  select committed_amount into n from engagement_summary where grant_code = 'RFF-00100'; assert n = 225000, 'three years at 75,000';
  select requested_amount into n from engagement_summary where grant_code = 'RFF-00100'; assert n = 225000, 'one general operating budget line';
  select fiscal_year('2026-03-01') into n; assert n = 2026, 'calendar fiscal year';
  select relationship into t from contact_summary where name = 'Ruth Hale'; assert t = 'Board', 'board chair';
  select tax_status into t from organization_summary where name = 'Main Street Theater'; assert t = 'Fiscally Sponsored', 'fiscally sponsored';
  select days_in_stage into n from engagement_summary where grant_code = 'RFF-00105'; assert n > 100, 'paused since August';
  select count(*) into n from activities a join activity_links l on l.activity_id = a.id where a.type = 'meeting' and a.name like 'Check-in%'; assert n > 5, 'check-ins are activities';
  raise notice 'Riverbend Family Foundation: ALL CHECKS PASSED';
end $$;
rollback;
