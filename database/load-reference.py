#!/usr/bin/env python3
"""Generate reference-data.sql: every shared code set, identifier scheme and crosswalk, from reference/source.

    python3 database/load-reference.py

Apply after schema.sql. Rerunning replaces the reference rows; funder data that uses a code keeps it.
"""
import csv, json, re, pathlib
here = pathlib.Path(__file__).parent
src = here / "../reference/source"
q = lambda s: "null" if s is None or s == "" else "'" + str(s).replace("'", "''") + "'"
schemes, terms, idschemes, maps = [], [], [], []

def scheme(key, name, publisher, license, link, applies, hierarchical=False, max_codes=None, shares=False):
    schemes.append(f"({q(key)}, {q(name)}, {q(publisher)}, {q(license)}, {q(link)}, '{{{','.join(applies)}}}', {str(hierarchical).lower()}, {max_codes or 'null'}, {str(shares).lower()})")
def term(sch, code, label, parent=None, level=None, definition=None, attrs=None, order=0):
    terms.append(f"({q(sch)}, {q(code)}, {q(label)}, {q(parent)}, {level or 'null'}, {q(definition)}, {q(json.dumps(attrs or {}))}, {order})")

# Candid PCS: five facets, cleaned of stray markup in the live data.
facet = {"subjects": ("pcs_subject", "Candid PCS subjects", ["organizations", "engagements", "strategic_areas"]),
         "populations": ("pcs_population", "Candid PCS populations", ["organizations", "engagements", "strategic_areas"]),
         "support_strategies": ("pcs_support_strategy", "Candid PCS support strategies", ["engagements"]),
         "transaction_types": ("pcs_transaction_type", "Candid PCS transaction types", ["engagements"]),
         "organization_types": ("pcs_org_type", "Candid PCS organization types", ["organizations"])}
pcs = json.loads((src / "candid-pcs.json").read_text())
clean = lambda c: (re.search(r"[A-Z]{2}\d{6}", c) or [c])[0]
for k, rows in pcs.items():
    key, name, applies = facet[k]
    scheme(key, name, "Candid", "CC BY 4.0", "https://taxonomy.candid.org", applies, True, 5)
    by_id = {r["id"]: clean(r["code"]) for r in rows}
    for r in rows:
        term(key, clean(r["code"]), " ".join(r["name"].split()), by_id.get(r["parent"]), r["level"], r.get("def"), {"gcs": r.get("gcs"), "candid_id": r["id"]})

# NTEE-CC from NCCS.
scheme("ntee", "NTEE-CC", "IRS and NCCS", "Public domain", "https://urbaninstitute.github.io/nccs-legacy/ntee/ntee.html", ["organizations"], True, 1)
for r in csv.DictReader(open(src / "ntee.csv", encoding="utf-8")):
    c = r["code"].strip()
    term("ntee", c, r["title"].strip(), None if len(c) == 1 else c[0], 1 if len(c) == 1 else 2, r["description"].strip() or None)

# IRS Business Master File code tables.
irs_names = {"irs_affiliation": "IRS affiliation code", "irs_deductibility": "IRS deductibility code", "irs_foundation": "IRS foundation code",
             "irs_organization": "IRS organization code", "irs_status": "IRS exempt organization status code", "irs_filing_requirement": "IRS filing requirement code",
             "irs_pf_filing_requirement": "IRS 990-PF filing requirement code", "irs_size": "IRS asset and income size code",
             "irs_subsection_classification": "IRS subsection and classification"}
for k, n in irs_names.items():
    scheme(k, n, "IRS", "Public domain", "https://www.irs.gov/pub/irs-soi/eo_info.pdf", ["organizations"])
for i, r in enumerate(csv.DictReader(open(src / "irs-eo-bmf-codes.csv", encoding="utf-8"))):
    term(r["scheme"], r["code"], r["label"], order=i)

# Places: UN regions, ISO countries, US states. Keyed by ISO code; GeoNames IDs are added as places load on demand.
scheme("geography", "Places", "UN M49, ISO 3166, US Census", "Free reuse", "https://unstats.un.org/unsd/methodology/m49/", ["organizations", "engagements", "strategic_areas", "contacts"], True)
seen = set()
for r in csv.DictReader(open(src / "iso-3166-countries.csv", encoding="utf-8")):
    for code, name, parent, lvl in [("M49-" + r["region-code"], r["region"], None, 1), ("M49-" + r["sub-region-code"], r["sub-region"], "M49-" + r["region-code"], 2)]:
        if r["region-code"] and code not in seen and name:
            seen.add(code); term("geography", code, name, parent if parent and parent != "M49-" else None, lvl, attrs={"m49": code[4:]})
    parent = "M49-" + r["sub-region-code"] if r["sub-region-code"] else None
    term("geography", r["alpha-2"], r["name"], parent, 3, attrs={"iso3": r["alpha-3"], "m49": r["country-code"]})
for r in csv.DictReader(open(src / "us-states.csv", encoding="utf-8")):
    term("geography", r["code"], r["label"], "US", 4, attrs={"fips": r["fips"]})

scheme("iso_4217", "Currencies", "ISO", "Free reuse", "https://www.iso.org/iso-4217-currency-codes.html", ["engagements", "disbursements"])
for r in csv.DictReader(open(src / "iso-4217-currencies.csv", encoding="utf-8")):
    term("iso_4217", r["code"], r["label"], attrs={"minor_units": r["minor_units"]})

scheme("sdg", "UN Sustainable Development Goals", "United Nations", "Free reuse", "https://sdgs.un.org/goals", ["engagements", "strategic_areas"], max_codes=5)
for r in csv.DictReader(open(src / "un-sdg-goals.csv", encoding="utf-8")):
    term("sdg", r["code"], r["label"], level=1, order=int(r["code"]))
scheme("indicator", "Indicators", "United Nations and others", "Free reuse", None, ["milestones"])

scheme("location_scope", "360Giving location scope", "360Giving", "CC BY 4.0", "https://standard.threesixtygiving.org/en/latest/technical/codelists/", ["engagements"], max_codes=1)
for i, (c, l) in enumerate([("GLS010", "Global"), ("GLS020", "Supranational"), ("GLS030", "National"), ("GLS040", "Subnational region"),
                            ("GLS050", "Local authority"), ("GLS060", "Local area"), ("GLS099", "Undefined")]):
    term("location_scope", c, l, order=i)
scheme("regrant_type", "360Giving regrant type", "360Giving", "CC BY 4.0", "https://standard.threesixtygiving.org/en/latest/technical/codelists/", ["engagements"], max_codes=1)
for i, (c, l) in enumerate([("FRG010", "Common Regrant"), ("FRG020", "Transfer to intermediary"), ("FRG030", "Match funding"), ("FRG040", "Funder collaboration"),
                            ("FRG050", "Fiscal sponsor"), ("FRG060", "Endowment"), ("FRG070", "Multipurpose")]):
    term("regrant_type", c, l, order=i)

scheme("budget_category", "Applicant budget categories", "SF-424A, R&R and 2 CFR 200", "Public domain", None, ["budget_lines"])
for i, (c, l) in enumerate([("personnel", "Personnel"), ("fringe", "Fringe Benefits"), ("travel", "Travel"), ("equipment", "Equipment"),
                            ("supplies", "Supplies and Materials"), ("contractual", "Contractual"), ("subawards", "Subawards"),
                            ("participant_support", "Participant Support"), ("construction", "Construction and Renovation"),
                            ("other_direct", "Other Direct Costs"), ("indirect", "Indirect Costs"), ("general_operating", "General Operating")]):
    term("budget_category", c, l, order=i)

# Identifier schemes: org-id.guide codes for organizations, plus person and grant identifiers.
orgid = {x["code"]: x for x in json.loads((src / "org-id-guide-lists.json").read_text())["lists"]}
for code in ["US-EIN", "US-SAM", "GB-CHC", "GB-SC", "GB-NIC", "GB-COH", "CA-CRA_ACR", "IE-CHY", "NL-KVK", "DE-CR", "AU-ABN", "NZ-CR", "XI-LEI", "XI-ROR", "XI-WIKIDATA"]:
    x = orgid.get(code, {})
    idschemes.append(f"({q(code)}, {q((x.get('name') or {}).get('en', code))}, '{{organizations}}', null, {q(x.get('url'))})")
for code, name, applies, link in [("ORCID", "ORCID iD", "contacts", "https://orcid.org/{value}"), ("HR-EMPLOYEE", "HR system employee ID", "contacts", None),
                                  ("ACCOUNTING-VENDOR", "Accounting system vendor ID", "organizations", None), ("CANDID", "Candid organization ID", "organizations", None),
                                  ("360G", "360Giving grant ID", "engagements", None), ("US-FAIN", "US federal award ID (FAIN)", "engagements", None),
                                  ("US-ALN", "US Assistance Listing number", "engagements", "https://sam.gov/fal/{value}")]:
    idschemes.append(f"({q(code)}, {q(name)}, '{{{applies}}}', null, {q(link)})")

# Crosswalks: each funder list to its standard code set, so nothing is coded twice.
for v, c in [("general_operating", "UA000000"), ("project", "UN000000"), ("capital", "UF000000"), ("capacity_building", "UD000000"), ("endowment", "UG020000")]:
    maps.append(f"('list:engagements.grant_type', {q(v)}, 'pcs_support_strategy', {q(c)}, 'equivalent', 'Starter crosswalk')")
for v, c in [("nonprofit", "EA040000"), ("foundation", "EA030000"), ("university", "EF010000"), ("school", "EF000000"), ("hospital", "EO000000"),
             ("government", "EB000000"), ("company", "ED000000"), ("fiscally_sponsored_project", "EE000000"), ("religious_institution", "EN000000"), ("other", "EZ000000")]:
    maps.append(f"('list:organizations.type', {q(v)}, 'pcs_org_type', {q(c)}, 'equivalent', 'Starter crosswalk')")
for v, c in [("cash", "TA000000"), ("goods", "TP040000"), ("services", "TS000000"), ("use_of_facilities", "TP050000"), ("loan", "TQ010000")]:
    maps.append(f"('list:disbursements.type', {q(v)}, 'pcs_transaction_type', {q(c)}, 'equivalent', 'Starter crosswalk')")
for r in csv.DictReader(open(src / "ntee-naics.csv", encoding="utf-8")):
    if r.get("NAICS") and r["NTEECC"]:
        maps.append(f"('ntee', {q(r['NTEECC'])}, 'naics', {q(r['NAICS'])}, 'related', 'NCCS NTEE-NAICS crosswalk')")

out = ["-- Shared reference data. Generated by load-reference.py. Do not edit by hand.", "set search_path = crm, public;", "begin;",
       "delete from term_mapping; delete from taxonomy_term; delete from taxonomy_scheme; delete from identifier_scheme;",
       "insert into taxonomy_scheme (key, name, publisher, license, source_link, applies_to, is_hierarchical, max_codes, requires_shares_total_100) values\n  " + ",\n  ".join(schemes) + ";"]
for i in range(0, len(terms), 500):
    out.append("insert into taxonomy_term (scheme, code, label, parent_code, level, definition, attributes, sort_order) values\n  " + ",\n  ".join(terms[i:i + 500]) + "\non conflict do nothing;")
out.append("insert into identifier_scheme (code, name, applies_to, pattern, link_template) values\n  " + ",\n  ".join(idschemes) + ";")
out.append("insert into term_mapping (from_scheme, from_code, to_scheme, to_code, relation, source) values\n  " + ",\n  ".join(maps) + "\non conflict do nothing;")
out.append("update taxonomy_term t set path = coalesce((select p.code from taxonomy_term p where p.scheme = t.scheme and p.code = t.parent_code) || '/', '') || t.code;")
out.append("commit;")
(here / "reference-data.sql").write_text("\n".join(out))
print(len(schemes), "code sets,", len(terms), "codes,", len(idschemes), "identifier schemes,", len(maps), "crosswalk rows")
