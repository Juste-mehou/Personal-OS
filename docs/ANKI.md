# Anki in the OS (v0.9.95–0.9.96, text import v0.9.119, migration 046)

The Anki tab replaces the Anki app for the owner's reviewing: the decks continue exactly where
they were, and a review works the way it did (reveal, Again / Hard / Good / Easy with the next
interval shown, back to the previous card, edit mid-review, Anki's keys). Spirit does not read
these records yet; its lookups come later, on top of the same records.

## Premises

1. **A card's schedule is a fact of its own.** Type, queue, due, interval, ease, lapses and steps
   left are kept exactly as Anki stores them, with the whole review history (`[id ms, button,
   ivl, lastIvl, factor, ms, kind]`, Anki's own seven values). So an imported card is due on the
   same day as in Anki and moves the same way when answered.
2. **The scheduler is Anki's.** `src/kernel/anki.js` transcribes the v3 SM-2 rules from Anki's
   `rslib/src/scheduler` (states, learning steps, review intervals, fuzz ranges, the day boundary
   at the rollover hour, deck limits, the interleaving of new cards). Its tests carry Anki's own
   test vectors. FSRS is not implemented; the presets keep the FSRS parameters they had, for later.
3. **Two kinds of note.** A *cloze* note (text with `{{c1::…}}` deletions, extra text on the back)
   and an *image occlusion* note (one image, masks with normalized coordinates, "hide all, guess
   one" or "hide one"). Every Anki note type becomes one of them at import: Basic becomes
   `front<br>{{c1::back}}`; a reversed pair becomes `{{c1::A}}<br>{{c2::B}}` on one note, each
   direction keeping its own card and history (front-to-back is c2); type-the-answer becomes a
   plain cloze; the Image Occlusion Enhanced add-on's one-note-per-mask notes are grouped by image.
4. **One synced record set.** Collection key `anki-v1` (account scope), object records: `meta`
   (creation time, rollover, learn-ahead), `deck:<id>`, `preset:<id>`, `note:<id>`, `card:<id>`.
   Ids are Anki's; new notes and cards get millisecond ids too, so a later export to Anki stays
   possible. Migration 046 lets the server accept them (`ankiRecord`, up to 400 KB each).
5. **Media are bytes, not records.** Images and sounds live in this device's IndexedDB
   (`personal-os-anki-media`) under their Anki file names, filled by the import (only files the
   notes reference) and by the editor. Since v0.9.161 images also travel between the owner's devices
   through a private bucket (`pos-anki-media`, migration 053, `src/anki-images.js`): one object per
   image, named by a hash of its name, sent once and taken once, never deleted by itself. Sounds do
   not travel. A device that lacks an image says so on the card until it comes.
6. **Nothing is lost on a second import.** Histories unite by review id; the side with the latest
   review keeps the card's state; a note is replaced when Anki's copy is newer.

## Import

File › Export › Anki Collection Package in Anki (sync first). The tab reads the zip in the
browser: the new format (`collection.anki21b`, zstd) through `fzstd`, legacy packages
(`collection.anki21`/`.anki2`) directly, both through `sql.js`; the two libraries load on demand
from `vendor/anki/` next to the hosted app (like pdf.js). Anki's `COLLATE unicase` is blanked in
the schema text before opening (same length, so the file stays valid). Deck options and deck kinds
are decoded from Anki's protobuf (`deck_config.proto`, `decks.proto`) by a small reader.

The owner's real export (1,176 notes, 1,657 cards, 13,073 reviews on existing cards; 84,000 more
belong to deleted cards and are not imported) converts in about 80 ms in Node and 1.1 s in the
browser including media bookkeeping; every card was checked field by field against its SQLite row
(`tests/anki-import-real.mjs`, run when `ANKI_COLPKG` points at an export).

## Import text (v0.9.119)

**Import text** (Decks, and the empty tab) adds notes written one per line, from a `.txt`/`.csv`
file or pasted, in Anki's own text format, so the same file also imports in Anki
(docs.ankiweb.net/importing/text-files.html). `src/kernel/ankitext.js` reads it; tests in
`tests/kernel-anki-text.mjs` and `tests/anki-text-import-browser.cjs`.

- **Headers** at the top, `#key:value`: `separator` (Comma, Semicolon, Tab, Space, Pipe, Colon or the
  character), `html`, `tags` (added to every note), `deck` (name or id; missing decks are made with
  their parents), `notetype`, `columns` (a column named Tags, Deck or Notetype is used as such), and
  `notetype column`, `deck column`, `tags column`, `guid column` (numbers from 1). Any other line
  starting with `#` is a comment.
- **Fields**: split by the separator; a field in double quotes may hold the separator and newlines,
  `""` is a quote; a quote that does not close is an ordinary character. Without a separator header:
  tabs when the text has any, commas for a `.csv`, otherwise each line is one field (a sentence with
  commas stays one cloze).
- **Notes**: every note is a cloze, converted as the package import converts: Cloze keeps its text
  and the other fields become the extra; Basic becomes `front<br>{{c1::back}}`; Basic (and reversed)
  becomes `{{c1::A}}<br>{{c2::B}}`; optional reversed only when its third field is filled. Without a
  notetype, a line with `{{c1::…}}` is a cloze and a line with a back is a Basic. Image occlusion is
  refused (it needs its image: import a package). A line under `#notetype:Cloze` without a deletion
  is skipped, as in Anki.
- **Text** is plain unless `#html:true` (or, without the header, the text uses HTML tags): `<`, `>`
  and `&` show as typed, and a newline in a quoted field is a line break.
- **Deck**: the one named in the text, else the one chosen in the panel.
- **Twice**: a note with the same text (however it was written, in the editor or imported) is not
  added again; it takes the line's extra and tags (tags are joined, never removed) and keeps its
  cards and their schedule, as Anki updates a duplicate.
- **On screen**: a file fills the box, so what is imported is what is shown; the line under the box
  says how many notes and cards Import will add, the deck named in the text, and which lines are
  skipped and why. Import applies at once (undo instead of confirm); the result card says what was
  added, updated and skipped, with **Undo**, which removes what the import added and gives an
  updated note its earlier extra and tags back unless it was edited since. New cards come after the
  last new card, in the order of the lines.

## The screen

- **Decks**: the tree with new / learning / due counts computed with Anki's limits (a subdeck's
  allowance is the minimum along its deck chain; reviews also cap new cards; interday learning
  counts as reviews). Tap a deck to study it and its subdecks. ▾/▸ beside a deck with subdecks folds them away (the fold is remembered on the device; the parent's counts include the folded subdecks).
- **Review**: Space or Enter reveals, 1–4 answer (Space after reveal is Good), Ctrl+Z or
  "Previous" goes back one card (the card's row is restored and the review entry removed), E or
  "Edit" opens the note. D or "Move" moves the card on screen to another deck (as Anki's Change
  Deck: the card alone; the note's own deck follows when all its cards end up there); a card moved
  out of the studied decks leaves the session. Learning cards come back within the session when their time comes, or
  up to 20 minutes early when nothing else is left (Anki's learn-ahead). The bar over the card (Previous, Edit,
  Move, Voice, Decks) stays in sight down a long one, and the next card begins at its beginning (v0.9.168).
- **Editor**: cloze text with a "[…]⁺ New" button (Ctrl+Shift+C wraps the selection; "[…] Same", or Alt,
  reuses the number), extra, deck, tags, a preview of every card's front; or an image with masks
  drawn by dragging. The tools above and **Save** below stay in sight while the card between them scrolls,
  over a phone's keyboard too (v0.9.167, see *Writing*). Pictures are pasted, dropped or chosen (camera or library on a phone) in both,
  and show inside the text where they sit (v0.9.161); Text and Extra each have an image button (v0.9.163). They are made small when added: at most
  1600 px wide and 2400 tall, WebP (JPEG in Safari); Discard keeps nothing. Enter is `<br>`, and the box follows
  the cursor (v0.9.166); a text
  nobody changed is saved letter for letter. Saving makes a card for every deletion or mask that has none; cards whose
  deletion was removed are kept and show the whole text, as Anki keeps them.
- **Deck actions** (⚙ beside each deck, as in Anki): *Rename* (subdecks follow; `::` moves a deck
  under another), *Options* (the preset the deck uses, shared with the decks that use it: limits,
  steps, intervals, multipliers; or a new preset copied from it), *Export* (the deck and its
  subdecks as a legacy `.apkg` with scheduling, history and media; cloze notes keep their text,
  image occlusion notes use Anki's built-in image occlusion type; Anki shifts due days by the
  difference in creation dates), *Reset* (Anki's Forget: every card in the deck and its subdecks becomes new
  again in its original order; history kept with a reset entry; counts of reviews and lapses reset
  only if asked), *Delete* (the deck, its subdecks, their cards, and notes left without cards).
- **Browse** (v0.9.167, see *Browse*): search and filters; each row shows the cards' state, the tags, and when the
  card was added and last edited; several cards can be moved, tagged or deleted at once.

## Writing (v0.9.167)

One bar of tools serves Text and Extra, whichever the cursor is in: new and same cloze, **bold** (Ctrl+B), *italic* (Ctrl+I), underline (Ctrl+U), bulleted list (Ctrl+Shift+8), numbered list (Ctrl+Shift+7), highlight (four colors), text color (five), clear formatting (Ctrl+\\). Pressing one leaves the cursor in the text. Code: the box in `src/anki-images.js`, the bar in `writingTools` (`src/anki.js`).

- **What a card says stays Anki's HTML.** Bold is `<b>`, a list `<ul><li>`, a color `<span style="color: …">`, so an export looks the same in Anki. The box shows formatting and lists as they look; what it does not know (a table, a link, a tag without its end) is shown as written. A text nobody changed is given back letter for letter; in one that was changed, a tag that says more than the box shows (a class, a size) is kept.
- **Enter** is a line break, and in a list the next line of the list; twice leaves the list.
- **Tab** (v0.9.170) stays in the text. In a list the line goes one level in, under the line above it, and **Shift+Tab** brings it one level out (the outer level stays a list; Enter twice, or the list button, leaves it). Elsewhere it writes a tab, two em spaces, because HTML draws a tab character as one space; one Backspace, or Shift+Tab, takes it back. With words selected, each of their lines moves, and nothing is written over. Backspace on an empty line of an inner list brings it out. In a review, a text with a line that begins with a tab is read from the left, in the middle of the card, as a list is. In **Import text** Tab writes a real tab, which parts front from back. To go from Text to Extra, press in it.
- **A deletion over several lines of a list** gets its marks on each line, with one number: one card, every line hidden.
- **Highlights are veils** (partly transparent), so the same card reads on white and on the dark theme; the text colors have about the same contrast on both.
- **Copied** text goes to other apps as plain words, and between these boxes with its formatting and pictures. A paste from elsewhere is plain text.
- **Save** is the word on new and existing cards. A new card saved leaves an empty editor of the same type with the same deck and tags, and says what was saved; those tags alone are not a draft, and the window keeps its height so that Save stays where it was. An existing card saved closes. What was saved is said large in the middle for about two seconds (v0.9.168): a warm sentence, never the same twice in a row, and under it how many cards and where. It takes neither the cursor nor a click, and goes sooner when the writing goes on.

- **Preview** (v0.9.168): when a text makes several cards, each front has its number in a colored band, "Card 1", "Card 2"; a deletion whose own number is another one (c1 and c3) says that too.
- **Ways out** (v0.9.168): × (or Escape) and Save. Discard shows once something is changed. There is no Close beside them.
- **A window** (v0.9.169): the editor stands over whatever tab is open and holds nothing up: the tabs, the schedule, Browse and a review work behind it. Its title moves it, its edges and corners resize it (340 by 240 px at least), a double click on an edge gives the usual size, and ⤢ gives it all the room under the tabs, and back. Until it is moved it stands in the middle under the tabs, as tall as what is in it. The place and the size are kept on each device, for the next card and after a reload, and brought onto a smaller screen. The text, or the picture, takes the room. Escape closes it only from inside it.
- **On a phone** it is a sheet from the bottom, 60% of the screen until its top edge or title sets another height, which is kept. Lists and a review's answers end above it, and it steps down to its title while the keyboard is up for a field elsewhere.
- **One window**: another card asked for takes it over where it stands, and the first is kept as when it is closed; the same card asked for again brings it forward. A dialog of the Anki tab (Options, Import text, Share) comes in front of it and leaves it as it was.
- **A card changed behind it**: moved or tagged in Browse, the window follows, unless that field was changed in it too, so Save does not put it back. Deleted: the window says so, and Save makes it again as a new card. The deck chosen deleted: another is taken, and named. Another workspace opened: the window closes, and what was written stays a draft of the first. What was done is said over the tab that is seen, with its Undo.

## Browse (v0.9.167)

Code: `src/kernel/ankibrowse.js` (what is shown and what a change writes, pure), `src/anki-browse.js` (the screen).

| Filter | Choices |
|---|---|
| Deck | one deck with its subdecks |
| Tag | one tag with the tags under it (`a` holds `a::b`), or no tag; a tag on a row is a filter too |
| Personal or shared | Personal; Shared by me (in a deck with a friend on its Share, or under it; a card held back from them is personal); Shared with me |
| Study state | New, Learning, Due today, Suspended, Hard (forgotten 2 times or more; the most forgotten first) |
| Date added, Last edited | Today, last 7 or 30 days, last 12 months, or chosen dates (both days whole) |
| Order | last edited, edited longest ago, newest, oldest, most forgotten |

All filters hold together, with the words typed. Deck, owner and state must be true of one and the same card of the note. The dates are the note's `created` and `modified`, there since the import; answering a card does not change them, moving or tagging it does. The list comes back as it was, at the same place, after a card is opened, saved or closed; it is forgotten when the app is reloaded.

**Hide filters** beside the search hides the band and **Filters** shows it again; each device keeps it as it was left (at first shown, hidden on a phone). While it is hidden the button counts the filters in use, and each is named under the search with × to remove it.

**Several at once**: tick cards (Shift and a click ticks all between), then Move, Add tag, Remove tag (each at once, with Undo, which leaves alone what was changed since) or Delete (asked first: the history goes too). A friend's cards cannot be ticked; they are opened one by one.

**Duplicate** (v0.9.168), on each of one's own cards: the copy comes out of the row as a second sheet and opens as "Duplicate", with the text, extra, pictures, hidden parts, tags and deck, and none of the review history. It is a new card once it is saved, and then stands under the card it came from, marked Copy, until something else is asked of the list. Left unchanged it leaves nothing; changed and left, it waits in Add. A friend's card has *Copy to my deck* instead.

## What is written is kept (v0.9.166)

Nothing written in **Add**, in a card's editor or in **Import text** is lost by leaving it. It is kept on the device as it is written: 0.3 s after a change, and at once when the page is hidden, reloaded or closed. Code: `src/anki-drafts.js` (the store) and the editors in `src/anki.js`; the architecture is §11.65.

| Left without Save (×, Close, Escape, another tab, a reload, a crash) | What happens |
|---|---|
| A new card | Waits in **Add** as it was: text, extra, tags, deck, pictures, masks. The decks show it under "Not finished yet". It becomes a card only with Save. *Start another card* leaves it waiting and opens an empty one. |
| A card that exists | Its changes are saved in the card, with Undo. After a reload or a crash, at the next start. |
| A card that cannot be saved (no deletion left, changed or deleted elsewhere meanwhile, a friend's deck out of reach) | The card stays as it was; the changes wait under "Not finished yet", which says why. |
| Text to import | Waits in **Import text**. |

**Discard** is the only way to drop a writing, and has Undo. Going back to the Anki tab finds an open editor as it was. If the device has no room to keep a text, the editor says so and the browser asks before leaving. Drafts stay on the device where they were written; they do not sync. Not covered: the deck Options, the email in Share, and the browser's own boxes for a deck's name.

## Review by voice (v0.9.125)

In a deck's review, **🎧 Voice** in the review bar (or **V**) turns the review into a conversation; **■ Voice**, **Stop** in the strip, **Decks**, or saying "stop" (while rating) ends it. Code: `src/voice-review.js` (the loop and the strip), `src/kernel/voice.js` (the pure parts); the architecture is §11.25.

- **The question** is read with the deletion said as "blank" (its hint after it). A deletion alone on its line (a Basic note made a cloze: question, line break, answer) is not said at all, so only the question is read.
- **The answer** (simpler since v0.9.140): the owner thinks, for as long as they like, silently or aloud; pauses never end it. It ends with the **code word** ("final answer", Spirit › Settings › Review by voice), a **tap anywhere in the review** (Show answer included; not on the other buttons or a dialog; a finger that scrolls is no tap), or **Space**. Nothing checks the answer: the owner knows whether they knew it. While thinking, nothing said but the code word and "read again" does anything. A tap is the fastest: the code word waits for Whisper to write the last few seconds heard.
- **The answer read back** (a setting): the answer only, the sentence with the answer (the default), or the sentence and the extra; "more" reads the extra.
- **Read again** (v0.9.150): the **↻ Read again** button in the strip, **R**, or saying "read again" (or "repeat") reads the question once more while you think, and the answer once more while you rate. "Again" alone is the rating.
- **The rating** by voice: again, hard, good, easy (also one to four, and the ways Whisper hears them: "heart", "could", "for"), or the buttons and keys as always. "Previous" (or "undo") goes back a card. It may be said in any small talk ("so, again", "yeah, that was hard"): the one rating named is taken. Two named, or one among other words ("a good question"), is asked back: "Good?". "Not good" is none. The same holds while the answer is read, except that nothing is asked then. What is not understood is said at once: "Didn’t catch that." The tap that ended the answer never presses the rating button that appears under the finger.
- **Image occlusion cards** go as the others (v0.9.164): "Image card. Look at the screen.", then "done" (or a tap) shows the answer and the rating is said. There is nothing to read after it, except the extra when Settings has it read; "more" reads the extra too.
- **Taps and keys keep working** throughout, and the voice follows at once (v0.9.150): a rating tapped while it reads stops it and the next question starts; Show answer, or a tap on the card, during the question goes to the answer; a tap on the card during the answer makes it quiet, so you can say the rating.
- **The dot at the card's corner** (v0.9.150): filled, this card's voice is on this device and plays at once; hollow, it is not (a phone then reads it with its own voice; a computer makes it); pulsing, it is coming from the server. An image card has no dot.
- **If you leave the app** during a review, the card is read again when you come back. If the phone keeps the sound shut, the strip says so: tap anywhere.
- **The pause between sentences** is short (0.15 s, 0.25 s between lines); Spirit › Settings › Review by voice changes it.

What is said aloud is made ahead while the owner thinks (this card's answer, the likely next question), so the replies come without the wait of making speech. The architecture is §11.25, §11.40 and §11.50.

**Ready before you start (v0.9.133).** What the voice says is made once and kept on the device, so a card heard before plays at once, with no model loaded. Under the decks, a line counts the cards due today, tomorrow and the day after (every deck, each day's new cards included) whose question and answer are ready: "🎧 Voice ready: today 84 of 120 cards, tomorrow 30 of 95, the day after 0 of 70." They are prepared on their own, and nobody has to start it: on a computer whenever the OS is open, in front or behind other windows, from a minute after you last used it; on a phone while the Anki tab shows; never during a session. **▶ Start** does it at once, even while you work (and downloads the voice the first time); **⏸ Pause 1 h** holds it for an hour, then it goes on by itself (v0.9.151). What is made goes to the phone as it is made. Chrome can put a tab behind others to sleep to save memory, and nothing is made then: pin the OS's tab (right-click, Pin), or add the site under Chrome's Settings › Performance › Always keep these sites active. An edited card is simply made again. Spirit › Settings › Review by voice can make it "Only when I press Start"; Spirit › Settings › Read aloud says how much is kept and can clear it. The architecture is §11.33, §11.38 and §11.51.

**From the computer to the phone (v0.9.134).** When both are signed in, the computer sends what it prepared to the owner's Supabase storage, and the phone takes it a few seconds after it opens, before the Anki tab: a phone that has never downloaded the voice still reviews with no wait. The line says "N pieces of speech came from your computer." Both devices must read alike (the same voice and speed in Spirit › Settings › Read aloud, the same "After your answer, read" in Review by voice); the line says when they do not. The server needs migration 049 once (`supabase/migrations/049_voice_clips.sql`; the line says so until it is applied). The architecture is §11.34.

## Sync of an import

Sync refuses to send more than 1,000 changed records unannounced (a guard against a bad
restore). An import announces its size first (`stage2Sync.expectBulk`), so sync sends the
records in parts the server accepts (1,000 records and 2 MB per request, collection scaffolds
first) and spends the announcement once everything is acknowledged. A device that imported before
this existed sees "Cloud sync is paused" in the Decks view with a button that announces the
import and sends it. `tests/anki-sync-browser.cjs` runs this against the real migrations.

## Writes and speed

A commit re-encodes the whole workspace (about 150 ms with a real collection), so an answer
updates the screen at once and the record is committed about 120 ms later (900 ms during a review by voice, so the next question starts first); successive answers
coalesce; hiding or closing the tab flushes. The cached model is patched in place, so every
screen sees the change before the commit lands. Measured: 14 ms per answer on the owner's
"Must deck every morning".

## Not in this release

Suspend, bury, flags, custom study, statistics, filtered decks, FSRS, MathJax rendering (two
notes use it; the markup shows as text), typing the answer, sync of sounds, per-deck options editing beyond the Options dialog, export of the whole collection at once (export is per deck).

Decks shared between friends (v0.9.165): `DECK_SHARING.md`.
