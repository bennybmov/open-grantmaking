# Grantmaking database

Status: v1.6, built and tested on local PostgreSQL 16 with two sample funders (8 December 2026). The app and the utilities read and write it. Not yet provisioned in the cloud.

The model is defined in [../data-model/ideal-model.json](../data-model/ideal-model.json) and shown on the [blueprint page](../blueprint/grantmaking-blueprint.html).

## Build it

```bash
database/build.sh
```

This regenerates everything and builds two databases from scratch, `grantmaking_example` and `grantmaking_riverbend`, then runs each funder's tests. Both end with `ALL CHECKS PASSED`.

## Build a real funder

```bash
cp database/funders/template.py database/funders/acme.py   # then fill it in
database/build-funder.sh acme
```

This builds `grantmaking_acme` with the funder's configuration, people, strategic areas and connections. Records come in afterwards through the Data Exchange utility. Funder files other than the template are ignored by git.

## What is here

| File | What it is |
| --- | --- |
| `build-schema.py` | Generates `schema.sql` from the model: 21 objects, 12 junctions, configuration and reference tables, and every list |
| `rules.sql` | Rules that span rows: grant codes, stage transitions and their checks, payment gates, locked agreements and submissions, allocations |
| `views.sql` | Everything derived: tax status, relationships, requested, committed and paid amounts, approval and closed dates, next steps, stage history, budget versus actual, milestone progress, giving by code, the relationship graph |
| `load-reference.py` | Generates `reference-data.sql` from `../reference/source`: Candid PCS, NTEE, IRS codes, places, currencies, SDGs, 360Giving codes, budget categories, identifier schemes and crosswalks |
| `sample/` | Two funders as stories: `example_foundation.py` and `riverbend.py`, built through shared helpers in `domain.py` |
| `tests/` | One file per funder: derived figures, every rule refusing, and configuration changing without a schema change |

## The two sample funders

| | Example Foundation | Riverbend Family Foundation |
| --- | --- | --- |
| Way of working | Open calls, scored review, board approval | Trust-based, invite only |
| Fiscal year | Starts in July | Calendar year |
| Words | Organization, Grant, Open Call | Partner, Grant, Check-in |
| Stages | Configured transitions with checks; only an approver can approve | Move freely; "Active Partnership" and "Exploring" |
| Reporting | Annual reports that release payments | A check-in conversation each year |
| Custom fields | Rural Designation on grants; Leadership Reflects Community on organizations | Relationship Depth on partners |
| Shows | Restricted gift, co-funding, fiscal sponsor, UK grant in pounds, fellowship, employee match, program-related investment, donated equipment, a renewal, an amendment, a payment held by an overdue report, a revoked organization, a duplicate and an unknown sender waiting for a person | Multi-year general operating grants paid each January, a paused grant, a new partner being explored through a fiscal sponsor |

## What the database enforces

- A value outside its list, or a code outside its code set, is refused.
- A funder's custom fields must be defined, and must match their type.
- An engagement has exactly one recipient: an organization or a person.
- A stage moves only along the funder's transitions, when their checks pass, by a permitted role.
- A payment cannot be approved or paid while a report or milestone that releases it is outstanding.
- Executed agreements and submitted forms cannot change.
- A payment's budget allocations cannot exceed it or charge a program the grant was not committed to.
- Every change is written to the audit log with the User who made it.

## Imports must carry history

Closed dates, days in stage and acceptance dates are read from the audit log. A record loaded in its final state has no history unless the import writes it, so the Data Exchange utility must date each imported record's audit entries from the record itself. The sample data does this in `domain.py` (`backdate` and `finalize`).

## Not built yet

- Cloud provisioning (Cloud SQL, Neon or Supabase).
- Database-level row security from Access Roles; apps enforce access first.
