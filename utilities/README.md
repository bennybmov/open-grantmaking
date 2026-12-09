# Connections and utilities

Status: every connection in the blueprint is built as a working port, 29 November 2026. The public-data utilities have run live against ProPublica, the IRS and OFAC. Every connection that needs a funder's own account has been tested from recorded provider payloads only: none has yet run against a live account.

Every utility acts as a named User: its own service account, or a person when someone accepts, merges, schedules, generates or sends. The audit log names that User on every change. Outside data lands in Findings, and a person accepts or dismisses it; `findings accept` is the one path for every proposal, including creating a contact, user or organization and merging duplicates.

## Run

Node 24 runs the TypeScript directly; there is no build step.

```bash
cd utilities && npm install
```

```bash
node src/cli.ts help
```

`DATABASE_URL` picks the funder (default `postgres:///grantmaking_example`). To run every test from freshly built sample funders, including live public data:

```bash
utilities/test/run.sh --live
```

## Switching a connection on

A connection is a row in the funder's Connections table: its kind, provider, settings and the service account it acts as. Secrets never go in the database; each is an environment variable named `CONNECTION_<KEY>_<NAME>`, set in the host's secret store. With `FIXTURES=<dir>`, every adapter reads recorded payloads instead of calling the provider.

## Utilities

| Family | Utility | Commands | Providers | Connection kind and secrets |
| --- | --- | --- | --- | --- |
| Identity and People | Sign-In | `signin sync`, `signin resolve` | Google Workspace, Microsoft Entra ID, Okta | `sign_in`; `_TOKEN` (Okta: SSWS token, `settings.domain`) |
| | HR Sync | `hr sync [--file]` | BambooHR, Rippling, any HR system's CSV export | `hr`; BambooHR `_API_KEY` and `settings.subdomain`, Rippling `_TOKEN` |
| Finance | Accounting and ERP | `accounting push`, `pull`, `export --file`, `import --file` | QuickBooks Online, Xero, CSV | `accounting`; `_TOKEN`, `settings.realmId` or `settings.tenantId`; codes from Finance Mappings |
| | Payment Processing | `payments submit`, `status`, `import --file` | BILL, a bank instruction file with no bank details | `payments`; BILL `_USERNAME`, `_PASSWORD`, `_DEV_KEY` |
| Grant Communications | Automated Messages | `messages run [--date]` | Resend; Slack or Teams for staff | `messages`; `RESEND_API_KEY`, `MESSAGES_FROM` |
| | Email and Calendar Capture | `email capture`, `email calendar` | Gmail and Google Calendar, Microsoft 365 | `email`; `_TOKEN`; `settings.mailboxes`, `internal_domains`, suppressions |
| | Website Inquiries | `web inquiry --file`, `web serve --port` | The funder's website forms | `web_forms`; `settings.program_name`, `form_key` |
| Documents and Signatures | Document Storage | `storage sync`, `storage expiring --days` | Google Drive, SharePoint or OneDrive, Box | `document_storage`; `_TOKEN`, `settings.root_folder_id` |
| | Document Generation | `docgen agreement\|award\|decline --grant --as` | Local templates in `templates/`, Google Docs | `document_generation` for Google Docs; `_TOKEN`, `settings.templates` |
| | E-Signature | `esign send --agreement --as`, `esign poll` | DocuSign, Dropbox Sign | `e_signature`; `_TOKEN` or `_API_KEY`; `settings.our_signer_email` |
| Public Data | Organization Profiles | `profiles search`, `add --ein --as`, `pull` | ProPublica Nonprofit Explorer | none |
| | People Profiles | `people signatures` | Captured email | none |
| | Funding Landscape | `landscape funder --ein`, `landscape who-funds --org` | IRS e-file returns (990-PF and Schedule I) | none |
| | Charity and Sanctions Checks | `checks run [--org]` | IRS Publication 78 and Auto-Revocation List, OFAC | none |
| Data Stewardship | Grant Schedules | `schedules build --grant --as` | This database | none |
| | Duplicate Finder | `duplicates scan` | This database | none |
| | Data Exchange | `import run --mapping --file [--apply]`, `export 360giving\|candid\|iati --out` | CSV and Excel, Airtable; 360Giving, Candid, IATI | Airtable `_TOKEN`; mappings in `mappings/` |
| All | Findings review | `findings list`, `accept <id> --as [--fields]`, `dismiss <id> --as` | This database | none |

## Rules every port follows

- Utilities never create organizations or move stages or money on their own. The exceptions are deliberate and limited:
  - HR Sync creates staff contacts, because HR is authoritative for staff identity.
  - Website Inquiries opens Idea-stage grants, because a person submitted the form.
- Imports date each record's history from the record itself, so closed dates and days in stage are true.
- Payments respect the database's payment gate. Bank account and routing numbers are never handled or stored.
- Generated documents use only the database's own records and refuse to guess a missing value.

## Not done

- **No live provider runs.** None of the account-based connections has run against a live account. Each needs its credentials and one live check.
- **Tokens:** OAuth token refresh is left to the host; adapters take a current bearer token.
- **Airtable mapping:** the field names in `mappings/airtable-crm-starter.json` haven't been checked against a live base.
- **Airtable import second pass:** Airtable Engagement Roles, Review Log and Milestones need a second import pass.
- **Payment references:** a payment posted to accounting and also paid through BILL has one External Reference to hold both references. Today the two flows are alternatives.
