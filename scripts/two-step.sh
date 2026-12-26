#!/usr/bin/env bash
# Run in Google Cloud Shell, signed in as the owner of the Firebase project.
#   bash scripts/two-step.sh                     turns on authenticator-app codes (once)
#   bash scripts/two-step.sh reset you@mail.com  removes the second step from one account (lost phone)
set -euo pipefail
PROJECT=test-e77e7
API=https://identitytoolkit.googleapis.com
call() { # method, address, body
  curl --silent --show-error --fail-with-body -X "$1" "$API/$2" -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "Content-Type: application/json" -H "X-Goog-User-Project: $PROJECT" -d "$3"
}
if [ "${1:-}" = reset ]; then
  EMAIL=${2:?Give the email of the account}
  ID=$(call POST "v1/projects/$PROJECT/accounts:lookup" "$(jq -n --arg e "$EMAIL" '{email:[$e]}')" | jq -r '.users[0].localId // empty')
  [ -n "$ID" ] || { echo "No account has the email $EMAIL"; exit 1; }
  call POST "v1/projects/$PROJECT/accounts:update" "$(jq -n --arg id "$ID" '{localId:$id, mfa:{enrollments:[]}}')" >/dev/null
  echo "Done. $EMAIL can sign in without a code. The records are not changed. Set up two-step login again in the app."
else
  # Accepts the code just before and just after the current one, for phones whose clock is slightly off.
  call PATCH "admin/v2/projects/$PROJECT/config?updateMask=mfa" \
    '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":1}}]}}' | jq '.mfa'
  echo "Done. Two-step login can now be turned on in the app."
fi
