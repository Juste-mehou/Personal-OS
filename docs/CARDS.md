# Cards: the Anki part for someone else (migrations 050 and 051)

A page of its own with only the Anki part of Personal OS, for a person who has their own login, password and cards. Built from the same source files, so a fix to the Anki tab reaches it at its next deployment. The OS itself is unchanged.

## Premises

1. **Hiding is not refusing.** What an account may do is decided on the server. `pos_private.owner_access` stays the owner's list; a second list, `pos_private.cards_access`, holds cards accounts. Every function that asks for the owner's list refuses them untouched, and so will any later one. Only the sync service and the voice clips bucket know the second list.
2. **Browser storage belongs to an address.** Cards is published at an address of its own, so its local copy never mixes with the owner's, even in one browser.
3. **One right answer needs no question.** The same card answered on two devices while offline keeps both reviews, and the later one sets the date (the rule of a second import). The later edit of a note wins; a deletion wins.
4. **An app that knows only cards must never open a whole OS.** The page names itself to the server, which refuses an owner's account there.

## What a cards account has

| | |
|---|---|
| Records | One workspace, Anki records only, 30,000 notes and cards together (`max_records`) |
| Voice clips | Its own folder, 200 MB (`voice_bytes`) of the 1 GB everyone shares. At the cap, pieces no longer planned are cleared (once a day) and the rest follows |
| Not | Schedule, goals, Spirit, companions (so none of the owner's paid AI), calendars, files |
| Shared decks | Shared with and by other accounts that are let in, deck by deck (`DECK_SHARING.md`, migration 055). Images of the decks it shares: 50 MB |
| Who can read it | The person, whoever administers the Supabase project, and for a shared deck the friend it is shared with. Settings says so |

Images and sounds stay on the device where they were added or imported (images can be pasted, dropped or chosen since v0.9.161; only the owner's travel between devices, migration 053); to have them on another device, export the deck and import it there. The scheduler is SM-2, as in the OS: a collection that used FSRS keeps its dates and history, but new intervals are SM-2's. The page must be online to open; once open it works offline.

## What comes over from the OS's Anki, and what does not

**The same, being the same source:** decks, review, Browse, Add, text and package import, export, image occlusion; and all of voice: review by voice with its code word, spoken ratings, read-back and pauses, read aloud, voice to text (this device or one's own computer), speech prepared two days ahead on the computer and taken by the phone, and every setting of the three.

**Not transferred:** the owner's cards, deck options, images, prepared speech, and settings (they are kept per device, so a new person starts from the defaults).

The OS's own voice tests run on this page through `tests/support/voice-on-cards.cjs`: review, sharing and listening in CI; prep, keep and thumb by hand, the same way.

## Setting it up (once)

1. **Supabase › SQL Editor:** run `supabase/migrations/050_cards_accounts.sql`. `docs/check_installed_migrations.sql` then says "050 cards accounts: true".
2. **Cloudflare › Workers & Pages:** a second Pages project on this repository. Build command `npm run build`, output directory **`dist/cards`** (never `dist/site`, which is the OS), and two build variables:
   - `CARDS_SUPABASE_URL`: the project URL
   - `CARDS_SUPABASE_KEY`: the publishable key (`sb_publishable_…`). The build refuses any other kind.
3. **Its address:** add a custom domain to that project, such as `cards.jmsquared.work`, with the CNAME it asks for at Porkbun.

## Letting people in (migration 051)

Anyone who opens the page can create an account, and gets nothing until the owner approves it. A login and access are two things: Supabase makes the login, `cards_access` gives the cards.

**Turning it on (once):**
1. **SQL Editor:** run `supabase/migrations/051_cards_sign_up.sql`.
2. **Supabase › Authentication › Sign In / Providers:** "Allow new users to sign up" on, and under Email, "Confirm email" off. Supabase's own mail service writes only to the project's team, so nobody else would receive the confirmation. Emails are therefore unchecked: approve someone only when they have told you they asked.

**Each time:** they choose **Create an account** and see "Almost there". The owner signs in **on the Cards page** with their own Personal OS login, which shows "Who has cards" (never the owner's data): Approve, Decline, or Remove. An approved page opens by itself within half a minute. No message is sent to the owner; the page tells the person to say they asked. At most 50 can wait at once. Declined and removed accounts cannot ask again, and can be approved later.

**By hand instead:** Authentication › Users › Add user › **Create new user** (not "Send invitation": its link needs a page Cards does not have), then
```sql
insert into pos_private.cards_access(user_id)
select id from auth.users where lower(email)=lower('THEIR_EMAIL') on conflict do nothing;
```
Never `owner_access`: that list has everything.

**Forgotten password** (then send them the new one; the page asks them again to change it):
```sql
update auth.users set encrypted_password=extensions.crypt('NEW_PASSWORD',extensions.gen_salt('bf')),
 raw_user_meta_data=coalesce(raw_user_meta_data,'{}')-'cards_own_password' where lower(email)=lower('THEIR_EMAIL');
```
**Stop access** (their cards stay on the server; put them back on the list to resume): `delete from pos_private.cards_access where user_id=(select id from auth.users where lower(email)=lower('THEIR_EMAIL'));`

**Their speech** is made in the cloud once `docs/CLOUD_VOICE.md` is set up; until then, by a computer with the page open.

## Code

`cards/` (the frame, its style, its manifest), `scripts/assemble-cards.mjs` (which shared files go in, and the few words that differ), built by `npm run build` into `dist/cards/`. Tests: `tests/cards-accounts.mjs` (what each kind of account may do, function by function, read from the database), `tests/cards-browser.cjs` (the page, on a laptop and a phone, against the real migrations).
