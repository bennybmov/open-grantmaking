"""Small helpers for writing sample data as SQL with stable IDs."""
import json, uuid, datetime as dt
NS = uuid.UUID("6f1c2a52-8a51-4c8e-9d0e-2b7c5e1f0a11")

class Writer:
    def __init__(self, funder):
        self.funder, self.lines = funder, ["set search_path = crm, public;"]
    def id(self, kind, key):
        return str(uuid.uuid5(NS, f"{self.funder}:{kind}:{key}"))
    @staticmethod
    def v(x):
        if x is None: return "null"
        if isinstance(x, bool): return "true" if x else "false"
        if isinstance(x, (int, float)): return str(x)
        if isinstance(x, (dt.date,)): return f"'{x.isoformat()}'"
        if isinstance(x, list): return "array[" + ",".join(Writer.v(i) for i in x) + "]::text[]" if x else "'{}'::text[]"
        if isinstance(x, dict): return "'" + json.dumps(x).replace("'", "''") + "'::jsonb"
        return "'" + str(x).replace("'", "''") + "'"
    def sql(self, s): self.lines.append(s)
    def comment(self, s): self.lines.append(f"\n-- {s}")
    def ins(self, table, row, conflict=False):
        cols = list(row)
        self.lines.append(f"insert into {table} ({', '.join(cols)}) values ({', '.join(self.v(row[c]) for c in cols)})" + (" on conflict do nothing;" if conflict else ";"))
        return row.get("id")
    def upd(self, table, id_, **cols):
        self.lines.append(f"update {table} set {', '.join(f'{k} = {self.v(v)}' for k, v in cols.items())} where id = {self.v(id_)};")
    def as_user(self, user_id, actor):
        self.lines.append(f"select set_config('app.user_id', {self.v(user_id or '')}, false), set_config('app.actor', {self.v(actor)}, false);")
    def write(self, path):
        open(path, "w").write("\n".join(self.lines) + "\n")

D = lambda s: dt.date.fromisoformat(s)
