#!/usr/bin/env bash
# Run in Google Cloud Shell, signed in as the owner of the Firebase project.
# Gives an account paid time, for example after a transfer:
#   bash scripts/plan.sh you@mail.com month
#   bash scripts/plan.sh you@mail.com year
#   bash scripts/plan.sh you@mail.com forever
# Time is added after what the account already has.
set -euo pipefail
PROJECT=test-e77e7
EMAIL=${1:?Give the email of the account}
case "${2:?Choose month, year or forever}" in
  month) ADD="1 month" ;; year) ADD="1 year" ;; forever) ADD="" ;; *) echo "Choose month, year or forever"; exit 1 ;;
esac
call() {
  curl --silent --show-error --fail-with-body -X "$1" "$2" -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "Content-Type: application/json" -H "X-Goog-User-Project: $PROJECT" ${3:+-d "$3"}
}
ID=$(call POST "https://identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:lookup" "$(jq -n --arg e "$EMAIL" '{email:[$e]}')" | jq -r '.users[0].localId // empty')
[ -n "$ID" ] || { echo "No account has the email $EMAIL"; exit 1; }
DOC="https://firestore.googleapis.com/v1/projects/$PROJECT/databases/(default)/documents/access/$ID"
NOW=$(call GET "$DOC" 2>/dev/null || echo '{}')
# Start from the latest of: today, the end of the free period, the end of the paid time.
FROM=$(date -u +%s)
START=$(echo "$NOW" | jq -r '.fields.start.timestampValue // empty'); PAID=$(echo "$NOW" | jq -r '.fields.paidUntil.timestampValue // empty')
[ -n "$START" ] && T=$(date -u -d "$START + 61 days" +%s) && [ "$T" -gt "$FROM" ] && FROM=$T
[ -n "$PAID" ] && T=$(date -u -d "$PAID" +%s) && [ "$T" -gt "$FROM" ] && FROM=$T
if [ -n "$ADD" ]; then UNTIL=$(date -u -d "$(date -u -d "@$FROM" '+%Y-%m-%d %H:%M:%S') UTC + $ADD" +%Y-%m-%dT%H:%M:%SZ); else UNTIL=2999-12-31T00:00:00Z; fi
call PATCH "$DOC?updateMask.fieldPaths=paidUntil" "$(jq -n --arg t "$UNTIL" '{fields:{paidUntil:{timestampValue:$t}}}')" >/dev/null
echo "Done. $EMAIL has all features until $UNTIL"
