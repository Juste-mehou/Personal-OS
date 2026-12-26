# Speech made in the cloud

Every hour a small job on Google Cloud looks at the cards due today and in the next two days, for you and for everyone you let into Cards, and records what is missing in Kokoro's voice. What is recorded stays until its card changes or is deleted.

## Set it up (about 15 minutes, once)

**1. The database.** Supabase › SQL Editor: paste `supabase/migrations/052_voice_maker.sql`, Run.

**2. A login for the job.** Supabase › Authentication › Users › Add user › Create new user. Any address you own that has no account here (with Gmail, `you+voice@gmail.com` works), a long password, "Auto Confirm User" on. Keep the password for step 4. Then in the SQL Editor, with that address:

```sql
insert into pos_private.voice_makers(user_id)
select id from auth.users where lower(email)=lower('VOICE_LOGIN_EMAIL') on conflict do nothing;
```

Never on `owner_access` or `cards_access`: this list lets it read card text and add recordings, nothing else.

**3. Google Cloud.** At https://console.cloud.google.com, create a project (for example `personal-os-voice`) and link a billing account to it (this is where the card is asked for). Then Billing › Budgets & alerts › Create budget, $1 a month, so an email tells you if anything ever costs. An alert warns; it does not stop the job.

**4. The job.** With that project chosen, open Cloud Shell (the `>_` button at the top right) and paste:

```bash
rm -rf Personal-OS && git clone --depth 1 https://github.com/Juste-mehou/Personal-OS.git && bash Personal-OS/cloud/voice/setup.sh
```

It asks for the Supabase URL and publishable key (the same two as the Cards page), the voice login's address, and its password (not shown as you type; it is kept in Google's Secret Manager). It then creates everything and runs the job once.

## See that it works

Google Cloud › Cloud Run › Jobs › `personal-os-voice` › Executions: each run's log says how many pieces it made for each account (numbered, never named). In the OS and in Cards, the line under the decks says when the cloud last looked while something is missing.

## What it costs

Within the monthly free amounts as they stood in December 2026: the job (240,000 processor-seconds; every hour uses about 45,000), one schedule of three, one secret, and an image of a few hundred MB kept in Artifact Registry (the first 0.5 GB is free; each new set-up adds one, so delete old ones there if it grows). The recordings are in Supabase, 1 GB in all on its free plan; each friend may use 200 MB.

## Change or stop it

- **New password, or a change in `cloud/voice`:** run step 4 again. Changes to how text is read need nothing: each run takes the newest code from the repository.
- **Pause:** Cloud Scheduler › `personal-os-voice-clock` › Pause. Three hours later a computer with the OS open makes the speech again, as before.
- **Stop for good:** delete the Google Cloud project, and in Supabase delete the voice login.
