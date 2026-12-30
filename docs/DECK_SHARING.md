# Decks shared between friends (v0.9.165, migration 055)

A deck, with its subdecks, can be opened to another person who has cards here: the owner of Personal OS and the friends on the Cards page share with each other in the same way, in either direction.

## Premises

1. **A card is two things.** What it says can be shared. How well one person knows it cannot: a schedule measures one memory. So the words are read from their owner, and every answer stays in the workspace of whoever gave it.
2. **One source of truth.** The friend's app keeps a copy to work offline; the owner's cards replace it wherever they differ. Nothing of a shared deck is written into the friend's records but their own answers (`card:sh.<share>.<note>.<number>`).
3. **The server decides what is seen.** `public.pos_deck_share_v1` is the one door. A friend gets the notes with a card in that deck, never one that is held back, and never a due date, a history, or anything else of the workspace.
4. **What a person shows of themselves is their own switch.** Progress and the review as it happens are off until that person turns them on, for that deck and that friend.
5. **The live signal only says that something changed.** The truth is asked for. A lost signal costs seconds, never correctness.

## What each side chooses

| | Who decides | At first |
|---|---|---|
| Which deck, and notes held back | The owner | All of the deck; cards added later are shared too |
| Study it, or look only | The owner | Study |
| Add, change and delete cards | The owner | Only the owner |
| My progress (due, answered today, known well, % right) | Each for themselves | Off |
| My review as it happens (the card, its turn, the last rating) | Each for themselves | Off |
| When it stops: the deck disappears, or the friend keeps a copy | The owner, when stopping | Asked |
| Copy a card into one's own deck | The friend | Always possible |

A note is held back whole: the cards of one note share its text, so hiding one of them would still show its answer.

A copied card carries the friend's progress. The shared one steps aside while the copy exists, so nothing is asked twice, and comes back if the copy is deleted.

## Using it

- **Share:** ⚙ beside a deck › Share, the friend's email, Share. They need an account that has been let in. They see the offer in the Anki tab and accept or decline.
- **A friend's decks** are under "Shared with you". ⚙ › Sharing: what you show them, and Leave.
- **Watch:** "● Reviewing now · Watch" under the deck. The person who is watched sees "👁 … can watch" during the review.

## How it works

- **Tables:** `pos_private.deck_shares`, `pos_private.deck_share_media`. Not readable directly by any account.
- **Keeping up:** each share has a version. When it moves, the app asks for the index (note, revision, card number, deck) and then only for the notes whose revision differs.
- **What moves the version:** a trigger on `pos_private.changes`. An ordinary review does not. Anything that goes wrong there is let go, so the owner's sync cannot fail over a share.
- **Live:** `realtime.send` to a private channel per account, `anki:<user id>`, which that account alone may hear; nobody may send. Without it the app asks every 4 seconds while a deck is shared, every 30 seconds while the Anki tab is open, and every 10 minutes otherwise. The channel is opened only for someone who shares a deck or has the Anki tab open.
- **A friend's change** is written to the owner's own records with a new revision, as a sync would, so the owner's devices pull it. An older version never overwrites a newer one.
- **Images:** a friend can read exactly the images the shared notes name (`pos-anki-media`). A Cards account now has its own folder there, up to 50 MB, used only for the decks it shares.
- **Speech:** the cloud job (`CLOUD_VOICE.md`) also makes the speech of shared decks, in the folder of the person who studies them.
- **Stopped with a copy:** the server keeps what the friend could see until their app has saved it and synced it, then deletes it.

Code: `src/anki-share.js`, `src/anki.js`, `supabase/migrations/055_deck_sharing.sql`. Tests: `tests/deck-sharing.mjs` (every action as the owner, the friend, another friend, a stranger and nobody), `tests/deck-sharing-browser.cjs` (three people, one of them without the live channel).

## Setting it up

Run `supabase/migrations/055_deck_sharing.sql` in the SQL Editor, then merge. `docs/check_installed_migrations.sql` then says "055 deck sharing: true". Until it has run, the app says so under Share and everything else works as before.

## Limits

- Sounds do not travel.
- No message is sent outside the app: a friend sees an offer when they open their Anki tab.
- A share belongs to one cloud workspace. If the owner moves to another one, share again from there.
- Whoever runs the Supabase project could read what is in it, as before.
