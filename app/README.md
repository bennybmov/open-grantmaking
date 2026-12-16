# Grantmaking instance

One working grantmaking tool on the v1.5 database. Next.js App Router with server components and server actions, the shared GOV.UK-based design system, and no client state worth mentioning.

## Run it

```bash
../database/build.sh          # builds grantmaking_example and grantmaking_riverbend with sample data
npm install
npm run dev                   # http://localhost:3110
```

Needs Node 24 (see `../.nvmrc`); `npm run dev`, `build` and `start` stop with a plain message on an older Node. Install the utilities too (`cd ../utilities && npm install`): schedules, documents and Findings run through them.


Database URLs default to `postgres:///grantmaking_example` and `postgres:///grantmaking_riverbend`. Override with `DATABASE_URL_EXAMPLE` and `DATABASE_URL_RIVERBEND`.

## How it holds together

- Reads go straight to the database and its derived views (`engagement_summary`, `disbursement_facts`, `report_tracker` and the rest). The app stores nothing of its own.
- Every write runs through `asUser` in `lib/db.ts`, inside a transaction that names the signed-in User. The database's own rules apply: stage transitions and their checks, the payment gate, locked agreements, immutable submissions, the audit log.
- A refused write comes back as the database's plain sentence, for example "Cannot move to Approved: there is no approval on record".
- Access comes from `user_access_roles`. A role scoped to a grant, application program or strategic area limits what that person sees. Anything outside their scope is a 404.
- Words come from the funder's `word` configuration, so Riverbend sees Partners, Check-ins and Exploring where Example Foundation sees Grants, Reports and Idea.
- Utility actions (Findings accept and dismiss, schedules, documents, syncs) run the utilities CLI in `../utilities` as the signed-in person.

## Surfaces

| Surface | Path | Who | What they do |
|---|---|---|---|
| Staff | `/staff` | admin, program staff, grants operations, finance | Dashboard, grants board and detail, payments, reports, organizations, people, strategy, money, findings, admin. Staff add organizations, people, strategic areas and open calls; edit a grant's details and dates; add people, agreements, payments, reports, milestones and documents to it; assign expert reviewers; and record an agreement signed outside the system. Admins give people sign-in access. |
| Decide | `/decide` | approvers | Docket of grants waiting for a decision; approve, approve with conditions, decline, defer |
| Review | `/review` | reviewers | Their assigned reviews only, scored against the process criteria |
| Advise | `/advise` | advisors | Read-only view of the grants they advise on |
| Portal | `/portal` | applicants and grantees | Their own grants, payments, reports, milestones, documents and messages |

## Sample sign-ins

Local sign-in at `/signin` picks a funder, then a person. A deployed instance replaces it with Google, Entra or Okta.

**Example Foundation**

| Person | Role |
|---|---|
| Maya Okafor | admin, approver |
| Priya Nair, Sam Ortiz | program staff |
| Lena Brooks | grants operations |
| Tom Reyes | finance |
| Maria Chen | approver |
| Amir Patel, Owen Hart, Grace Liu | reviewer |
| Jules Martin | advisor |
| Dana Lee, Chidi Okoro, Lou Arceneaux, Jo Thibodeaux | grantee |

**Riverbend Family Foundation**

| Person | Role |
|---|---|
| Eleanor Hale | admin, approver |
| Ruth Hale | approver |
| Marcus Webb | program staff |
| Eastside Director, Southside Director | grantee |

## A walk through one grant

1. Sign in as Maria Chen. EXF-00114, Cooling centers for heat emergencies, is on the docket. Approve with conditions.
2. Sign in as Maya Okafor. On the grant, Build schedule adds payments and reports from the grant type.
3. Try to move it to Active. The database refuses: the grant agreement is not signed yet.
4. Open Findings. Accept the unknown sender to add Casey Morgan at Prairie Wind Cooperative. Accept the 990 profile to update Riverbend Health Clinic's mission.
5. Sign in as Dana Lee. The portal shows only Dana's own grants.

## Checks

```bash
npm run typecheck
```

The database and utilities suites live in `../database/build.sh` and `../utilities/test/run.sh --live`.
