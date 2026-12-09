# Third-party material

The MIT license in `LICENSE` covers the code and documents written for Open Grantmaking. These files come from others and keep their own terms.

| Material | Where | Source | Terms |
| --- | --- | --- | --- |
| Candid Philanthropy Classification System (PCS) | `reference/source/candid-pcs.json` | [taxonomy.candid.org](https://taxonomy.candid.org) | Creative Commons Attribution 4.0 (CC BY 4.0). Attribution: Candid. |
| NTEE codes and NTEE to NAICS crosswalk | `reference/source/ntee*.csv`, `ntee-readme.md` | [NCCS, Urban Institute](https://nccs.urban.org/project/national-taxonomy-exempt-entities-ntee-codes) and the IRS | The publisher's terms |
| IRS Exempt Organizations Business Master File codes, e-file concordance | `reference/source/irs-*.csv` | [IRS](https://www.irs.gov/charities-non-profits/exempt-organizations-business-master-file-extract-eo-bmf) | US government work |
| Grants.gov opportunity schema, Simpler.Grants.gov API description, USAspending data dictionary | `reference/source/grants-gov-opportunity.xsd`, `simpler-grants-openapi.json`, `usaspending-data-dictionary.json` | [Grants.gov](https://www.grants.gov), [USAspending](https://www.usaspending.gov) | US government work |
| UN Sustainable Development Goals and US state lists | `reference/source/un-sdg-goals.csv`, `us-states.csv` | United Nations; US government | The publisher's terms |
| 360Giving Data Standard schema | `reference/source/360giving-schema-1.4.3.json` | [360Giving](https://standard.threesixtygiving.org) | The publisher's terms |
| org-id.guide identifier lists | `reference/source/org-id-guide-lists.json` | [org-id.guide](https://org-id.guide) | The publisher's terms |
| Human Services Data Specification schemas | `reference/source/hsds/` | [Open Referral](https://openreferral.org) | The publisher's terms |
| ISO 3166 country and ISO 4217 currency code lists | `reference/source/iso-*.csv` | ISO code lists | The publisher's terms |
| Sample Form 990 and 990-PF responses | `reference/source/propublica-sample-*.json` | [ProPublica Nonprofit Explorer API](https://projects.propublica.org/nonprofits/api), from IRS filings | The publisher's terms |
| GOV.UK Frontend and MOJ Frontend (the base of the Copacetic design system the app uses) | `app/public/design-system/`, `app/components/design-system/` | [alphagov/govuk-frontend](https://github.com/alphagov/govuk-frontend), [ministryofjustice/moj-frontend](https://github.com/ministryofjustice/moj-frontend) | MIT |

The live utilities read ProPublica, IRS and Treasury OFAC data at run time. Each provider's terms apply to that data.
