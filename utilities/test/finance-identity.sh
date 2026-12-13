#!/usr/bin/env bash
# End-to-end test of Sign-In, HR Sync, Accounting and ERP, and Payment Processing in fixture mode,
# on a throwaway copy of the Example Foundation sample. Needs the sample built first (database/build.sh).
#   utilities/test/finance-identity.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PATH"
export DB=gm_finance_example DATABASE_URL=postgres:///gm_finance_example FIXTURES="$here/test/fixtures/finance-identity"
dropdb --if-exists "$DB" >/dev/null 2>&1
createdb -T grantmaking_example "$DB"
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1' EXIT
tmp="$(mktemp -d)"
crm() { (cd "$here" && node src/cli.ts "$@"); }
q() { psql -X -Atq -d "$DB" -c "set search_path = crm" -c "$1" | tail -1; }
check() { if [ "$2" = "$3" ]; then echo "  ok  $1"; else echo "  FAIL $1: expected $3, got $2"; exit 1; fi; }

# Connections a funder would switch on. Settings only; secrets come from the environment and fixtures stand in for them here.
q "insert into connection (key, kind, provider, settings, is_enabled) values
   ('entra', 'sign_in', 'Microsoft Entra ID', '{}', true), ('okta', 'sign_in', 'Okta', '{\"domain\": \"example.okta.com\"}', true),
   ('bamboohr', 'hr', 'BambooHR', '{\"subdomain\": \"examplefdn\"}', true), ('rippling', 'hr', 'Rippling', '{}', true),
   ('xero', 'accounting', 'Xero', '{\"tenantId\": \"fixture-tenant\"}', true),
   ('billcom', 'payments', 'BILL', '{\"organizationId\": \"00801FIXTURE\", \"fundingAccountId\": \"bac01FIXTURE\"}', true),
   ('bankfile', 'payments', 'Bank file', '{}', true)" >/dev/null
q "update connection set settings = '{\"realmId\": \"9130354000000000\"}' where key = 'quickbooks'" >/dev/null
q "insert into finance_mapping (applies_to, match_value, gl_account, fund, department) values ('grant_type', 'project', '7150', 'Unrestricted', 'Programs')" >/dev/null

echo "HR Sync"
crm hr sync --file "$FIXTURES/employees.csv" > "$tmp/hr.json"
check "the new hire becomes a contact" "$(q "select count(*) from contacts where email = 'jordan.kim@example.org'")" 1
check "staff status comes from the Employee role" "$(q "select is_staff || ' ' || title from contact_summary where email = 'jordan.kim@example.org'")" "true Program Associate"
check "manager chain recorded" "$(q "select m.name from contact_relationships r join contacts a on a.id = r.from_contact_id join contacts m on m.id = r.to_contact_id where a.email = 'jordan.kim@example.org' and r.relationship = 'reports_to'")" "Sam Ortiz"
check "the leaver's role has ended" "$(q "select end_date from roles r join contacts c on c.id = r.contact_id where c.email = 'tom@example.org' and r.role = 'employee'")" 2026-10-31
check "the leaver is no longer staff" "$(q "select is_staff from contact_summary where email = 'tom@example.org'")" f
check "the leaver's access is removed" "$(q "select status from users where name = 'Tom Reyes'")" deactivated
check "HR employee IDs recorded" "$(q "select count(*) from identifiers where scheme = 'HR-EMPLOYEE'")" 6
check "title is never stored on the contact" "$(q "select count(*) from information_schema.columns where table_schema = 'crm' and table_name = 'contacts' and column_name in ('title', 'is_staff')")" 0
check "HR Sync is named in the audit log" "$(q "select count(*) > 0 from audit_log a join users u on u.id = a.actor_user_id where u.name = 'HR Sync'")" t
before="$(q "select count(*) from contacts")"
crm hr sync --connection bamboohr >/dev/null
crm hr sync --connection rippling >/dev/null
crm hr sync --file "$FIXTURES/employees.csv" >/dev/null
check "BambooHR, Rippling and a rerun create nobody new" "$(q "select count(*) from contacts")" "$before"
check "one Employee role per person, not one per run" "$(q "select count(*) from roles r join contacts c on c.id = r.contact_id where c.email = 'jordan.kim@example.org' and r.role = 'employee'")" 1

echo "Sign-In"
crm signin sync --connection google > "$tmp/signin.json"
check "suspended in Google: deactivated" "$(q "select status from users where name = 'Sam Ortiz'")" deactivated
check "deleted from Google: deactivated" "$(q "select status from users where name = 'Priya Nair'")" deactivated
check "outside accounts are left alone" "$(q "select status from users where name = 'Owen Hart'")" active
check "matched by email, stable subject stored" "$(q "select sign_in_subject from users where name = 'Maya Okafor'")" "google|104100000000000000001"
check "a new staff account is proposed, not created" "$(q "select count(*) from findings where status = 'pending' and proposed_changes ? '_create_user'")" 1
check "no user created yet" "$(q "select count(*) from users u join contacts c on c.id = u.contact_id where c.email = 'jordan.kim@example.org'")" 0
crm signin create-user "$(q "select id from findings where proposed_changes ? '_create_user'")" --as maya@example.org >/dev/null
check "accepting creates an invited user tied to the HR contact" "$(q "select u.status || ' ' || (c.source = 'hr_system') from users u join contacts c on c.id = u.contact_id where c.email = 'jordan.kim@example.org'")" "invited true"
check "with no access roles" "$(q "select count(*) from user_access_roles r join users u on u.id = r.user_id where u.name = 'Jordan Kim'")" 0
check "resolve at login by subject" "$(crm signin resolve --provider google --subject 104100000000000000001 | grep -c '\"name\": \"Maya Okafor\"')" 1
check "a deactivated user cannot sign in" "$(crm signin resolve --provider google --email sam@example.org)" "No user"
crm signin sync --connection entra >/dev/null
check "Entra ID matches the same people" "$(q "select sign_in_subject from users where name = 'Lena Brooks'")" "microsoft_entra_id|87d349ed-44d7-43e1-9a83-5f2406dee5bd"
crm signin sync --connection okta >/dev/null
check "suspended in Okta: deactivated" "$(q "select status from users where name = 'Lena Brooks'")" deactivated

echo "Accounting and ERP"
q "update disbursements set status = 'approved' where name in ('Valley Youth Project general support payment 2', 'Fellowship stipend 2', 'Green Corridor year 2')" >/dev/null
crm accounting push --connection quickbooks > "$tmp/push.json"
check "approved payments posted as bills" "$(q "select count(*) from disbursements where external_reference like 'qbo:%' and status = 'processing'")" 3
check "blank payee with a fiscal sponsor: the sponsor is the vendor" "$(q "select count(*) from identifiers i join organizations o on o.id = i.organization_id where o.name = 'Commonfield Fiscal Partners' and i.scheme = 'ACCOUNTING-VENDOR'")" 1
check "a person paid directly is their own vendor" "$(q "select count(*) from identifiers i join contacts c on c.id = i.contact_id where c.name = 'Nia Thompson' and i.scheme = 'ACCOUNTING-VENDOR'")" 1
check "a payment with only a grant-type mapping still posts" "$(grep -c 'Fellowship stipend 2' "$tmp/push.json")" 1
q "insert into reports (name, engagement_id, type, status, period_start_date, period_end_date, due_date, releases_disbursement_id)
   select 'gct-y1', engagement_id, 'annual', 'upcoming', '2026-04-01', '2027-03-31', '2027-04-30', id from disbursements where name = 'Green Corridor year 2'" >/dev/null
crm accounting pull --connection quickbooks > "$tmp/pull.json"
check "paid in QuickBooks: paid here with the ledger's date" "$(q "select status || ' ' || paid_date from disbursements where name = 'Valley Youth Project general support payment 2'")" "paid 2026-12-01"
check "voided in QuickBooks: voided here" "$(q "select status from disbursements where name = 'Fellowship stipend 2'")" voided
check "the payment gate refuses a paid bill whose report is outstanding" "$(q "select status from disbursements where name = 'Green Corridor year 2'")" processing
check "and the refusal is reported" "$(grep -c 'waiting on a report' "$tmp/pull.json")" 1
q "update disbursements set status = 'approved' where name = 'Sandhills Care Collective general support payment 2'" >/dev/null
crm accounting push --connection xero >/dev/null
crm accounting pull --connection xero >/dev/null
check "Xero bill paid" "$(q "select status || ' ' || paid_date from disbursements where name = 'Sandhills Care Collective general support payment 2'")" "paid 2026-12-04"
q "update disbursements set status = 'approved' where name = 'Mississippi Wetlands Restoration general support payment 2'" >/dev/null
crm accounting export --file "$tmp/ap-batch.csv" >/dev/null
check "AP batch file written" "$(tail -n +2 "$tmp/ap-batch.csv" | wc -l | tr -d ' ')" 1
check "the batch carries no bank details" "$(head -1 "$tmp/ap-batch.csv" | grep -ci 'account_number\|routing')" 0
ref="$(q "select substr(external_reference, 5) from disbursements where name = 'Mississippi Wetlands Restoration general support payment 2'")"
printf "reference,paid_date,amount,status\n%s,2026-12-05,47500,paid\n" "$ref" > "$tmp/paid.csv"
crm accounting import --file "$tmp/paid.csv" >/dev/null
check "paid file imported" "$(q "select status || ' ' || paid_date from disbursements where name = 'Mississippi Wetlands Restoration general support payment 2'")" "paid 2026-12-05"

echo "Payment Processing"
q "insert into identifiers (organization_id, scheme, value) select id, 'ACCOUNTING-VENDOR', 'billcom:00901HPC' from organizations where name = 'High Plains Community Health'" >/dev/null
q "update disbursements set status = 'approved' where name = 'Telehealth for Keith County payment 2'" >/dev/null
crm payments submit --connection billcom >/dev/null
check "submitted to BILL under its vendor ID" "$(q "select status || ' ' || external_reference from disbursements where name = 'Telehealth for Keith County payment 2'")" "processing billcom:009PAY00000001"
crm payments status --connection billcom >/dev/null
check "a failed payment is marked failed with the reason" "$(q "select status || ' | ' || notes from disbursements where name = 'Telehealth for Keith County payment 2'")" "failed | Failed 2026-12-02: Receiving account closed (R02)"
q "update disbursements set status = 'approved' where name = 'Community flood readiness, phase 2 payment 2'" >/dev/null
crm payments submit --connection bankfile > "$tmp/submit.json"
check "no vendor ID: skipped and reported" "$(grep -c 'has no vendor ID' "$tmp/submit.json")" 1
q "insert into identifiers (organization_id, scheme, value) select id, 'ACCOUNTING-VENDOR', 'bankfile:CRA-01' from organizations where name = 'Coastal Resilience Alliance'" >/dev/null
crm payments submit --connection bankfile --file "$tmp/instructions.csv" >/dev/null
check "instruction file names the vendor ID only" "$(head -1 "$tmp/instructions.csv")" "reference,vendorId,payeeName,amount,date,memo"
ref="$(q "select substr(external_reference, 10) from disbursements where name = 'Community flood readiness, phase 2 payment 2'")"
printf "reference,status,date,reason\n%s,returned,2026-12-08,Invalid account number (R03)\n" "$ref" > "$tmp/returns.csv"
crm payments import --file "$tmp/returns.csv" >/dev/null
check "a returned payment is marked returned with the reason" "$(q "select status || ' | ' || notes from disbursements where name = 'Community flood readiness, phase 2 payment 2'")" "returned | Returned 2026-12-08: Invalid account number (R03)"
check "every change named its service account" "$(q "select count(distinct u.name) from audit_log a join users u on u.id = a.actor_user_id where u.name in ('Sign-In', 'HR Sync', 'Accounting and ERP', 'Payment Processing')")" 4
echo "ALL FINANCE AND IDENTITY CHECKS PASSED"
