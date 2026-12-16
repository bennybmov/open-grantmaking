#!/usr/bin/env bash
# Data Exchange (import and export) and Funding Landscape, end to end, on a private copy of the Example Foundation sample.
#   utilities/test/exchange.sh           offline, from fixtures
#   utilities/test/exchange.sh --live    also reads a real foundation's return from the IRS e-file batches
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
DB=gm_exchange_example
export DATABASE_URL="postgres:///$DB"
out="$(mktemp -d)"
dropdb --if-exists "$DB" 2>/dev/null
for i in 1 2 3 4 5 6 7 8 9 10; do createdb -T grantmaking_example "$DB" 2>/dev/null && break; sleep 3; done
trap 'dropdb --if-exists "$DB" 2>/dev/null; rm -rf "$out"' EXIT
crm() { (cd "$here" && node src/cli.ts "$@"); }
q() { psql -X -Atq -d "$DB" -c "set search_path = crm" -c "$1" | tail -1; }
check() { if [ "$2" = "$3" ]; then echo "  ok  $1"; else echo "  FAIL $1: expected $3, got $2"; exit 1; fi; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
CSV="$here/test/fixtures/exchange/grants.csv"

echo "Import from a spreadsheet"
before="$(q "select (select count(*) from organizations) || '/' || (select count(*) from engagements) || '/' || (select count(*) from findings)")"
dry="$(crm import run --mapping "$here/mappings/generic-csv.json" --file "$CSV")"
check "dry run plans three grants" "$(echo "$dry" | json "d['engagements']['created']")" 3
check "dry run writes nothing" "$(q "select (select count(*) from organizations) || '/' || (select count(*) from engagements) || '/' || (select count(*) from findings)")" "$before"
crm import run --mapping "$here/mappings/generic-csv.json" --file "$CSV" --apply >/dev/null
check "new organizations created with import keys" "$(q "select count(*) from organizations where external_key like 'import:generic-csv:%'")" 2
check "existing organization matched by EIN, not duplicated" "$(q "select count(*) from organizations where name ilike '%riverbend health%'")" 1
check "grant attached by domain match" "$(q "select o.name from engagements e join organizations o on o.id = e.organization_id where e.external_key = 'import:generic-csv:engagements:G-1005'")" "Riverbend Health Clinic"
check "existing contact matched by email" "$(q "select count(*) from contacts where lower(email) = 'dana.lee@riverbendhealth.example'")" 1
check "every imported grant has an import key" "$(q "select count(*) from engagements where external_key like 'import:generic-csv:%'")" 3
check "ambiguous organization held for a person" "$(q "select count(*) from findings where source = 'import' and kind = 'duplicate_candidate' and status = 'pending'")" 1
check "unknown stage value held for a person" "$(q "select count(*) from findings where source = 'import' and summary like '%On Ice%'")" 1
check "nothing from the ambiguous row landed" "$(q "select count(*) from contacts where email = 'pat@deltaclinics.example'")" 0
check "requested amount from the imported budget line" "$(q "select requested_amount from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:generic-csv:engagements:G-1001'")" "60000.00"
check "history rule: closed date is the source's status date" "$(q "select closed_date from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:generic-csv:engagements:G-1001'")" "2025-12-15"
check "approval date from the imported approval" "$(q "select approved_date from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:generic-csv:engagements:G-1001'")" "2024-01-10"
check "accepted report dated from the source" "$(q "select accepted_date from report_tracker r join reports x on x.id = r.id where x.external_key = 'import:generic-csv:reports:G-1001'")" "2026-01-28"
crm import run --mapping "$here/mappings/generic-csv.json" --file "$CSV" --apply >/dev/null
check "rerun adds nothing" "$(q "select count(*) from engagements where external_key like 'import:generic-csv:%'")" 3

echo "Import from related Salesforce files (one per object, linked by ids)"
SF="$here/test/fixtures/exchange/salesforce"
crm import run --mapping "$here/mappings/salesforce-csv.json" --file "$SF" --apply >/dev/null
check "accounts, contacts and opportunities from separate files" "$(q "select (select count(*) from organizations where external_key like 'import:salesforce-csv:%') || '/' || (select count(*) from contacts where external_key like 'import:salesforce-csv:%') || '/' || (select count(*) from engagements where external_key like 'import:salesforce-csv:%')")" "5/6/6"
check "first and last name columns joined" "$(q "select count(*) from contacts where external_key like 'import:salesforce-csv:%' and name = first_name || ' ' || last_name")" 6
check "payments linked to their opportunities by id" "$(q "select sum(amount) from disbursements where external_reference like 'import:salesforce-csv:%' and status = 'paid'")" "150000.00"
check "a closed grant with an unpaid payment is held for a person" "$(q "select count(*) from findings where source = 'import' and name like '%complete but has unpaid payments'")" 1
crm import run --mapping "$here/mappings/salesforce-csv.json" --file "$SF" --apply >/dev/null
check "rerun of related files adds nothing" "$(q "select count(*) from engagements where external_key like 'import:salesforce-csv:%'")" 6

echo "Import from Airtable (recorded pages)"
FIXTURES="$here/test/fixtures/exchange" crm import run --mapping "$here/mappings/airtable-example.json" --apply >/dev/null
check "both pages of organizations read" "$(q "select count(*) from organizations where external_key like 'import:airtable-example:%'")" 2
check "linked records and program lookup" "$(q "select strategic_area || ' ' || recipient from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:airtable-example:engagements:recE1'")" "Health Access Upper Valley Food Hub"
check "payments linked to their grants" "$(q "select paid_amount || ' of ' || committed_amount from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:airtable-example:engagements:recE1'")" "20000.00 of 40000.00"
check "history rule: Airtable's Stage Date" "$(q "select closed_date from engagement_summary s join engagements e on e.id = s.id where e.external_key = 'import:airtable-example:engagements:recE2'")" "2025-10-30"
check "acceptance date from Airtable" "$(q "select accepted_date from report_tracker where name = 'Roof final report'")" "2025-10-20"

echo "Export"
awarded="$(q "select count(*) from engagement_summary where stage_anchor in ('approved', 'active', 'paused', 'complete')")"
r="$(crm export 360giving --out "$out/360.json")"
check "360Giving passes the schema" "$(echo "$r" | json "d['valid']")" True
check "360Giving has every awarded grant" "$(echo "$r" | json "d['grants']")" "$awarded"
check "a grant in pounds reports pounds" "$(python3 -c "import json; g=[x for x in json.load(open('$out/360.json'))['grants'] if x['title'].startswith('River restoration')][0]; print(g['currency'], g['amountAwarded'])")" "GBP 126400"
check "recipients carry org-id identifiers" "$(python3 -c "import json; g=[x for x in json.load(open('$out/360.json'))['grants'] if x['id'].endswith('EXF-00100')][0]; print(g['recipientOrganization'][0]['id'])")" "US-EIN-001234567"
r="$(crm export candid --out "$out/candid.csv")"
check "Candid has one row per awarded grant" "$(echo "$r" | json "d['rows']")" "$awarded"
check "Candid support strategy via the crosswalk" "$(grep '^EXF-00100,' "$out/candid.csv" | python3 -c "import csv,sys; print(next(csv.reader(sys.stdin))[16])")" "UN000000"
r="$(crm export iati --out "$out/iati.xml")"
check "IATI has every awarded grant" "$(echo "$r" | json "d['activities']")" "$awarded"
check "IATI is well-formed XML" "$(xmllint --noout "$out/iati.xml" && echo yes)" yes

echo "Funding Landscape (recorded returns)"
FIXTURES="$here/test/fixtures/exchange" crm landscape funder --ein 00-9000022 >/dev/null
FIXTURES="$here/test/fixtures/exchange" crm landscape funder --ein 00-4567890 >/dev/null
check "990-PF recipients matched by name and state" "$(q "select count(*) from findings where external_key like 'finding:landscape:009000022:2025:%'")" 2
check "Schedule I recipient matched by EIN" "$(q "select o.name from findings f join organizations o on o.id = f.organization_id where f.external_key like 'finding:landscape:004567890:2025:%'")" "Delta Clinic Network"
check "unmatched recipients kept as evidence" "$(q "select jsonb_array_length(payload -> 'unmatched') from findings where external_key = 'finding:landscape:009000022:2025'")" 1
rhc="$(q "select id from organizations where name = 'Riverbend Health Clinic'")"
check "who funds Riverbend Health Clinic" "$(crm landscape who-funds --org "$rhc" | json "d[0]['funder_in_crm'] + ' ' + d[0]['amount']")" "Hale Family Foundation 25000"

if [ "${1:-}" = "--live" ]; then
  echo "Funding Landscape (live, IRS e-file)"
  r="$(crm landscape funder --ein 84-0474837)"
  check "a real 990-PF read from the IRS batch" "$(echo "$r" | json "d['grants'] > 50")" True
  name="$(q "select payload -> 'unmatched' -> 0 ->> 'name' from findings where external_key like 'finding:landscape:840474837:%' and organization_id is null")"
  state="$(q "select payload -> 'unmatched' -> 0 ->> 'state' from findings where external_key like 'finding:landscape:840474837:%' and organization_id is null")"
  q "insert into organizations (name, type, state_or_region, country) values ('$(echo "$name" | sed "s/'/''/g")', 'nonprofit', '$state', 'US')" >/dev/null
  crm landscape funder --ein 84-0474837 >/dev/null
  check "a real recipient matched once it is in the CRM" "$(q "select count(*) from findings where external_key like 'finding:landscape:840474837:%:%'")" 1
fi
echo "ALL EXCHANGE CHECKS PASSED"
