#!/usr/bin/env bash
# Puts the speech job on Google Cloud, to run every hour. Meant for Cloud Shell (docs/CLOUD_VOICE.md): it asks four
# things, creates what is missing, runs the job once, and may be run again at any time (to update it, or to change the
# password). It changes nothing else in the project.
set -euo pipefail
cd "$(dirname "$0")"; ROOT=$(cd ../.. && pwd)
JOB=personal-os-voice; REGION=${REGION:-us-east1}; ACCOUNT=personal-os-voice; CLOCK=personal-os-voice-clock; SECRET=personal-os-voice-password
ask(){ local v=""; while [ -z "$v" ]; do read -r -p "$1: " v; done; printf '%s' "$v"; }
PROJECT=${PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}
if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then PROJECT=$(ask "Google Cloud project ID"); fi
echo "Project: $PROJECT, region: $REGION"
URL=$(ask "Supabase project URL (https://....supabase.co)"); KEY=$(ask "Supabase publishable key (sb_publishable_...)")
[[ $URL =~ ^https://[a-z0-9.-]+/?$ ]] || { echo "That is not a Supabase URL."; exit 1; }
[[ $KEY == sb_publishable_* ]] || { echo "Only the publishable key (sb_publishable_...). Never the secret one."; exit 1; }
EMAIL=$(ask "Email of the voice login"); read -r -s -p "Its password (not shown): " PASS; echo; [ -n "$PASS" ] || { echo "No password."; exit 1; }
g(){ gcloud --project "$PROJECT" --quiet "$@"; }
# Wrong details are found here, not in an hour.
CODE=$(PASS="$PASS" EMAIL="$EMAIL" python3 -c 'import json,os;print(json.dumps({"email":os.environ["EMAIL"],"password":os.environ["PASS"]}))' | curl -s -o /dev/null -w '%{http_code}' -X POST "${URL%/}/auth/v1/token?grant_type=password" -H "apikey: $KEY" -H 'Content-Type: application/json' --data-binary @-)
[ "$CODE" = 200 ] || { echo "Supabase did not accept that email and password (it answered $CODE). Nothing was set up."; exit 1; }
echo "Signed in. Turning on the services (a minute or two the first time)..."
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com
SA="$ACCOUNT@$PROJECT.iam.gserviceaccount.com"
g iam service-accounts describe "$SA" >/dev/null 2>&1 || { g iam service-accounts create "$ACCOUNT" --display-name "Personal OS speech"; sleep 10; }
g secrets describe "$SECRET" >/dev/null 2>&1 || g secrets create "$SECRET" --replication-policy automatic
printf '%s' "$PASS" | g secrets versions add "$SECRET" --data-file=- >/dev/null; unset PASS
# Only the newest password is kept (six versions are free).
g secrets versions list "$SECRET" --filter 'state=ENABLED' --sort-by '~createTime' --format 'value(name)' | tail -n +2 | while read -r v; do g secrets versions destroy "$v" --secret "$SECRET" >/dev/null; done
g secrets add-iam-policy-binding "$SECRET" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
# Google builds the container as this account, which new projects leave without the right to (its documentation asks for this).
BUILDER="$(g projects describe "$PROJECT" --format 'value(projectNumber)')-compute@developer.gserviceaccount.com"
g projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$BUILDER" --role roles/run.builder --condition None >/dev/null
WORK=$(mktemp -d); trap 'rm -rf "$WORK" "$WORK.log"' EXIT
cp Dockerfile package.json package-lock.json ./*.mjs "$WORK/"; mkdir -p "$WORK/app/src/kernel"
cp "$ROOT/src/speech.js" "$WORK/app/src/"; cp "$ROOT/src/kernel/voice.js" "$ROOT/src/kernel/anki.js" "$WORK/app/src/kernel/"
echo "Building and placing the job (a few minutes)..."
place(){
g run jobs deploy "$JOB" --source "$WORK" --region "$REGION" --service-account "$SA" --cpu 1 --memory 2Gi --tasks 1 --max-retries 0 --task-timeout 55m \
  --set-env-vars "^|^SUPABASE_URL=${URL%/}|SUPABASE_KEY=$KEY|MAKER_EMAIL=$EMAIL|CODE_FROM=https://raw.githubusercontent.com/Juste-mehou/Personal-OS/main/" --set-secrets "MAKER_PASSWORD=$SECRET:latest"
}
# A permission just given takes a few minutes to count at Google: tried again for up to ten.
for n in 1 2 3 4 5 6; do
  if place 2>&1 | tee "$WORK.log"; then break; fi
  if [ "$n" = 6 ] || ! grep -qi "permission" "$WORK.log"; then echo "The job could not be placed. What Google said is above."; exit 1; fi
  echo "Google has not taken in the new permission yet. Trying again in two minutes (you can leave this open)..."; sleep 120
done
g run jobs add-iam-policy-binding "$JOB" --region "$REGION" --member "serviceAccount:$SA" --role roles/run.invoker >/dev/null
WHAT=create; g scheduler jobs describe "$CLOCK" --location "$REGION" >/dev/null 2>&1 && WHAT=update
g scheduler jobs $WHAT http "$CLOCK" --location "$REGION" --schedule '17 * * * *' --time-zone Etc/UTC --http-method POST \
  --uri "https://run.googleapis.com/v2/projects/$PROJECT/locations/$REGION/jobs/$JOB:run" --oauth-service-account-email "$SA" >/dev/null
echo "Running it once now (the first run may take up to 45 minutes; you may close this window)..."
g run jobs execute "$JOB" --region "$REGION" --async >/dev/null
echo "Done. It runs at 17 minutes past every hour. What it did: https://console.cloud.google.com/run/jobs/details/$REGION/$JOB/executions?project=$PROJECT"
