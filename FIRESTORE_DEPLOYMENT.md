# Deploying Gideon Global Marketing Firestore configuration

The repository contains the Firestore security rules and composite indexes. They are tested in the Firestore emulator by GitHub Actions. A separate workflow deploys them to the live Firebase project only after an authorized service-account credential is configured.

## One-time secure setup

1. In Google Cloud Console, select Firebase project `gen-lang-client-0229422047`.
2. Create or select a dedicated service account for CI deployment. Grant only the permissions needed to deploy Firestore security rules and indexes (Firebase Rules Admin / Cloud Datastore Index Admin, plus any required Firebase project access).
3. Create a JSON key for that service account and keep it private. Never commit the JSON key to this repository or paste it into a public issue or chat.
4. In GitHub, open the repository **Settings → Secrets and variables → Actions → New repository secret**.
5. Name the secret exactly `FIREBASE_SERVICE_ACCOUNT_GGM` and paste the complete JSON key as its value.
6. Run **Actions → Deploy Firestore rules and indexes → Run workflow**. The workflow deploys the configured named Firestore database rules and indexes using `firebase.json`.

## Important

- If the secret is missing, the workflow deliberately skips deployment; it does not pretend the live database was updated.
- Do not share the service-account key with anyone. Rotate/revoke it immediately if it is exposed.
- A green emulator test proves the rules compile and the tests pass in the emulator. It does not by itself prove the live project has received the deployment.
- Payment verification is still a manual CEO process. The site does not independently confirm MTN MoMo transactions.
- Public Jitsi rooms are not a secure paid-access product: a public room URL can be shared outside the website. Do not use the current integration for confidential or high-value paid events until authenticated meeting tokens or an equivalent server-side access control are implemented.
