#!/usr/bin/env bash
# Build one real funder's database from funders/<key>.py: schema, shared code sets, then its configuration and people.
#   database/build-funder.sh acme
# Rebuilding drops and recreates grantmaking_<key>. Re-run the Data Exchange import afterwards (recipe 3).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
key="${1:?usage: build-funder.sh <key>}"
[ -f "$here/funders/$key.py" ] || { echo "No funders/$key.py. Copy funders/template.py first." >&2; exit 1; }
[ -f "$here/schema.sql" ] || python3 "$here/build-schema.py"
[ -f "$here/reference-data.sql" ] || python3 "$here/load-reference.py"
python3 "$here/funders/$key.py"
db="grantmaking_$key"
dropdb --if-exists "$db" >/dev/null
createdb "$db"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/schema.sql"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/reference-data.sql"
psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/funders/$key.sql" >/dev/null
echo "$db built. Add it to the app: GRANTMAKING_FUNDERS=\"$key|<Name>|postgres:///$db\""
