#!/usr/bin/env bash
# Copy a funder's local database to a hosted PostgreSQL 16 server (Cloud SQL, Azure Database for PostgreSQL or any other),
# and give the app its own login that can read and write records but not change the schema.
#   database/publish-funder.sh <key> <admin-url> <app-password>
#   <admin-url>     the hosted server as its admin user, for example postgres://postgres:PW@127.0.0.1:6543/postgres
#                   (through cloud-sql-proxy) or postgres://admin:PW@name.postgres.database.azure.com/postgres?sslmode=require
#   <app-password>  a new password for the app's login, grantmaking_<key>_app; keep it in the host's secret store
# Re-running replaces the hosted database with the local one, so run it again after a fresh import, not after people
# start working in the hosted instance. The local database is never changed.
set -euo pipefail
key="${1:?usage: publish-funder.sh <key> <admin-url> <app-password>}"
admin="${2:?usage: publish-funder.sh <key> <admin-url> <app-password>}"
app_pw="${3:?usage: publish-funder.sh <key> <admin-url> <app-password>}"
db="grantmaking_$key"
role="grantmaking_${key}_app"   # one login per funder, so funders sharing a server never touch each other
psql -X -q -d "$db" -c "select 1" >/dev/null || { echo "No local $db. Build it with database/build-funder.sh $key first." >&2; exit 1; }
[[ "$app_pw" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "Use an app password of at least 20 letters, digits, - or _." >&2; exit 1; }
# Never publish onto the same server the local database lives on: that would drop the original.
here_id=$(psql -X -At -d "$db" -c "select system_identifier from pg_control_system()")
there_id=$(psql -X -At -d "$admin" -c "select system_identifier from pg_control_system()" 2>/dev/null || echo unknown)
[ "$here_id" != "$there_id" ] || { echo "That is the same server as your local database. Point <admin-url> at the hosted server." >&2; exit 1; }

# The same server, connected to the funder's database instead of the admin database.
target=$(python3 -c 'import sys,urllib.parse as u; p=u.urlsplit(sys.argv[1]); print(u.urlunsplit(p._replace(path="/"+sys.argv[2])))' "$admin" "$db")

echo "Creating $db on the hosted server (replacing it if it exists)…"
psql -X -q -v ON_ERROR_STOP=1 -d "$admin" <<SQL
select pg_terminate_backend(pid) from pg_stat_activity where datname = '$db' and pid <> pg_backend_pid();
drop database if exists $db;
create database $db;
do \$\$ begin
  if exists (select from pg_roles where rolname = '$role') then
    alter role $role login password '$app_pw';
  else
    create role $role login password '$app_pw';
  end if;
end \$\$;
SQL

echo "Copying the local database…"
pg_dump -X --no-owner --no-acl -d "$db" | psql -X -q -v ON_ERROR_STOP=1 -d "$target" >/dev/null

echo "Granting the app what it needs…"
psql -X -q -v ON_ERROR_STOP=1 -d "$target" <<SQL
grant connect on database $db to ${role};
grant usage on schema crm, public to ${role};
grant select, insert, update, delete on all tables in schema crm, public to ${role};
grant usage, select on all sequences in schema crm, public to ${role};
grant execute on all functions in schema crm, public to ${role};
SQL

echo "$db is published. The app's connection: postgres://${role}:<app-password>@<host>/$db"
