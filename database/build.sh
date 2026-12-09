#!/usr/bin/env bash
# Build both sample funders from scratch: schema, shared reference data, the funder's data, then its tests.
#   database/build.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
python3 "$here/build-schema.py"
python3 "$here/load-reference.py"
python3 "$here/sample/build-sample.py"
rm -rf "$here/sample/__pycache__"
for funder in example riverbend; do
  db="grantmaking_$funder"
  dropdb --if-exists "$db" >/dev/null
  createdb "$db"
  psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/schema.sql"
  psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/reference-data.sql"
  psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/sample/sample-$funder.sql" >/dev/null
  if [ -f "$here/tests/test-$funder.sql" ]; then psql -q -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/tests/test-$funder.sql"; fi
  echo "$db built"
done
