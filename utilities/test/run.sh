#!/usr/bin/env bash
# End-to-end test of the utilities against freshly built sample funders.
#   utilities/test/run.sh            offline utilities only
#   utilities/test/run.sh --live     also live IRS, ProPublica and OFAC data (profiles, checks, funding landscape)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || { echo "The utilities need Node 24 or newer (see .nvmrc); this is $(node -v)."; exit 1; }
[ "$("$here/../database/build.sh" 2>&1 | grep -c "ALL CHECKS PASSED")" = 2 ] || { echo "database tests failed"; exit 1; }
crm() { (cd "$here" && node src/cli.ts "$@"); }
q() { psql -X -Atq -d "$DB" -c "set search_path = crm" -c "$1" | tail -1; }
check() { if [ "$2" = "$3" ]; then echo "  ok  $1"; else echo "  FAIL $1: expected $3, got $2"; exit 1; fi; }

export DB=grantmaking_example DATABASE_URL=postgres:///grantmaking_example
echo "Example Foundation"
crm duplicates scan >/dev/null
check "duplicate found by domain" "$(q "select count(*) from findings where kind = 'duplicate_candidate' and status = 'pending'")" 1
crm findings accept "$(q "select id from findings where kind = 'duplicate_candidate'")" --as maya@example.org >/dev/null
check "duplicate merged away" "$(q "select count(*) from organizations where name like 'River Bend%'")" 0
check "its contact moved to the keeper" "$(q "select count(*) from roles r join organizations o on o.id = r.organization_id join contacts c on c.id = r.contact_id where o.name = 'Riverbend Health Clinic' and c.name = 'Dana Lee'")" 2
check "merge audited to Maya" "$(q "select count(*) > 0 from audit_log a join users u on u.id = a.actor_user_id where u.name = 'Maya Okafor' and a.table_name = 'organizations' and a.action = 'DELETE'")" t
crm duplicates scan >/dev/null
check "the merged people now surface as duplicates" "$(q "select count(*) from findings where kind = 'duplicate_candidate' and contact_id is not null and status = 'pending'")" 1
crm findings dismiss "$(q "select id from findings where kind = 'duplicate_candidate' and contact_id is not null")" --as maya@example.org >/dev/null
check "dismissed findings stay dismissed" "$(q "select status from findings where kind = 'duplicate_candidate' and contact_id is not null")" dismissed
crm messages run --date 2026-11-29 >/dev/null
first_run="$(q "select count(*) from activities where external_key like 'msg:%'")"
check "review assignment message queued" "$(q "select count(*) from activities where template = 'review-assigned' and external_key like 'msg:%'")" 1
check "one overdue reminder to the PI, never two" "$(q "select count(*) from activities a join activity_links l on l.activity_id = a.id join contacts c on c.id = l.contact_id where a.template = 'report-overdue' and c.name = 'Chidi Okoro'")" 1
crm messages run --date 2026-11-29 >/dev/null
check "messages never repeat" "$(q "select count(*) from activities where external_key like 'msg:%'")" "$first_run"
check "approval needed reaches both approvers" "$(q "select count(*) from activities where template = 'approval-needed' and external_key like 'msg:%'")" 2
crm messages run --date 2027-07-17 >/dev/null
check "an already-scheduled reminder is not sent twice" "$(q "select count(*) from activities a join activity_links l on l.activity_id = a.id join reports r on r.id = l.report_id where a.template = 'report-due' and r.name = 'rhc-y1'")" 1
check "queued messages are activities with a due date" "$(q "select count(*) from activities where external_key like 'msg:%' and status = 'scheduled' and due_date is not null and activity_date is null")" "$(q "select count(*) from activities where external_key like 'msg:%'")"
q "insert into connection (key, kind, provider, settings, is_enabled, service_user_id) select 'website', 'web_forms', 'Website', '{\"strategic_area_name\": \"Health Access\", \"form_key\": \"website-inquiry\"}', true, id from users where name = 'Website Inquiries'" >/dev/null
crm web inquiry --file "$here/test/fixtures/communications/inquiry-new-org.json" >/dev/null
check "a new organization from the website waits for a person" "$(q "select count(*) from findings where kind = 'new_organization' and status = 'pending'")" 1
crm findings accept "$(q "select id from findings where kind = 'new_organization'")" --as maya@example.org >/dev/null
check "accepting adds it and makes it the recipient" "$(q "select o.name from findings f join engagements e on e.id = f.engagement_id join organizations o on o.id = e.organization_id where f.kind = 'new_organization'")" "Lamar Valley Youth Soccer"
check "the person now works there" "$(q "select count(*) from roles r join contacts c on c.id = r.contact_id join organizations o on o.id = r.organization_id where c.name = 'Rosa Alvarez' and o.name = 'Lamar Valley Youth Soccer'")" 1

export DB=grantmaking_riverbend DATABASE_URL=postgres:///grantmaking_riverbend
echo "Riverbend Family Foundation"
q "update engagements set start_date = '2027-01-15', end_date = '2030-01-14' where grant_code = 'RFF-00107'" >/dev/null
q "insert into reviews (name, engagement_id, reviewer_id, type, step, outcome, requested_date, completed_date, recommended_amount) select 'Executive', e.id, c.id, 'approval', 'executive', 'approved', '2026-11-20', '2026-11-28', 90000 from engagements e, contacts c where e.grant_code = 'RFF-00107' and c.name = 'Eleanor Hale'" >/dev/null
q "update engagements set stage = 'approved' where grant_code = 'RFF-00107'" >/dev/null
crm schedules build --grant RFF-00107 --as eleanor@riverbendfamily.example >/dev/null
check "three yearly payments" "$(q "select count(*) || ' ' || sum(amount) from disbursements d join engagements e on e.id = d.engagement_id where e.grant_code = 'RFF-00107'")" "3 90000.00"
check "check-ins, then a final" "$(q "select string_agg(type, ',' order by due_date) from reports r join engagements e on e.id = r.engagement_id where e.grant_code = 'RFF-00107'")" "check_in,check_in,final"
crm schedules build --grant RFF-00107 --as eleanor@riverbendfamily.example >/dev/null
check "building twice adds nothing" "$(q "select count(*) from disbursements d join engagements e on e.id = d.engagement_id where e.grant_code = 'RFF-00107'")" 3
crm messages run --date 2027-02-09 >/dev/null
check "check-in invitations use Riverbend's template" "$(q "select count(*) > 0 from activities where template = 'checkin-scheduled'")" t

if [ "${1:-}" = "--live" ]; then
  export DB=grantmaking_example DATABASE_URL=postgres:///grantmaking_example
  echo "Live public data"
  crm profiles add --ein 14-2007220 --as maya@example.org >/dev/null
  check "filings pulled from ProPublica" "$(q "select count(*) > 5 from filings f join identifiers i on i.organization_id = f.organization_id where i.value = '14-2007220'")" t
  crm findings accept "$(q "select f.id from findings f join identifiers i on i.organization_id = f.organization_id where i.value = '14-2007220' and f.source = 'propublica'")" --as maya@example.org >/dev/null
  check "accepted IRS codes derive tax status" "$(q "select tax_status from organization_summary where ein = '14-2007220'")" "Public Charity"
  crm checks run >/dev/null
  check "listed in Publication 78" "$(q "select count(*) from findings f join identifiers i on i.organization_id = f.organization_id where i.value = '14-2007220' and f.source = 'irs_pub_78' and f.status = 'informational'")" 1
  check "everyone screened" "$(q "select count(*) = 0 from organizations o where not is_own_entity and not exists (select 1 from findings f where f.organization_id = o.id and f.kind = 'sanctions_screen')")" t
fi
echo "Connection areas (each on a fresh copy of the sample)"
[ "$("$here/../database/build.sh" 2>&1 | grep -c "ALL CHECKS PASSED")" = 2 ] || { echo "rebuild failed"; exit 1; }
for area in communications finance-identity documents exchange; do
  out="$("$here/test/$area.sh" ${1:-} 2>&1)" || { echo "$out" | tail -20; echo "  FAIL $area"; exit 1; }
  echo "  ok  $area: $(echo "$out" | grep -c "^  ok") checks"
done
echo "ALL UTILITY CHECKS PASSED"
