#!/usr/bin/env bash
# Run once in Google Cloud Shell, signed in as the owner of the Firebase project.
# Lets the main branch of this GitHub repository publish to Firebase, with no stored key.
# It is safe to run again.
set -euo pipefail

PROJECT=test-e77e7
NUMBER=272124100040
REPO=negm12/my-mony
OWNER_ID=73960059 # GitHub account number, so a future account with the same name is not trusted
ACCOUNT=github-deploy@$PROJECT.iam.gserviceaccount.com
POOL="--project=$PROJECT --location=global"

echo "1/5 Turning on the Google services"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com firestore.googleapis.com --project="$PROJECT"

echo "2/5 Creating the deploy account"
gcloud iam service-accounts describe "$ACCOUNT" --project="$PROJECT" >/dev/null 2>&1 ||
  gcloud iam service-accounts create github-deploy --display-name="GitHub deploy" --project="$PROJECT"
sleep 10 # new accounts take a moment to appear

echo "3/5 Giving it only what publishing needs"
# Website, database rules, database settings (not the records), and checking which services are on.
for role in firebasehosting.admin firebaserules.admin datastore.indexAdmin serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$ACCOUNT" --role="roles/$role" --condition=None --quiet >/dev/null
done

echo "4/5 Trusting the main branch of $REPO"
gcloud iam workload-identity-pools describe github $POOL >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create github $POOL --display-name="GitHub"
gcloud iam workload-identity-pools providers describe my-mony $POOL --workload-identity-pool=github >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc my-mony $POOL --workload-identity-pool=github \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='$REPO' && assertion.repository_owner_id=='$OWNER_ID' && assertion.ref=='refs/heads/main'"

echo "5/5 Linking them"
gcloud iam service-accounts add-iam-policy-binding "$ACCOUNT" --project="$PROJECT" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" --quiet >/dev/null

echo "Done. Wait about 5 minutes, then on GitHub open Actions, choose the pipeline and press Run workflow."
