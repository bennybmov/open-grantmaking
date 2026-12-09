#!/usr/bin/env bash
# Document Storage, Document Generation and E-Signature, end to end, on a private copy of Example Foundation,
# with every provider answered from recorded payloads in test/fixtures/documents.
#   utilities/test/documents.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PATH"
export DB=gm_docs_example DATABASE_URL=postgres:///gm_docs_example FIXTURES="$here/test/fixtures/documents"
out="$(mktemp -d)"
dropdb --if-exists "$DB" >/dev/null 2>&1 || true
for i in 1 2 3 4 5; do createdb -T grantmaking_example "$DB" 2>/dev/null && break; sleep 3; done
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1; rm -rf "$out"' EXIT
crm() { (cd "$here" && node src/cli.ts "$@"); }
q() { psql -X -Atq -d "$DB" -c "set search_path = crm" -c "$1" | tail -1; }
check() { if [ "$2" = "$3" ]; then echo "  ok  $1"; else echo "  FAIL $1: expected $3, got $2"; exit 1; fi; }
json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const o=JSON.parse(s);console.log($1)})"; }

psql -X -q -d "$DB" <<'SQL'
set search_path = crm;
insert into connection (key, kind, provider, settings, is_enabled, service_user_id) values
  ('drive', 'document_storage', 'Google Drive', '{"root_folder_id": "grants-root"}', true, (select id from users where name = 'Document Storage')),
  ('sharepoint', 'document_storage', 'SharePoint', '{"drive_id": "b!d-1", "root_folder_id": "sp-root"}', true, (select id from users where name = 'Document Storage')),
  ('sharepoint-delta', 'document_storage', 'SharePoint', '{"drive_id": "b!d-1", "root_folder_id": "sp-root-delta", "use_delta": true, "root_path": "Grants"}', true, null),
  ('box', 'document_storage', 'Box', '{"root_folder_id": "0"}', true, null),
  ('dropboxsign', 'e_signature', 'Dropbox Sign', '{"test_mode": true, "our_signer_email": "maya@example.org", "our_signer_name": "Maya Okafor"}', true, (select id from users where name = 'E-Signature'));
update connection set settings = '{"base_uri": "https://demo.docusign.net", "account_id": "6c2e4b10-0000-4a1b-9c3d-000000000001", "our_signer_email": "maya@example.org", "our_signer_name": "Maya Okafor"}',
  service_user_id = (select id from users where name = 'E-Signature') where key = 'docusign';
-- Two applicants approved for this test, each with a signatory, a payment schedule and the funder's approval.
insert into contacts (name, first_name, last_name, email) values ('Marie Dupre', 'Marie', 'Dupre', 'marie@bayouwaterkeepers.example'), ('Luis Ortega', 'Luis', 'Ortega', 'luis@mesasolar.example');
insert into roles (contact_id, engagement_id, role, title, is_primary)
  select c.id, e.id, 'signatory', t, true from (values ('Marie Dupre', 'EXF-00112', 'Executive Director'), ('Luis Ortega', 'EXF-00113', 'Board Chair')) v(n, g, t)
  join contacts c on c.name = v.n join engagements e on e.grant_code = v.g;
update engagements set start_date = '2027-02-01', end_date = '2029-01-31' where grant_code in ('EXF-00112', 'EXF-00113');
insert into reviews (name, engagement_id, reviewer_id, type, step, outcome, requested_date, completed_date, recommended_amount)
  select 'Executive', e.id, (select id from contacts where name = 'Maya Okafor'), 'approval', 'executive', 'approved', '2026-11-20', '2026-11-28', a
  from (values ('EXF-00112', 150000), ('EXF-00113', 120000)) v(g, a) join engagements e on e.grant_code = v.g;
insert into disbursements (name, engagement_id, type, status, amount, scheduled_date)
  select v.n, e.id, 'cash', 'planned', v.a, v.d::date from (values ('Bayou year 1', 'EXF-00112', 75000, '2027-02-15'), ('Bayou year 2', 'EXF-00112', 75000, '2028-02-15'),
                                                         ('Mesa year 1', 'EXF-00113', 120000, '2027-02-15')) v(n, g, a, d) join engagements e on e.grant_code = v.g;
SQL

echo "Document Storage"
r=$(crm storage sync --connection drive)
check "Drive: six new documents" "$(echo "$r" | json o.created)" 6
check "Drive: the archived copy of the audit is linked, not duplicated" "$(echo "$r" | json o.linked_existing)" 1
check "Drive: the root file and the policies folder are left alone" "$(echo "$r" | json o.skipped)" 2
check "audit linked to the grant and its recipient" "$(q "select count(*) from documents d join document_links l on l.document_id = d.id where d.external_key = 'storage:google_drive:1rhcAuditE2' and (l.engagement_id is not null or l.organization_id is not null)")" 2
check "types read from file names" "$(q "select string_agg(type, ',' order by name) from documents where external_key like 'storage:google_drive:%'")" "board_list,insurance_certificate,determination_letter,audit,agreement,report"
check "a file in a grant's subfolder still belongs to the grant" "$(q "select e.grant_code from documents d join document_links l on l.document_id = d.id join engagements e on e.id = l.engagement_id where d.name = 'Year 1 Report draft.docx'")" EXF-00100
r=$(crm storage sync --connection drive)
check "syncing again creates nothing" "$(echo "$r" | json "o.created+'/'+o.updated")" "0/6"
r=$(crm storage sync --connection sharepoint)
check "SharePoint: grant folder files in, board folder ignored" "$(echo "$r" | json "o.created+'/'+o.skipped")" "2/1"
check "SharePoint: equivalency determination typed" "$(q "select type from documents where external_key = 'storage:sharepoint:01GCTED'")" determination_letter
r=$(crm storage sync --connection sharepoint-delta)
check "SharePoint delta: one live file in, deleted one skipped" "$(echo "$r" | json "o.files+'/'+o.created")" "1/1"
check "SharePoint delta: linked to the Coastal grant" "$(q "select e.grant_code from documents d join document_links l on l.document_id = d.id join engagements e on e.id = l.engagement_id where d.external_key = 'storage:sharepoint:01CRABUDGET'")" EXF-00106
r=$(crm storage sync --connection box)
check "Box: two new, the copy in a subfolder linked" "$(echo "$r" | json "o.created+'/'+o.linked_existing")" "2/1"
check "hashes kept for duplicate detection" "$(q "select count(*) from documents where external_key like 'storage:%' and file_hash is not null")" 11

q "update documents set expiration_date = current_date + 30 where external_key = 'storage:google_drive:1rhcCoiF5'" >/dev/null
q "update documents set expiration_date = current_date - 5 where external_key = 'storage:google_drive:1nuDetM2'" >/dev/null
expected=$(q "select count(*) from documents where expiration_date between current_date and current_date + 60")
r=$(crm storage expiring --days 60)
check "one task per expiring document" "$(q "select count(*) from activities where external_key like 'task:expiring:%'")" "$expected"
check "the certificate task goes to the relationship owner" "$(q "select c.name from activities a join contacts c on c.id = a.assigned_to_id where a.external_key = 'task:expiring:' || (select id from documents where external_key = 'storage:google_drive:1rhcCoiF5')")" "Sam Ortiz"
check "past documents marked expired" "$(q "select status from documents where external_key = 'storage:google_drive:1nuDetM2'")" expired
crm storage expiring --days 60 >/dev/null
check "expiry tasks are never repeated" "$(q "select count(*) from activities where external_key like 'task:expiring:%'")" "$expected"

echo "Document Generation"
r=$(crm docgen award --grant EXF-00100 --as sam@example.org --out "$out")
f=$(echo "$r" | json "o.link.replace('file://','')")
check "award letter written" "$(test -s "$f" && echo yes)" yes
check "award letter states the approved amount" "$(grep -c '\$300,000' "$f")" 1
check "award letter greets the signatory" "$(grep -c 'Dear Dana' "$f")" 1
check "award letter lists the real payment dates" "$(grep -c '15 July 2026' "$f")" 1
check "award letter on record, linked to the grant" "$(q "select count(*) from documents d join document_links l on l.document_id = d.id join engagements e on e.id = l.engagement_id where e.grant_code = 'EXF-00100' and d.external_key like 'docgen:award:%'")" 1
r=$(crm docgen decline --grant EXF-00101 --as sam@example.org --out "$out")
f=$(echo "$r" | json "o.link.replace('file://','')")
check "decline letter names the organization and the reason" "$(grep -c 'Delta Clinic Network' "$f")/$(grep -c 'capacity' "$f")" "2/1"
check "no agreement without an approval" "$(crm docgen agreement --grant EXF-00114 --as sam@example.org --out "$out" 2>&1 | grep -c 'no approved amount')" 1
check "no decline letter for a grant that is not declined" "$(crm docgen decline --grant EXF-00100 --as sam@example.org --out "$out" 2>&1 | grep -c 'not declined')" 1
r=$(crm docgen agreement --grant EXF-00112 --as lena@example.org --out "$out")
agr=$(echo "$r" | json o.agreement); f=$(echo "$r" | json "o.link.replace('file://','')")
check "agreement draft created" "$(q "select status from agreements where id = '$agr'")" drafting
check "agreement carries the approved amount and both signers" "$(grep -c '\$150,000' "$f")/$(grep -c 'Marie Dupre' "$f")/$(grep -c 'Maya Okafor' "$f")" "1/1/1"
check "agreement document linked to the agreement" "$(q "select count(*) from document_links where agreement_id = '$agr'")" 1
r=$(crm docgen agreement --grant EXF-00112 --as lena@example.org --out "$out")
check "regenerating makes version 2 of the same draft" "$(echo "$r" | json "o.version+'/'+(o.agreement==='$agr')")" "2/true"
check "version 2 points to version 1" "$(q "select count(*) from documents where external_key like 'docgen:agreement:%:v2' and previous_version_id is not null")" 1

echo "E-Signature"
r=$(crm esign send --agreement "$agr" --as lena@example.org)
check "DocuSign: grantee signs first, then the funder" "$(echo "$r" | json "o.signers.join('|')")" "1. Marie Dupre|2. Maya Okafor"
check "agreement sent with the envelope as its key" "$(q "select status || ' ' || external_key from agreements where id = '$agr'")" "sent esign:docusign:8a5b1c2d-0001-4e2f-9a77-3c1d2e4f5a6b"
check "the request to sign is an activity to the signatory" "$(q "select count(*) from activities a join activity_links l on l.activity_id = a.id join contacts c on c.id = l.contact_id where a.external_key like 'esign-sent:%' and c.name = 'Marie Dupre'")" 1
check "a sent agreement cannot be sent again" "$(crm esign send --agreement "$agr" --as lena@example.org 2>&1 | grep -c 'only a drafting agreement')" 1
r=$(crm esign poll)
check "poll: completed" "$(q "select status || ' ' || executed_date from agreements where id = '$agr'")" "executed 2026-11-29"
check "signed PDF saved and linked to agreement and grant" "$(q "select count(*) from documents d join document_links l on l.document_id = d.id where d.external_key like 'esign-doc:docusign:%' and (l.agreement_id = '$agr' or l.engagement_id is not null)")" 2
check "signed PDF on disk" "$(f=$(q "select replace(link, 'file://', '') from documents where external_key like 'esign-doc:docusign:%'"); head -c 5 "$f")" "%PDF-"
check "executed agreement cannot be edited" "$(psql -X -q -d "$DB" -c "update crm.agreements set key_terms = 'changed' where id = '$agr'" 2>&1 | grep -c 'is executed; record a change as an amendment')" 1
r=$(crm docgen agreement --grant EXF-00113 --as lena@example.org --out "$out"); mesa=$(echo "$r" | json o.agreement)
crm esign send --agreement "$mesa" --as lena@example.org --connection dropboxsign >/dev/null
check "Dropbox Sign: sent" "$(q "select external_key from agreements where id = '$mesa'")" "esign:dropboxsign:fa5c8a0b0f492d768749333ad6fcc214c111e967"
crm esign poll >/dev/null
check "declined: back to drafting with its key cleared" "$(q "select status || ' ' || coalesce(external_key, 'none') from agreements where id = '$mesa'")" "drafting none"
check "declined: a note on the agreement" "$(q "select count(*) from activities a join activity_links l on l.activity_id = a.id where l.agreement_id = '$mesa' and a.name like 'Signature declined%'")" 1
q "update agreements set external_key = 'agreement:manual-import-7' where id = '$mesa'" >/dev/null
check "never overwrites another machine key" "$(crm esign send --agreement "$mesa" --as lena@example.org 2>&1 | grep -c 'already has machine key agreement:manual-import-7')" 1

echo "Google Docs"
q "insert into connection (key, kind, provider, settings, is_enabled) values ('gdocs', 'document_generation', 'Google Docs', '{\"templates\": {\"award-letter\": \"1TmplAwardLetterDoc\"}, \"output_folder_id\": \"1GeneratedFolder\"}', true)" >/dev/null
r=$(crm docgen award --grant EXF-00102 --as sam@example.org)
check "Google Docs: copy of the funder's template" "$(echo "$r" | json "o.provider+' '+o.link")" "google_docs https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit"
echo "ALL DOCUMENT CHECKS PASSED"
