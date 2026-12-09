#!/usr/bin/env bash
# Grant communications capture: email and calendar (Gmail and Microsoft Graph), signatures, website inquiries.
# Runs in fixture mode on its own copy of the Example Foundation database, then drops the copy.
#   utilities/test/communications.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PATH"
export FIXTURES="$here/test/fixtures/communications"
DB=gm_comms_example
export DATABASE_URL="postgres:///$DB"
crm() { (cd "$here" && node src/cli.ts "$@"); }
q() { psql -X -Atq -d "$DB" -c "set search_path = crm" -c "$1" | tail -1; }
check() { if [ "$2" = "$3" ]; then echo "  ok  $1"; else echo "  FAIL $1: expected $3, got $2"; exit 1; fi; }
fresh() { dropdb --if-exists "$DB" >/dev/null 2>&1; createdb -T grantmaking_example "$DB"; }
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1' EXIT

mail_checks() {
  local provider="$1"
  local out; out="$(crm email capture)"
  check "$provider: two threads logged, one held" "$(echo "$out" | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.threads+" "+o.held+" "+o.messages)')" "2 1 3"
  check "$provider: bulk, internal and automated mail skipped" "$(echo "$out" | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(Object.values(o.skipped).reduce((a,b)=>a+b,0))')" 3
  check "$provider: one activity per thread" "$(q "select count(*) from activities where external_key like 'email:%' and source = 'email_capture'")" 2
  local t; t="$(q "select id from activities where external_key like 'email:%' and name = 'Re: Buena Vista opening date'")"
  check "$provider: grantee is the sender, staff are recipients" "$(q "select string_agg(c.name || ':' || l.party_role, ',' order by c.name) from activity_links l join contacts c on c.id = l.contact_id where l.activity_id = '$t'")" "Dana Lee:sender,Maya Okafor:recipient,Sam Ortiz:recipient"
  check "$provider: linked to her organization by domain" "$(q "select count(*) from activity_links l join organizations o on o.id = l.organization_id where l.activity_id = '$t' and o.name = 'Riverbend Health Clinic'")" 1
  check "$provider: linked to her one open grant" "$(q "select e.grant_code from activity_links l join engagements e on e.id = l.engagement_id where l.activity_id = '$t'")" "EXF-00100"
  check "$provider: whole thread kept, newest first" "$(q "select (position('Sam Ortiz' in summary) < position('Dana Lee <dana' in summary))::text from activities where id = '$t'")" true
  check "$provider: unknown senders wait for a person" "$(q "select count(*) from findings where kind = 'unknown_sender' and status = 'pending' and proposed_changes ? '_create_contact' and external_key not like 'finding:email_capture:unknown-sender%'")" 2
  check "$provider: an unknown sender at a known domain is matched to the organization" "$(q "select count(*) from findings f join organizations o on o.id = f.organization_id where f.kind = 'unknown_sender' and f.name like '%jordan.park%' and o.domains @> array['riverbendhealth.example']")" 1
  check "$provider: no organization was created" "$(q "select count(*) from organizations where name ilike '%wind farmers%' or domains @> array['windfarmers.example']")" 0
  check "$provider: cursor saved" "$(q "select settings -> 'cursors' ->> 'sam@example.org' from connection where kind = 'email' and is_enabled")" "2026-11-27T12:00:00.000Z"
  crm email capture >/dev/null
  check "$provider: running again adds nothing" "$(q "select count(*) from activities where external_key like 'email:%'")" 2

  out="$(crm email calendar)"
  check "$provider: two meetings logged" "$(q "select count(*) from activities where type = 'meeting' and source = 'calendar_capture'")" 2
  check "$provider: a past meeting is done" "$(q "select (activity_date is not null and due_date is null)::text from activities where name = 'Buena Vista site walk-through' and source = 'calendar_capture'")" true
  check "$provider: a future meeting is owed" "$(q "select (due_date = '2027-01-15' and activity_date is null)::text from activities where name = 'Coastal Resilience phase 2 kickoff'")" true
  check "$provider: attendees and the open grant linked" "$(q "select count(*) || ' ' || max(e.grant_code) from activities a join activity_links l on l.activity_id = a.id left join engagements e on e.id = l.engagement_id where a.name = 'Coastal Resilience phase 2 kickoff' and (l.party_role = 'attendee' or l.engagement_id is not null)")" "3 EXF-00106"
  check "$provider: internal and cancelled meetings skipped" "$(q "select count(*) from activities where source = 'calendar_capture' and name in ('Program team weekly', 'Cancelled: call with Delta Clinic')")" 0
  crm email calendar >/dev/null
  check "$provider: calendar again adds nothing" "$(q "select count(*) from activities where type = 'meeting' and source = 'calendar_capture'")" 2

  crm people signatures >/dev/null
  check "$provider: signature proposes phone and LinkedIn" "$(q "select proposed_changes ->> 'phone' || ' ' || (proposed_changes ->> 'linkedin') from findings where kind = 'profile' and source = 'email_signature' and name = 'Signature update for Dana Lee'")" "(719) 555-0142 https://www.linkedin.com/in/dana-lee-rhc"
  check "$provider: new title reported for her Role, not written" "$(q "select (summary like '%Executive Director and Chief Executive%')::text from findings where name = 'Signature update for Dana Lee'")" true
  crm people signatures >/dev/null
  check "$provider: the same signature never raises two findings" "$(q "select count(*) from findings where name = 'Signature update for Dana Lee'")" 1
  crm findings accept "$(q "select id from findings where name = 'Signature update for Dana Lee'")" --as sam@example.org >/dev/null
  check "$provider: accepted by a person" "$(q "select phone from contacts where name = 'Dana Lee' and email = 'dana.lee@riverbendhealth.example'")" "(719) 555-0142"
}

echo "Gmail and Google Calendar"
fresh
q "update connection set settings = '{\"mailboxes\": [\"sam@example.org\", \"priya@example.org\"], \"cursors\": {\"sam@example.org\": \"2026-11-01T00:00:00Z\", \"priya@example.org\": \"2026-11-01T00:00:00Z\"}}' where key = 'gmail'" >/dev/null
mail_checks Gmail

echo "Microsoft 365"
fresh
q "update connection set is_enabled = false where key = 'gmail'" >/dev/null
q "insert into connection (key, kind, provider, settings, is_enabled, service_user_id) select 'm365', 'email', 'Microsoft 365', '{\"mailboxes\": [\"sam@example.org\", \"priya@example.org\"], \"cursors\": {\"sam@example.org\": \"2026-11-01T00:00:00Z\", \"priya@example.org\": \"2026-11-01T00:00:00Z\"}}', true, id from users where name = 'Email and Calendar Capture'" >/dev/null
mail_checks "Microsoft Graph"

echo "Website inquiries"
q "insert into connection (key, kind, provider, settings, is_enabled, service_user_id) select 'website', 'web_forms', 'Website', '{\"strategic_area_name\": \"Climate Resilience\", \"form_key\": \"website-inquiry\"}', true, id from users where name = 'Website Inquiries'" >/dev/null
before="$(q "select count(*) from engagements where source = 'website'")"
out="$(crm web inquiry --file "$FIXTURES/inquiry-known-org.json")"
check "inquiry from a known organization" "$(echo "$out" | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.ok+" "+o.contact+" "+o.organization)')" "true created matched"
code="$(echo "$out" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).grantCode)')"
check "an Idea-stage grant under the configured program" "$(q "select e.stage || ' ' || p.name || ' ' || o.name from engagements e join strategic_areas p on p.id = e.strategic_area_id join organizations o on o.id = e.organization_id where e.grant_code = '$code'")" "idea Climate Resilience Prairie Wind Cooperative"
check "the inquiry is a submitted Form Response" "$(q "select f.purpose || ' ' || f.form_key || ' ' || f.status from form_responses f join engagements e on e.id = f.engagement_id where e.grant_code = '$code'")" "letter_of_inquiry website-inquiry submitted"
check "and a message Activity from the sender" "$(q "select count(*) from activities a join activity_links l on l.activity_id = a.id join contacts c on c.id = l.contact_id where a.type = 'message' and l.party_role = 'sender' and c.email = 'casey.morgan@windfarmers.example'")" 1
check "made by the Website Inquiries account" "$(q "select string_agg(distinct a.actor, ',') from audit_log a where a.table_name = 'engagements' and a.row_id = (select id from engagements where grant_code = '$code')")" "Website Inquiries"
out="$(crm web inquiry --file "$FIXTURES/inquiry-known-org.json")"
check "the same inquiry twice is one inquiry" "$(q "select count(*) from engagements where source = 'website'")" "$((before + 1))"
out="$(crm web inquiry --file "$FIXTURES/inquiry-new-org.json")"
check "an unknown organization is proposed, not created" "$(echo "$out" | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.organization)') $(q "select count(*) from organizations where name = 'Lamar Valley Youth Soccer'")" "proposed 0"
check "its finding waits for a person" "$(q "select count(*) from findings where source = 'website' and status = 'pending' and name like '%Lamar Valley Youth Soccer%'")" 1
check "the person is the recipient until then" "$(q "select c.name from engagements e join contacts c on c.id = e.recipient_contact_id where e.project_title = 'Website inquiry from Lamar Valley Youth Soccer'")" "Rosa Alvarez"
set +e
crm web inquiry --file "$FIXTURES/inquiry-junk.json" >/dev/null 2>&1; junk=$?
crm web inquiry --file "$FIXTURES/inquiry-honeypot.json" >/dev/null 2>&1; honey=$?
set -e
check "junk is rejected" "$junk $honey" "2 2"
check "and leaves nothing behind" "$(q "select count(*) from contacts where email in ('not-an-email', 'bot@spam.example')")" 0

echo "ALL COMMUNICATIONS CHECKS PASSED"
