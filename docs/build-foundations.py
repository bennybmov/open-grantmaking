#!/usr/bin/env python3
"""Build the foundation lookup the start page uses to confirm who someone works for.

    python3 docs/build-foundations.py CACHE_DIR [YEAR]

Sources, both free and public:
  - IRS Exempt Organizations Business Master File (eo1-eo4.csv): every private foundation's EIN, name, city and state.
  - IRS Form 990-PF e-file XML for YEAR (default 2025): the website each foundation lists (Part VII-A, line 13).

The 990 zips total about 4 GB a year. They are downloaded into CACHE_DIR one at a time and deleted after reading,
so the run needs about 600 MB of free space. Output goes to docs/data/foundations/:
  ein/NN.json      {ein: [name, city, state, domain]} for EINs starting NN
  domain/X.json    {domain: [ein, ...]} for domains starting X
The page reads only the shard it needs, so lookups stay in the browser.
"""
import csv, json, pathlib, re, subprocess, sys, zipfile

here = pathlib.Path(__file__).parent
out = here / "data" / "foundations"
cache = pathlib.Path(sys.argv[1]); cache.mkdir(parents=True, exist_ok=True)
year = sys.argv[2] if len(sys.argv) > 2 else "2025"
BMF = "https://www.irs.gov/pub/irs-soi/{}.csv"
XML = "https://apps.irs.gov/pub/epostcard/990/xml/{y}/{f}"

def get(url, path):
    if not path.exists():
        print("downloading", url, flush=True)
        subprocess.run(["curl", "-sSfL", "--retry", "3", "-o", str(path) + ".part", url], check=True)
        pathlib.Path(str(path) + ".part").rename(path)
    return path

SMALL = {"of", "the", "and", "for", "in", "on", "at", "to", "a", "an", "by"}
KEEP = {"llc", "usa", "us", "ii", "iii", "iv", "inc"}
def title(s):
    words = s.lower().split()
    def fix(i, w):
        if w in KEEP: return w.upper() if w != "inc" else "Inc"
        if i and w in SMALL: return w
        return "-".join(p[:1].upper() + p[1:] for p in w.split("-"))
    return re.sub(r" Tr$", " Trust", " ".join(fix(i, w) for i, w in enumerate(words))) if s else s

JUNK = {"n/a", "na", "none", "no", "nan", "0", "-", "n.a.", "not applicable", "no website", "www"}
FREE = {"gmail.com", "yahoo.com", "aol.com", "hotmail.com", "outlook.com", "comcast.net", "msn.com", "icloud.com", "att.net",
        "verizon.net", "sbcglobal.net", "bellsouth.net", "me.com", "live.com", "earthlink.net", "cox.net", "charter.net",
        "facebook.com", "linkedin.com", "wordpress.com", "wix.com", "squarespace.com", "google.com", "sites.google.com",
        "fidelitycharitable.org", "schwabcharitable.org", "foundationsource.com", "bnymellon.com", "wellsfargo.com",
        "bankofamerica.com", "jpmorgan.com", "pnc.com", "northerntrust.com", "usbank.com", "truist.com", "fiduciarytrust.com"}
def domain(raw):
    s = (raw or "").strip().lower()
    if s in JUNK or "@" in s: return None
    s = re.sub(r"^[a-z]+://", "", s).split("/")[0].split("?")[0].strip(". ")
    s = re.sub(r"^www\d?\.", "", s)
    if not re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", s) or s in FREE: return None
    return s

# 1. Every private foundation in the Business Master File.
orgs = {}
for f in ["eo1", "eo2", "eo3", "eo4"]:
    for r in csv.DictReader(open(get(BMF.format(f), cache / f"{f}.csv"), encoding="latin-1")):
        if r["FOUNDATION"] in ("02", "03", "04"):
            orgs[r["EIN"]] = [title(r["NAME"].strip()), title(r["CITY"].strip()), r["STATE"].strip(), None]
print(len(orgs), "private foundations", flush=True)

# 2. Websites from the latest 990-PF filings, one zip at a time.
index = get(XML.format(y=year, f=f"index_{year}.csv"), cache / f"index_{year}.csv")
want = {}
for r in csv.DictReader(open(index, encoding="latin-1")):
    if r["RETURN_TYPE"] == "990PF":
        want.setdefault(r["XML_BATCH_ID"], set()).add(r["OBJECT_ID"])
TAG = re.compile(rb"<WebsiteAddressTxt>([^<]*)</WebsiteAddressTxt>")
EIN = re.compile(rb"<Filer>\s*<EIN>(\d{9})</EIN>")
found = 0
for batch in sorted(want):
    z = get(XML.format(y=year, f=f"{batch}.zip"), cache / f"{batch}.zip")
    with zipfile.ZipFile(z) as zf:
        names = [n for n in zf.namelist() if pathlib.Path(n).stem.replace("_public", "") in want[batch]]
    # The IRS zips use Deflate64, which Python's zipfile can't read; unzip can. 400 returns per call, split on the XML prolog.
    for i in range(0, len(names), 400):
        blob = subprocess.run(["unzip", "-p", str(z)] + names[i:i + 400], capture_output=True).stdout
        for head in blob.split(b"<?xml")[1:]:
            e, w = EIN.search(head), TAG.search(head)
            if not (e and w): continue
            ein, d = e.group(1).decode(), domain(w.group(1).decode("latin-1"))
            if d and ein in orgs: orgs[ein][3] = d; found += 1
    z.unlink()
    print(batch, "done,", found, "websites so far", flush=True)

# 3. Shards. Domains many foundations share (banks and trustees) are dropped: they don't identify one funder.
by_domain = {}
for ein, o in orgs.items():
    if o[3]: by_domain.setdefault(o[3], []).append(ein)
for d in [d for d, e in by_domain.items() if len(e) > 3]:
    for ein in by_domain.pop(d): orgs[ein][3] = None
for sub in ("ein", "domain"):
    (out / sub).mkdir(parents=True, exist_ok=True)
    for old in (out / sub).glob("*.json"): old.unlink()
shards = {}
for ein, o in orgs.items(): shards.setdefault(ein[:2], {})[ein] = o
for k, v in shards.items(): (out / "ein" / f"{k}.json").write_text(json.dumps(v, separators=(",", ":")))
shards = {}
for d, e in by_domain.items(): shards.setdefault(d[0], {})[d] = e
for k, v in shards.items(): (out / "domain" / f"{k}.json").write_text(json.dumps(v, separators=(",", ":")))
(out / "meta.json").write_text(json.dumps({"foundations": len(orgs), "with_website": sum(1 for o in orgs.values() if o[3]),
    "sources": [f"IRS EO Business Master File", f"IRS Form 990-PF e-file XML {year}"]}))
print("wrote", out, len(orgs), "foundations,", sum(1 for o in orgs.values() if o[3]), "with a website")
