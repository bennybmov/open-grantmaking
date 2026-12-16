#!/usr/bin/env bash
# Build one real funder's database from funders/<key>.py: schema, shared code sets, then its configuration and people.
#   database/build-funder.sh acme            first build
#   database/build-funder.sh acme --force    rebuild, deleting everything already in grantmaking_<key>
# Rebuilding drops and recreates grantmaking_<key>. Once it holds real data, add people, areas and open calls in the app instead.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
key="${1:?usage: build-funder.sh <key> [--force]}"
force="${2:-}"
[ -f "$here/funders/$key.py" ] || { echo "No funders/$key.py. Copy funders/template.py first." >&2; exit 1; }
[ -f "$here/schema.sql" ] || python3 "$here/build-schema.py"
[ -f "$here/reference-data.sql" ] || python3 "$here/load-reference.py"
python3 "$here/funders/$key.py"
db="grantmaking_$key"
if [ "$force" != "--force" ] && psql -X -Atq -d "$db" -c "select 1" >/dev/null 2>&1; then
  n="$(psql -X -Atq -d "$db" -c "select (select count(*) from crm.engagements) + (select count(*) from crm.organizations where not is_own_entity) + (select count(*) from crm.audit_log where actor_user_id is not null)" 2>/dev/null || echo 0)"
  if [ "${n:-0}" != "0" ]; then
    echo "$db already holds grants, organizations or changes made in the app. Rebuilding would delete them." >&2
    echo "Add people, strategic areas and open calls in the app (People, Strategy) and change the process under Admin instead." >&2
    echo "To rebuild anyway, back it up first (pg_dump $db > $db.sql), then run: database/build-funder.sh $key --force" >&2
    exit 1
  fi
fi
dropdb --if-exists "$db" >/dev/null
createdb "$db"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/schema.sql"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/reference-data.sql"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/funders/$key.sql" >/dev/null
echo "$db built. Add it to the app: GRANTMAKING_FUNDERS=\"$key|<Name>|postgres:///$db\""
