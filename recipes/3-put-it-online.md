# 3. Put it online

Run this after recipes 1 and 2, in the same folder, once your instance works on your computer with your data in it. It puts the app and database on the cloud you already use, with sign-in through your own accounts.

If you were sent here without these values filled in, ask the person for each `{{value}}` you need, one simple question at a time, before you use it.

<!-- prompt -->
Put {{funder_name}}'s Open Grantmaking online on {{cloud}}, following recipes/3-put-it-online.md. Read AGENTS.md first and follow its rules.

1. Check the tools for {{cloud}} are installed and signed in (see the recipe). Install anything missing and tell me what you installed.
2. Create the hosting in the order the recipe gives for {{cloud}}. Before each step that costs money, tell me roughly what it costs a month and wait for me to say go.
3. Publish our database with database/publish-funder.sh {{key}}. Keep every password and key in the cloud's secret store, never in a file or a commit.
4. Walk me through creating the sign-in app for {{sign_in}}, one screen at a time, with the exact redirect address. I paste the client ID and secret into the secret store myself.
5. Deploy the app from this folder's Dockerfile with the settings the recipe lists, then open the address and sign in as me. Check that I land on the workspace.
6. Tell me the address, what it costs to run, what works, what you checked and anything you could not finish.
<!-- /prompt -->

## What gets created

Fewer tools is better, so the instance goes on the cloud the funder already works in.

| | Google Cloud (Google Workspace funders) | Azure (Microsoft 365 funders) |
| --- | --- | --- |
| Command-line tool | `gcloud`, signed in with `gcloud auth login` | `az`, signed in with `az login` |
| Where it lives | A new project, for example `{{key}}-grants` | A new resource group, for example `{{key}}-grants` |
| App | Cloud Run service built from the Dockerfile | App Service for containers (Linux), image built in Azure Container Registry |
| Database | Cloud SQL for PostgreSQL 16 | Azure Database for PostgreSQL flexible server, version 16 |
| Secrets | Secret Manager | Key Vault, read by the app through its managed identity |
| Sign-in | Google, as an OAuth client in Google Auth Platform | Microsoft, as an Entra ID app registration |
| Smallest sensible size | Cloud SQL `db-f1-micro` or `db-g1-small`; Cloud Run scales to zero | Flexible server Burstable B1ms; App Service B1 |

A funder on Okta uses its own cloud the same way and signs in with Okta (see Sign-in below).

## Google Cloud, in order

1. `gcloud projects create {{key}}-grants`, link billing, then enable `run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com`.
2. Create the Cloud SQL instance (PostgreSQL 16, one region close to the funder) and set the `postgres` user's password.
3. Run `cloud-sql-proxy --port 6543 <project>:<region>:<instance>` in another terminal, then publish: `database/publish-funder.sh {{key}} "postgres://postgres:<admin-password>@127.0.0.1:6543/postgres" <app-password>`.
4. Create a service account for the app with `roles/cloudsql.client` and `roles/secretmanager.secretAccessor`. If Cloud Build can't read its sources, give builds their own service account with `roles/cloudbuild.builds.builder` and `roles/storage.objectViewer` on the sources bucket rather than widening the default one.
5. Create the sign-in client (below) with the redirect `https://<service-address>/auth/callback`. Deploy once first if you need the address, then add it.
6. Put each secret in Secret Manager (see Settings), then deploy from this folder:
   `gcloud run deploy {{key}}-grants --source . --region <region> --service-account <app-sa> --add-cloudsql-instances <project>:<region>:<instance> --allow-unauthenticated --set-env-vars AUTH_MODE=oidc,APP_URL=https://<service-address> --set-secrets GRANTMAKING_FUNDERS=grantmaking-funders:latest,SESSION_SECRET=session-secret:latest,...`
   The connection string for Cloud Run uses the socket: `{{key}}|{{funder_name}}|postgres://grantmaking_{{key}}_app:<app-password>@/grantmaking_{{key}}?host=/cloudsql/<project>:<region>:<instance>`.
   If the organization blocks public access (`allUsers`), use `--no-invoker-iam-check` instead of `--allow-unauthenticated`. The app's own sign-in is the lock either way.

## Azure, in order

1. `az group create --name {{key}}-grants --location <region>`.
2. `az postgres flexible-server create` with `--version 16`, a Burstable size, and a firewall rule for your own address while you publish.
3. Publish: `database/publish-funder.sh {{key}} "postgres://<admin>:<admin-password>@<server>.postgres.database.azure.com/postgres?sslmode=require" <app-password>`. Remove your firewall rule afterwards and allow Azure services instead.
4. `az acr create`, then `az acr build --registry <registry> --image grantmaking:latest .` from this folder.
5. `az appservice plan create --is-linux --sku B1`, then `az webapp create` with the image. Turn on the web app's managed identity and let it pull from the registry and read Key Vault.
6. Create the sign-in app registration (below) with the redirect `https://<app>.azurewebsites.net/auth/callback`.
7. `az keyvault create`, put each secret in it, and set the app settings: `WEBSITES_PORT=8080`, `AUTH_MODE=oidc`, `APP_URL=https://<app>.azurewebsites.net`, and each secret as a Key Vault reference, `@Microsoft.KeyVault(SecretUri=...)`.
   The connection string: `{{key}}|{{funder_name}}|postgres://grantmaking_{{key}}_app:<app-password>@<server>.postgres.database.azure.com/grantmaking_{{key}}?sslmode=require`.

## Settings

The app reads these from the environment. Everything marked secret goes in the secret store.

| Setting | What it is |
| --- | --- |
| `AUTH_MODE` | `oidc` for a hosted instance. Without it, the app shows the local pick-who-you-are page, which must never be online. |
| `APP_URL` | The instance's public address, used for the sign-in redirect. |
| `GRANTMAKING_FUNDERS` (secret) | `key|Name|connection-string`, as above. Several funders are separated by `;`. |
| `SESSION_SECRET` (secret) | At least 32 random characters, for signing sessions. `openssl rand -base64 48` makes one. Changing it signs everyone out. |
| `CONNECTION_GOOGLE_CLIENT_ID`, `CONNECTION_GOOGLE_CLIENT_SECRET` (secret) | Sign in with Google. |
| `CONNECTION_MICROSOFT_CLIENT_ID`, `CONNECTION_MICROSOFT_CLIENT_SECRET` (secret), `CONNECTION_MICROSOFT_TENANT_ID` | Sign in with Microsoft. The tenant ID is the funder's own. |
| `CONNECTION_OKTA_CLIENT_ID`, `CONNECTION_OKTA_CLIENT_SECRET` (secret), `CONNECTION_OKTA_DOMAIN` | Sign in with Okta, for example `acme.okta.com`. |
| `SITE_PASSWORD` (secret, optional) | A shared password in front of everything, for a demo. Leave it unset for a real instance. |
| `INSTANCE_LABEL` (optional) | A line under the sign-in heading. |

## Sign-in

Each button on the sign-in page appears when its client ID and secret are set. A funder can turn on more than one, so staff use the funder's own accounts and grantees or reviewers use whichever account they have.

- **Google.** In Google Auth Platform: set up the branding, choose **External** so grantees and reviewers outside the funder can sign in, then create an OAuth client of type **Web application** with the redirect above. Scopes: `openid`, `email`, `profile`.
- **Microsoft.** In Entra ID, App registrations: new registration, supported accounts **Accounts in any organizational directory and personal Microsoft accounts**, platform **Web** with the redirect above, then a client secret. Note the Directory (tenant) ID for `CONNECTION_MICROSOFT_TENANT_ID`.
- **Okta.** Applications, create an **OIDC Web Application**, grant type Authorization Code, sign-in redirect as above, and assign the people or groups who may use it.

Who gets in is decided by the funder, not the provider. A person's first sign-in matches their User through a verified email on their Contact and records the provider's stable ID; after that, only that ID works. People in the funder file (recipe 1) start as invited and become active at their first sign-in. A Microsoft account from another organization has no verified email in its sign-in, so an admin links it by its ID first. Access comes only from the User's access roles.

## After it's online

- Rebuilding the hosted database from the local one (`publish-funder.sh` again) replaces everything in it. Do that only before people start working online.
- Back up: Cloud SQL and Azure flexible server both take daily backups by default; keep them on.
- Turn the local pick-who-you-are page off anywhere other than your own computer: it is off whenever `AUTH_MODE=oidc`.
