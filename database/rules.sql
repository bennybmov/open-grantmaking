-- ================= rules that span rows =================

-- Grant Code: assigned once from the funder's prefix, never changed.
create function assign_grant_code() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.grant_code is null then
    new.grant_code := coalesce(crm.setting_value('grant_code_prefix') #>> '{}', 'GR') || '-' || lpad(nextval('crm.grant_code_seq')::text, 5, '0');
  elsif tg_op = 'UPDATE' and new.grant_code is distinct from old.grant_code then
    raise exception 'Grant Code % cannot change', old.grant_code using errcode = '23514';
  end if;
  return new;
end $$;
create trigger grant_code before insert or update on engagements for each row execute function assign_grant_code();

-- When an Application Program is set, the Strategic Area is the program's strategic area.
create function area_of_application_program() returns trigger language plpgsql as $$
declare p uuid;
begin
  if new.application_program_id is not null then
    select strategic_area_id into p from crm.application_programs where id = new.application_program_id;
    if new.strategic_area_id is null then new.strategic_area_id := p;
    elsif new.strategic_area_id <> p then raise exception 'The strategic area must be the application program''s strategic area' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
create trigger area_of_application_program before insert or update of application_program_id, strategic_area_id on engagements for each row execute function area_of_application_program();

-- Named checks a Transition can require. Each returns true when the engagement may move.
create function run_check(p_check text, p_engagement uuid) returns boolean language plpgsql stable as $$
begin
  return case p_check
    when 'has_budget_lines' then exists (select 1 from crm.budget_lines where engagement_id = p_engagement)
    when 'eligible' then not exists (select 1 from crm.reviews where engagement_id = p_engagement and type = 'eligibility_screen' and outcome = 'not_eligible')
    when 'diligence_clear' then exists (select 1 from crm.reviews where engagement_id = p_engagement and type = 'diligence_check' and outcome = 'clear')
                            and not exists (select 1 from crm.reviews where engagement_id = p_engagement and type = 'diligence_check' and (outcome = 'issue_found' or completed_date is null))
    when 'reviews_complete' then not exists (select 1 from crm.reviews where engagement_id = p_engagement and type = 'expert_review' and completed_date is null)
    when 'approved' then exists (select 1 from crm.reviews where engagement_id = p_engagement and type = 'approval' and outcome in ('approved', 'approved_with_conditions'))
    when 'agreement_executed' then exists (select 1 from crm.agreements where engagement_id = p_engagement and type = 'grant_agreement' and status = 'executed')
    when 'payments_scheduled' then exists (select 1 from crm.disbursements where engagement_id = p_engagement)
    when 'reports_closed' then not exists (select 1 from crm.reports where engagement_id = p_engagement and status not in ('accepted', 'waived'))
    when 'payments_settled' then not exists (select 1 from crm.disbursements where engagement_id = p_engagement and status in ('planned', 'due', 'pending_approval', 'approved', 'processing', 'on_hold'))
    else (select raise_unknown_check(p_check))
  end;
end $$;
create function raise_unknown_check(p text) returns boolean language plpgsql as $$ begin raise exception 'Unknown check "%"', p; end $$;

-- What each check means, in the words a person would use when it stops a move.
create function check_sentence(p_check text) returns text language sql immutable as $$
  select case p_check
    when 'has_budget_lines' then 'it has no budget yet'
    when 'eligible' then 'it was screened not eligible'
    when 'diligence_clear' then 'diligence checks are not all complete and clear'
    when 'reviews_complete' then 'expert reviews are still outstanding'
    when 'approved' then 'there is no approval on record'
    when 'agreement_executed' then 'the grant agreement is not signed yet'
    when 'payments_scheduled' then 'no payments are scheduled'
    when 'reports_closed' then 'reports are still open'
    when 'payments_settled' then 'payments are still outstanding'
    else 'check "' || p_check || '" has not passed' end $$;

-- Transitions: if the funder configured any for engagement stages, a move must match one, pass its checks, and come from an allowed role.
create function check_stage_transition() returns trigger language plpgsql as $$
declare t record; c text; uid uuid := nullif(current_setting('app.user_id', true), '')::uuid;
begin
  if new.stage is not distinct from old.stage then return new; end if;
  if not exists (select 1 from crm.transition where list = 'engagements.stage') then return new; end if;
  select * into t from crm.transition where list = 'engagements.stage' and from_value = old.stage and to_value = new.stage;
  if not found then
    raise exception 'Stage cannot move from % to %', crm.label('engagements.stage', old.stage), crm.label('engagements.stage', new.stage) using errcode = '23514';
  end if;
  foreach c in array t.checks loop
    if not crm.run_check(c, new.id) then
      raise exception 'Cannot move to %: %', crm.label('engagements.stage', new.stage), crm.check_sentence(c) using errcode = '23514';
    end if;
  end loop;
  if cardinality(t.allowed_access_roles) > 0 and uid is not null and not exists (
       select 1 from crm.user_access_roles r where r.user_id = uid and r.access_role = any (t.allowed_access_roles)
         and (r.end_date is null or r.end_date >= current_date)) then
    raise exception 'Your access role cannot move a grant to %', crm.label('engagements.stage', new.stage) using errcode = '42501';
  end if;
  return new;
end $$;
create trigger stage_transition before update of stage on engagements for each row execute function check_stage_transition();

-- A payment cannot be approved or paid while a report or milestone that releases it is not yet satisfied.
create function milestone_achieved(p_milestone uuid) returns boolean language sql stable as $$
  select exists (select 1 from crm.results x join crm.reports r on r.id = x.report_id
                 where x.milestone_id = p_milestone and x.progress = 'complete' and r.status = 'accepted') $$;

create function check_payment_gate() returns trigger language plpgsql as $$
begin
  if new.status in ('approved', 'processing', 'paid') and new.status is distinct from old.status then
    if exists (select 1 from crm.reports where releases_disbursement_id = new.id and status not in ('accepted', 'waived')) then
      raise exception 'Payment "%" is waiting on a report that has not been accepted', new.name using errcode = '23514';
    end if;
    if exists (select 1 from crm.milestones m where m.releases_disbursement_id = new.id and m.status = 'active' and not crm.milestone_achieved(m.id)) then
      raise exception 'Payment "%" is waiting on a milestone that has not been achieved', new.name using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger payment_gate before update of status on disbursements for each row execute function check_payment_gate();

-- An executed agreement is immutable except for moving to Expired or Terminated.
create function lock_executed_agreement() returns trigger language plpgsql as $$
begin
  if old.status = 'executed' and (to_jsonb(new) - '{status,updated_at,notes}'::text[]) is distinct from (to_jsonb(old) - '{status,updated_at,notes}'::text[]) then
    raise exception 'Agreement "%" is executed; record a change as an amendment', old.name using errcode = '23514';
  end if;
  if old.status = 'executed' and new.status not in ('executed', 'expired', 'terminated') then
    raise exception 'An executed agreement can only expire or be terminated' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger lock_executed before update on agreements for each row execute function lock_executed_agreement();

-- A submitted form response is immutable; a correction is a new version. It may only be withdrawn.
create function lock_submitted_form() returns trigger language plpgsql as $$
begin
  if old.status = 'submitted' and ((to_jsonb(new) - '{status,updated_at}'::text[]) is distinct from (to_jsonb(old) - '{status,updated_at}'::text[])
                                   or new.status not in ('submitted', 'withdrawn')) then
    raise exception 'A submitted response cannot change; submit a new version' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger lock_submitted before update on form_responses for each row execute function lock_submitted_form();

-- Payment allocations cannot exceed the payment, and only charge budgets of strategic_areas the grant was committed to.
create function check_payment_allocation() returns trigger language plpgsql as $$
declare total numeric; cap numeric; eng uuid;
begin
  select coalesce(sum(abs(a.amount)), 0) into total from crm.payment_budget_allocations a where a.disbursement_id = new.disbursement_id;
  select abs(d.amount), d.engagement_id into cap, eng from crm.disbursements d where d.id = new.disbursement_id;
  if total > cap then
    raise exception 'Allocations (%) exceed the payment amount (%)', total, cap using errcode = '23514';
  end if;
  if exists (select 1 from crm.grant_budget_allocations where engagement_id = eng)
     and not exists (select 1 from crm.grant_budget_allocations g join crm.budgets gb on gb.id = g.budget_id
                     join crm.budgets pb on pb.id = new.budget_id
                     where g.engagement_id = eng and gb.strategic_area_id = pb.strategic_area_id) then
    raise exception 'A payment can only be charged to a strategic area the grant was committed to' using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger allocation_within_amount after insert or update on payment_budget_allocations
  deferrable initially deferred for each row execute function check_payment_allocation();

-- A Review Score's parent must be an Expert Review.
create function check_score_parent() returns trigger language plpgsql as $$
begin
  if (select type from crm.reviews where id = new.review_id) <> 'expert_review' then
    raise exception 'Scores belong to an Expert Review' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger score_parent before insert or update on review_scores for each row execute function check_score_parent();

-- Shares in a code set that requires them total 100 for each record.
create function check_shares() returns trigger language plpgsql as $$
declare total numeric;
begin
  if (select requires_shares_total_100 from crm.taxonomy_scheme where key = new.scheme) then
    select sum(share_percent) into total from crm.classifications c
      where c.scheme = new.scheme and c.organization_id is not distinct from new.organization_id
        and c.engagement_id is not distinct from new.engagement_id and c.strategic_area_id is not distinct from new.strategic_area_id;
    if total is not null and total <> 100 then raise exception 'Shares in % must total 100, got %', new.scheme, total using errcode = '23514'; end if;
  end if;
  return null;
end $$;
create constraint trigger shares_total after insert or update on classifications deferrable initially deferred for each row execute function check_shares();

-- Relationship, role and party values come from Lists, so a funder can add their own.

-- Merge a duplicate organization or contact into the record kept: every link moves to the keeper, row by row;
-- a row the keeper already has is dropped; then the duplicate is deleted. Every step is audited.
create function merge_records(p_table text, p_keep uuid, p_drop uuid) returns void language plpgsql as $$
declare fk record; r record;
begin
  if p_table not in ('organizations', 'contacts') then raise exception 'Only organizations and contacts merge'; end if;
  if p_keep = p_drop then raise exception 'A record cannot merge into itself'; end if;
  for fk in select cl.relname as tbl, a.attname as col from pg_constraint con
      join pg_class cl on cl.oid = con.conrelid join pg_namespace n on n.oid = cl.relnamespace
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
      where con.contype = 'f' and con.confrelid = ('crm.' || p_table)::regclass and n.nspname = 'crm' loop
    for r in execute format('select id from crm.%I where %I = $1', fk.tbl, fk.col) using p_drop loop
      begin
        execute format('update crm.%I set %I = $1 where id = $2', fk.tbl, fk.col) using p_keep, r.id;
      exception when unique_violation or check_violation then
        execute format('delete from crm.%I where id = $1', fk.tbl) using r.id;
      end;
    end loop;
  end loop;
  if p_table = 'organizations' then
    update crm.organizations k set domains = array(select distinct x from unnest(k.domains || d.domains) x)
    from crm.organizations d where k.id = p_keep and d.id = p_drop;
  else
    update crm.contacts k set other_emails = array(select distinct x from unnest(k.other_emails || d.other_emails || array[d.email]) x
                                                   where x is not null and lower(x) is distinct from lower(k.email))
    from crm.contacts d where k.id = p_keep and d.id = p_drop;
  end if;
  execute format('delete from crm.%I where id = $1', p_table) using p_drop;
end $$;
