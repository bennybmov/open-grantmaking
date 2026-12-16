#!/usr/bin/env python3
"""Generate schema.sql (PostgreSQL 16) from ../data-model/ideal-model.json v1.5.

    python3 database/build-schema.py

The JSON is the source for every object, field and list. Junctions, configuration and reference tables are written here
because their shapes are fixed. rules.sql (rules that span rows) and views.sql (everything derived) are appended.
"""
import json, re, pathlib
here = pathlib.Path(__file__).parent
spec = json.loads((here / "../data-model/ideal-model.json").read_text())
snake = lambda s: re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
q = lambda s: "'" + str(s).replace("'", "''") + "'"

TYPES = {"text": "text", "longtext": "text", "url": "text", "email": "text", "phone": "text", "date": "date",
         "money": "numeric(14,2)", "percent": "numeric(5,2)", "boolean": "boolean not null default false",
         "select": "text", "term": "text", "list": "text[] not null default '{}'", "json": "jsonb"}
REQUIRED = {
    "engagements": ["stage", "strategic_area_id"], "organizations": ["name"], "contacts": ["name"], "strategic_areas": ["name", "type", "status"],
    "application_programs": ["name", "strategic_area_id", "status"], "funding_sources": ["name", "type", "status", "holding_entity_id"],
    "budgets": ["name", "strategic_area_id", "fiscal_year", "budget_amount", "status"],
    "form_responses": ["engagement_id", "purpose", "form_key", "status"], "reviews": ["engagement_id", "type"],
    "review_scores": ["review_id", "criterion", "score"], "agreements": ["name", "type", "status"],
    "disbursements": ["engagement_id", "type", "status", "amount"], "budget_lines": ["engagement_id", "category", "requested_amount"],
    "reports": ["engagement_id", "type", "status", "due_date"], "milestones": ["name", "type", "status"], "results": ["type"],
    "activities": ["name", "type"], "documents": ["name", "type", "status", "link"], "findings": ["name", "source", "kind", "status"],
    "filings": ["organization_id", "form_type", "tax_year"], "users": ["name", "kind", "status"]}
DEFAULTS = {("engagements", "stage"): "idea", ("disbursements", "status"): "planned", ("reports", "status"): "upcoming",
            ("agreements", "status"): "drafting", ("form_responses", "status"): "draft", ("findings", "status"): "pending",
            ("documents", "status"): "received", ("milestones", "status"): "active", ("users", "status"): "invited",
            ("strategic_areas", "status"): "active", ("application_programs", "status"): "planned", ("funding_sources", "status"): "available",
            ("budgets", "status"): "draft", ("form_responses", "form_version"): "1"}
STAGE_ANCHORS = {"idea": "pre_award", "invited": "pre_award", "under_review": "pre_award", "decision_pending": "decision_pending",
                 "approved": "approved", "active": "active", "paused": "paused", "declined": "declined", "withdrawn": "declined",
                 "complete": "complete"}
CHECKS = {
    "engagements": ["num_nonnulls(organization_id, recipient_contact_id) = 1", "end_date is null or start_date is null or end_date >= start_date"],
    "strategic_areas": ["parent_area_id is distinct from id", "end_date is null or start_date is null or end_date >= start_date"],
    "application_programs": ["closes_date is null or opens_date is null or closes_date >= opens_date",
                       "maximum_award_amount is null or minimum_award_amount is null or maximum_award_amount >= minimum_award_amount"],
    "budgets": ["budget_amount >= 0"], "budget_lines": ["requested_amount >= 0", "approved_amount is null or approved_amount >= 0",
                                                       "period_end_date is null or period_start_date is null or period_end_date >= period_start_date"],
    "agreements": ["num_nonnulls(engagement_id, organization_id) = 1", "supersedes_id is distinct from id"],
    "disbursements": ["estimated_value is null or estimated_value >= 0", "num_nonnulls(payee_id, payee_contact_id) <= 1"],
    "reviews": ["completed_date is null or requested_date is null or completed_date >= requested_date"],
    "review_scores": ["max_score is null or score <= max_score", "score >= 0"],
    "reports": ["period_end_date is null or period_start_date is null or period_end_date >= period_start_date"],
    "milestones": ["num_nonnulls(engagement_id, strategic_area_id) >= 1", "supersedes_id is distinct from id"],
    "results": ["num_nonnulls(report_id, milestone_id) >= 1", "percent_complete is null or percent_complete between 0 and 100",
                "progress is distinct from 'complete' or percent_complete is null or percent_complete = 100",
                "progress is distinct from 'not_started' or percent_complete is null or percent_complete = 0"],
    "activities": ["num_nonnulls(activity_date, due_date) = 1"],
    "users": ["(kind = 'person') = (contact_id is not null)"],
}
UNIQUE = {"engagements": ["grant_code"], "budgets": ["strategic_area_id, fiscal_year, funding_source_id"], "contacts": [],
          "reports": ["engagement_id, type, period_start_date, period_end_date"], "filings": ["organization_id, form_type, tax_period_end_date"],
          "users": ["sign_in_subject"]}

out = [f"-- Grantmaking database v{spec['version']}. Generated by build-schema.py from ideal-model.json. Do not edit by hand.",
       "-- PostgreSQL 16. Apply to an empty database, then reference-data.sql, then a funder's sample or real data.", "",
       "create schema crm;", "set search_path = crm, public;", "create extension if not exists pg_trgm;", "",
       "-- ================= configuration: the funder's suit =================",
       """create table setting (key text primary key, value jsonb not null, description text);
create table option (list text not null, value text not null, label text not null, sort_order int not null default 0,
  is_active boolean not null default true, anchor text, primary key (list, value));
comment on table option is 'Lists: every dropdown, stage and status. Rename a label freely; values are stable codes. Retire with is_active = false.';
create table word (key text primary key, singular text not null, plural text not null);
comment on table word is 'Words: the funder''s names for objects, such as Partner for Organization.';
create table field_definition (table_name text not null, key text not null, label text not null,
  type text not null check (type in ('text','longtext','number','money','date','boolean','select','url')),
  choices text[], is_required boolean not null default false, help text, sort_order int not null default 0, is_active boolean not null default true,
  primary key (table_name, key));
comment on table field_definition is 'Field Definitions: the funder''s own fields. Values live in each row''s custom column and are validated against these.';
create table transition (list text not null, from_value text not null, to_value text not null, checks text[] not null default '{}',
  allowed_access_roles text[] not null default '{}', primary key (list, from_value, to_value));
comment on table transition is 'Transitions: which stage or status may move to which, the named checks that must pass, and who may move it. A list with no rows moves freely.';
create table form_definition (key text not null, version int not null, purpose text not null, title text not null,
  questions jsonb not null, status text not null default 'draft' check (status in ('draft','published','retired')), published_at timestamptz,
  primary key (key, version));
comment on table form_definition is 'Forms: inquiry, application, budget, report and review forms. A published version is frozen.';
create table message_template (key text primary key, trigger_event text not null, audience text not null,
  channel text not null default 'email', subject text not null, body text not null, is_active boolean not null default true);
comment on table message_template is 'Message Templates and Triggers: which event sends which message to whom, in the funder''s words.';
create table review_process (key text not null, stage_order int not null, stage_name text not null,
  mode text not null default 'parallel' check (mode in ('parallel','sequential')), rubric_form_key text,
  reviewers_per_application int, is_blind boolean not null default false, primary key (key, stage_order));
comment on table review_process is 'Review Processes: the review stages an application program uses.';
create table access_role (key text primary key, label text not null, permissions jsonb not null default '{}', description text);
comment on table access_role is 'Access Roles: named permission sets.';
create table finance_mapping (id uuid primary key default gen_random_uuid(), applies_to text not null check (applies_to in ('strategic_area','budget','funding_source','grant_type','disbursement_type')),
  match_value text not null, gl_account text, fund text, department text, class text, unique (applies_to, match_value));
comment on table finance_mapping is 'Finance Mappings: how CRM records map to the accounting system''s ledger codes.';
create table connection (key text primary key, kind text not null, provider text not null, settings jsonb not null default '{}',
  is_enabled boolean not null default false, service_user_id uuid);
comment on table connection is 'Connections: which outside systems are connected. Settings only; secrets live in the host''s vault.';
create table audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(),
  actor_user_id uuid, actor text, table_name text not null, row_id uuid, action text not null, old_row jsonb, new_row jsonb);
create index on audit_log (table_name, row_id);
comment on table audit_log is 'Every insert, update and delete, with the User who made it.';""", "",
       "-- ================= reference: shared code sets, read-only per funder =================",
       """create table taxonomy_scheme (key text primary key, name text not null, publisher text, version text, license text,
  source_link text, applies_to text[] not null default '{}', max_codes int, requires_shares_total_100 boolean not null default false,
  is_hierarchical boolean not null default false, is_enabled boolean not null default true);
create table taxonomy_term (scheme text not null references taxonomy_scheme, code text not null, label text not null,
  parent_code text, level int, path text, definition text, attributes jsonb not null default '{}', is_active boolean not null default true,
  sort_order int not null default 0, primary key (scheme, code));
create index on taxonomy_term (scheme, parent_code);
create index on taxonomy_term using gin (label gin_trgm_ops);
create table identifier_scheme (code text primary key, name text not null, applies_to text[] not null default '{organizations}',
  pattern text, link_template text, is_enabled boolean not null default true);
create table term_mapping (from_scheme text not null, from_code text not null, to_scheme text not null, to_code text not null,
  relation text not null default 'equivalent', source text, primary key (from_scheme, from_code, to_scheme, to_code));
comment on table term_mapping is 'Crosswalks, including each funder list to its standard code set (Grant Type to Candid support strategy).';""", "",
       """-- ================= functions =================
create function label(p_list text, p_value text) returns text language sql stable as
$$ select coalesce((select o.label from crm.option o where o.list = p_list and o.value = p_value), p_value) $$;

create function term_label(p_scheme text, p_code text) returns text language sql stable as
$$ select coalesce((select t.label from crm.taxonomy_term t where t.scheme = p_scheme and t.code = p_code), p_code) $$;

create function setting_value(p_key text) returns jsonb language sql stable as $$ select value from crm.setting where key = p_key $$;

create function fiscal_year(d date) returns int language sql stable as $$
  select case when d is null then null when m = 1 then extract(year from d)::int
              when extract(month from d) >= m then extract(year from d)::int + 1 else extract(year from d)::int end
  from (select coalesce((crm.setting_value('fiscal_year_start_month') #>> '{}')::int, 1) as m) s $$;

create function touch() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create function check_options() returns trigger language plpgsql as $$
declare i int; col text; val text; r jsonb := to_jsonb(new);
begin
  for i in 0 .. tg_nargs - 1 loop
    col := tg_argv[i]; val := r ->> col;
    if val is not null and not exists (select 1 from crm.option o where o.list = tg_table_name || '.' || col and o.value = val) then
      raise exception '"%" is not a value in list %.%', val, tg_table_name, col using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;

-- Arguments come in pairs: column, code set.
create function check_terms() returns trigger language plpgsql as $$
declare i int := 0; col text; sch text; val text; r jsonb := to_jsonb(new);
begin
  while i < tg_nargs loop
    col := tg_argv[i]; sch := tg_argv[i + 1]; val := r ->> col;
    if val is not null and not exists (select 1 from crm.taxonomy_term t where t.scheme = sch and t.code = val) then
      raise exception '"%" is not a code in code set %', val, sch using errcode = '23514';
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;

create function check_custom() returns trigger language plpgsql as $$
declare k text; v jsonb; d record;
begin
  if new.custom is null or new.custom = '{}'::jsonb then
    if exists (select 1 from crm.field_definition f where f.table_name = tg_table_name and f.is_required and f.is_active) then
      raise exception 'Custom field required on %', tg_table_name using errcode = '23514';
    end if;
    return new;
  end if;
  for k, v in select * from jsonb_each(new.custom) loop
    select * into d from crm.field_definition f where f.table_name = tg_table_name and f.key = k and f.is_active;
    if not found then raise exception 'Unknown custom field "%" on %', k, tg_table_name using errcode = '23514'; end if;
    if v = 'null'::jsonb then continue; end if;
    if d.type in ('number','money') and jsonb_typeof(v) <> 'number' then raise exception 'Custom field "%" must be a number', k using errcode = '23514'; end if;
    if d.type = 'boolean' and jsonb_typeof(v) <> 'boolean' then raise exception 'Custom field "%" must be yes or no', k using errcode = '23514'; end if;
    if d.type = 'select' and not (v #>> '{}') = any (d.choices) then raise exception '"%" is not a choice for custom field "%"', v #>> '{}', k using errcode = '23514'; end if;
    if d.type = 'date' then perform (v #>> '{}')::date; end if;
  end loop;
  for d in select * from crm.field_definition f where f.table_name = tg_table_name and f.is_required and f.is_active loop
    if not new.custom ? d.key then raise exception 'Custom field "%" is required on %', d.key, tg_table_name using errcode = '23514'; end if;
  end loop;
  return new;
end $$;

create function audit() returns trigger language plpgsql as $$
begin
  insert into crm.audit_log (actor_user_id, actor, table_name, row_id, action, old_row, new_row)
  values (nullif(current_setting('app.user_id', true), '')::uuid, coalesce(nullif(current_setting('app.actor', true), ''), 'system'),
          tg_table_name, coalesce(new.id, old.id), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
""", "-- ================= core objects =================", ""]

fks, options, post, junction_options = [], [], [], []
for t in spec["objects"]:
    tn = snake(t["name"]); cols = ["  id uuid primary key default gen_random_uuid()"]; selects, terms, many = [], [], []
    for f in t["fields"]:
        cn = snake(f["name"]); ty = f["type"]
        if ty == "link":
            if f.get("many"): many.append(f); continue
            cn += "_id"; sql = "uuid"
            fks.append(f"alter table {tn} add foreign key ({cn}) references {snake(f['linkTo'])};\ncreate index on {tn} ({cn});")
        elif ty == "number":
            sql = "integer" if cn in ("fiscal_year", "tax_year", "ruling_year", "form_version", "round", "sort_order") else "numeric(14,2)"
        else:
            sql = TYPES[ty]
        if ty == "select":
            selects.append(cn)
            for i, ch in enumerate(f["choices"]):
                anchor = q(STAGE_ANCHORS[snake(ch)]) if (tn, cn) == ("engagements", "stage") else "null"
                options.append(f"({q(tn + '.' + cn)}, {q(snake(ch))}, {q(ch)}, {i + 1}, {anchor})")
        if ty == "term":
            terms += [cn, f["scheme"]]
        if cn in REQUIRED.get(tn, []) and "not null" not in sql:
            sql += " not null"
        if (tn, cn) in DEFAULTS:
            d = DEFAULTS[(tn, cn)]; sql += f" default {d if d.isdigit() else q(d)}"
        cols.append(f"  {cn} {sql}")
        if f.get("description"): post.append(f"comment on column {tn}.{cn} is {q(f['description'])};")
    cols += ["  custom jsonb not null default '{}'", "  created_at timestamptz not null default now()", "  updated_at timestamptz not null default now()"]
    cols += [f"  check ({c})" for c in CHECKS.get(tn, [])]
    # A single-column key is unique when set (many invited Users have no sign-in subject yet); composite keys treat nulls as equal.
    cols += [f"  unique ({u})" if "," not in u else f"  unique nulls not distinct ({u})" for u in UNIQUE.get(tn, [])]
    out.append(f"create table {tn} (\n" + ",\n".join(cols) + "\n);")
    out.append(f"comment on table {tn} is {q(t['row'] + '. ' + t['why'])};")
    if any(snake(f["name"]) == "external_key" for f in t["fields"]):
        out.append(f"create unique index on {tn} (external_key) where external_key is not null;")
    out.append(f"create trigger touch before update on {tn} for each row execute function touch();")
    out.append(f"create trigger audit after insert or update or delete on {tn} for each row execute function audit();")
    out.append(f"create trigger custom_fields before insert or update of custom on {tn} for each row execute function check_custom();")
    if selects:
        out.append(f"create trigger options before insert or update on {tn} for each row execute function check_options({', '.join(q(s) for s in selects)});")
    if terms:
        out.append(f"create trigger codes before insert or update on {tn} for each row execute function check_terms({', '.join(q(s) for s in terms)});")
    out.append("")

out += ["-- ================= links =================", *fks, ""]
out += ["create unique index on contacts (lower(email)) where email is not null;",
        "create unique index one_open_user_per_contact on users (contact_id) where status in ('invited', 'active');",
        "create index on organizations using gin (name gin_trgm_ops);", "create index on contacts using gin (name gin_trgm_ops);", ""]

out.append("""-- ================= junctions =================
create function junction_audit() returns trigger language plpgsql as $$
begin
  insert into crm.audit_log (actor_user_id, actor, table_name, row_id, action, old_row, new_row)
  values (nullif(current_setting('app.user_id', true), '')::uuid, coalesce(nullif(current_setting('app.actor', true), ''), 'system'),
          tg_table_name, coalesce(new.id, old.id), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create table roles (id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts on delete cascade,
  organization_id uuid references organizations on delete cascade, engagement_id uuid references engagements on delete cascade,
  role text not null, title text, is_primary boolean not null default false, start_date date, end_date date, notes text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(organization_id, engagement_id) = 1), check (end_date is null or start_date is null or end_date >= start_date));
create index on roles (contact_id); create index on roles (organization_id); create index on roles (engagement_id);
comment on table roles is 'One person''s role at one organization or on one engagement, for one period. The only place a person is tied to either.';

create table engagement_parties (id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references engagements on delete cascade, organization_id uuid not null references organizations,
  party_role text not null, amount numeric(14,2), notes text, created_at timestamptz not null default now(),
  unique (engagement_id, organization_id, party_role));
comment on table engagement_parties is 'One more organization''s part in one engagement: fiscal sponsor, co-funder, partner. The recipient is on the engagement itself.';

create table engagement_relationships (id uuid primary key default gen_random_uuid(),
  from_engagement_id uuid not null references engagements on delete cascade, to_engagement_id uuid not null references engagements on delete cascade,
  relationship text not null, created_at timestamptz not null default now(),
  check (from_engagement_id <> to_engagement_id), unique (from_engagement_id, to_engagement_id, relationship));

create table organization_relationships (id uuid primary key default gen_random_uuid(),
  from_organization_id uuid not null references organizations on delete cascade, to_organization_id uuid not null references organizations on delete cascade,
  relationship text not null, start_date date, end_date date, created_at timestamptz not null default now(),
  check (from_organization_id <> to_organization_id), unique (from_organization_id, to_organization_id, relationship));

create table contact_relationships (id uuid primary key default gen_random_uuid(),
  from_contact_id uuid not null references contacts on delete cascade, to_contact_id uuid not null references contacts on delete cascade,
  relationship text not null, created_at timestamptz not null default now(),
  check (from_contact_id <> to_contact_id), unique (from_contact_id, to_contact_id, relationship));

create table grant_budget_allocations (id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references engagements on delete cascade, budget_id uuid not null references budgets,
  amount numeric(14,2) not null, created_at timestamptz not null default now(), unique (engagement_id, budget_id));
comment on table grant_budget_allocations is 'Commitment basis: a grant counts in full against the budget of its approval year.';

create table payment_budget_allocations (id uuid primary key default gen_random_uuid(),
  disbursement_id uuid not null references disbursements on delete cascade, budget_id uuid not null references budgets,
  amount numeric(14,2) not null, created_at timestamptz not null default now(), unique (disbursement_id, budget_id));
comment on table payment_budget_allocations is 'Payment basis: each payment counts in the year it is paid.';

create table classifications (id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations on delete cascade, engagement_id uuid references engagements on delete cascade,
  strategic_area_id uuid references strategic_areas on delete cascade, scheme text not null, code text not null,
  is_primary boolean not null default false, share_percent numeric(5,2), source text, created_at timestamptz not null default now(),
  foreign key (scheme, code) references taxonomy_term (scheme, code),
  check (num_nonnulls(organization_id, engagement_id, strategic_area_id) = 1), check (share_percent is null or share_percent between 0 and 100),
  unique nulls not distinct (organization_id, engagement_id, strategic_area_id, scheme, code));
create index on classifications (scheme, code);

create table identifiers (id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations on delete cascade, contact_id uuid references contacts on delete cascade,
  engagement_id uuid references engagements on delete cascade, scheme text not null references identifier_scheme, value text not null,
  is_primary boolean not null default false, verified_date date, created_at timestamptz not null default now(),
  check (num_nonnulls(organization_id, contact_id, engagement_id) = 1), unique (scheme, value));

create table activity_links (id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references activities on delete cascade,
  contact_id uuid references contacts on delete cascade, organization_id uuid references organizations on delete cascade,
  engagement_id uuid references engagements on delete cascade, report_id uuid references reports on delete cascade,
  disbursement_id uuid references disbursements on delete cascade, review_id uuid references reviews on delete cascade,
  agreement_id uuid references agreements on delete cascade, party_role text,
  check (num_nonnulls(contact_id, organization_id, engagement_id, report_id, disbursement_id, review_id, agreement_id) = 1),
  check (party_role is null or contact_id is not null));
create index on activity_links (activity_id); create index on activity_links (contact_id); create index on activity_links (engagement_id);
create index on activity_links (organization_id);

create table document_links (id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents on delete cascade,
  organization_id uuid references organizations on delete cascade, contact_id uuid references contacts on delete cascade,
  engagement_id uuid references engagements on delete cascade, agreement_id uuid references agreements on delete cascade,
  report_id uuid references reports on delete cascade, review_id uuid references reviews on delete cascade,
  filing_id uuid references filings on delete cascade, disbursement_id uuid references disbursements on delete cascade,
  check (num_nonnulls(organization_id, contact_id, engagement_id, agreement_id, report_id, review_id, filing_id, disbursement_id) = 1));
create index on document_links (document_id);

create table user_access_roles (id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade, access_role text not null references access_role,
  strategic_area_id uuid references strategic_areas, application_program_id uuid references application_programs, engagement_id uuid references engagements,
  start_date date, end_date date, check (num_nonnulls(strategic_area_id, application_program_id, engagement_id) <= 1));
create index on user_access_roles (user_id);

alter table connection add foreign key (service_user_id) references users;
""")
for j in spec["junctions"]:
    tn = snake(j["name"])
    for f in j["fields"]:
        if f["type"] == "select":
            col = snake(f["name"])
            for i, ch in enumerate(f["choices"]):
                junction_options.append(f"({q(tn + '.' + col)}, {q(snake(ch))}, {q(ch)}, {i + 1}, null)")
            out.append(f"create trigger options before insert or update on {tn} for each row execute function check_options({q(col)});")
    out.append(f"create trigger audit after insert or update or delete on {tn} for each row execute function junction_audit();")
out.append("")
out += post + [""]
out += ["-- ================= seed: lists =================",
        "insert into option (list, value, label, sort_order, anchor) values\n  " + ",\n  ".join(options + junction_options) + ";", ""]
out += ["insert into setting (key, value, description) values",
        "  ('fiscal_year_start_month', '1', 'Month the fiscal year starts (1 = January). Fiscal years are named by the year they end in.'),",
        "  ('base_currency', '\"USD\"', 'Currency of every Amount column.'),",
        "  ('grant_code_prefix', '\"GR\"', 'Prefix of every Grant Code.'),",
        "  ('employee_match', '{\"ratio\": 1, \"annual_cap\": 5000}', 'Match ratio and per-person annual cap.'),",
        "  ('components', " + q(json.dumps({str(c["id"]): True for c in spec.get("components", []) if c.get("state") == "switch"} or {})) + ", 'Switchable components by number.');", "",
        "create sequence grant_code_seq start 100;", ""]
out += [(here / "rules.sql").read_text(), (here / "views.sql").read_text()]
(here / "schema.sql").write_text("\n".join(out))
print("schema.sql written:", len(spec["objects"]), "objects,", len(spec["junctions"]), "junctions,", len(options) + len(junction_options), "list values")
