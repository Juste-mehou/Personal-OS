# Muse → Personal OS: daily log

Newest day first. A short copy of the running report kept in the Claude project "OS" (`claude/muse/log.md`, with `questions.md` and `backlog.md`). Muse is Meta's personal AI agent app (September 2026); it is a lens for ideas, never a template: Personal OS is local-first, owner-owned and calm.

## 2026-12-18 — angle 2: approvals, trust and evidence

**State**: [PR #181](https://github.com/Juste-mehou/Personal-OS/pull/181) still open, CI green (Juste merged main with the #183 repair into it), no review comments, so today polishes it rather than opening a second PR (the rule). Juste's #180 (v0.9.151) and #182 (CI minutes) also open. No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.150; #181 stays v0.9.152 / §11.52.

**Findings**
- Meta help, "How Muse works with your guidance and approval": an approval card offers Allow once / for this task / for this site / Always allow / Deny, with "See task details" to read more "before deciding"; "Always ask" asks "before any action"; Muse "learns over time which decisions need your sign off"; you can ask it for "the sources it based its response on"; the Activity log is "a chronological record of actions your Muse has taken and permissions you've given it"; sending an email "cannot be reversed". https://www.meta.com/help/superintelligence/1385290430137537/
- aiskill.market (Sept 30) on the audit trail: Meta promises "a complete audit trail of everything it has done and plans to do", but no walkthrough shows what an entry holds, whether reads are logged or only writes, whether failed or blocked actions appear, or how far ahead "plans to do" reaches. https://aiskill.market/blog/audit-trails-how-much-visibility-does-muse-actually-give-you
- Last 7 days: Muse makes images and 30-second videos in the app (Dec 16; the piece says nothing about labels or watermarks) https://techcrunch.com/2026/12/16/metas-muse-can-now-make-images-and-videos-so-brace-for-holiday-ai-slop ; Muse on Meta glasses in US beta (Dec 16): wake word is the name you gave it, works in the background and "check[s] back in when it's done", "users will still need to unlock their phones for Muse to access sensitive information" https://techcrunch.com/2026/12/16/muse-arrives-on-meta-ai-glasses-in-the-us/ ; Muse in India on WhatsApp (Dec 15) https://techcrunch.com/2026/12/15/meta-brings-muse-to-india-after-forcing-instinct-off-whatsapp

**App walk** (built app, the pill with a confirm card, a calendar event on a taken time and two rule proposals, laptop and phone): every ✓ covers one entry on one day and says so in its label ("Add Gym at 5:30 PM", "Yes, Deep work at 9 AM happened"); a plain ✓ Add on a taken time refuses and names the choices. But on the phone those choices were off the screen: the card is a column under 600 px yet still allowed to wrap, so "Already at that time: Deep work (2:45 PM – 3:45 PM, confirmed)" and Same event / Replace it / Move it after / Add then / Other time… sat in a second column past the pill's right edge, leaving a 300 px hole in the card. The owner was told to choose buttons that were not there. Laptop fine.

**Candidates** (category; impact − effort): the conflict choices stay on the phone's screen (3; 3−1=2) → folded into #181 today; the lock a rule carries said on its proposal card (3; 1: the calendar card says "locked", a rule's card does not); Spirit's refusals and failed adds in Activity, not only its successes (3; audit first, from the audit-trail reading); grip bar without words (1; 1).

**Built** (polish on #181): `src/spirit.css`, one phone rule: the calendar card does not wrap and the overlap block keeps its size; the five choices now sit under the ✓ Add, one line each (31 px tall, were 69 and off screen). Test `tests/pill-overlap-phone-browser.cjs` (fails on the old CSS, passes now, laptop unchanged); checksum re-recorded for v0.9.152; §11.52 says so. `npm run check`, stub-finger, spirit-drop, pill-adjust, spirit-calendars, phone-layout, pill-place and spirit-sync pass. Screenshots `docs/muse/img/2026-12-18-pill-overlap-*.png`. Nothing for Juste to run; merge #181 when ready.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 3, proactivity and presence): address comments if any; else the lock said on a rule's proposal card (3), or the Activity audit for refusals (3).

## 2026-12-17 — angle 1: interaction economy

**State**: [PR #176](https://github.com/Juste-mehou/Personal-OS/pull/176) merged on 12-14 (accepted, no comments). The routine did not run on 12-14, 12-15 and 12-16 (no PR, no log entry, no branch). Juste's #177–#179 landed (three days side by side, the three-days test on New York time, review by voice on the phone), main is v0.9.150; his #180 (voice prepared two days ahead) is open at v0.9.151 / §11.51, so today is v0.9.152 / §11.52. No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴.

**Findings**
- The Week (Oct 5), summing up the NYT and Wired reviews: Muse "navigated websites like a human with a mouse and cursor" in a "tiny browser window" the owner can watch; it "wouldn't make a purchase without checking with me first". No step counts or timings in any review. https://theweek.com/culture-life/personal-technology/muse-meta-ai-agent-personal-assistant
- AARP (Sept 29): Muse "keeps working even after you close the app, then pipes in when something changes or it needs your approval"; a bank transfer check read "If that was you, nothing to do"; tasks stalled on "prove you're human" checks and on Amazon's block. https://www.aarp.org/personal-technology/tech-guru-meta-muse-ai.html
- SmartScope (Oct 25, checked against Meta help Dec 7; secondary, parts marked uncertain): the controls on a running task are "Open browser", "Take control of the browser" (pauses Muse) and "Stop task"; the activity log opens from the assistant icon; "Actions such as sending an email cannot be undone"; stop controls end the automation, a completed action is not reversed. https://smartscope.blog/en/blog/meta-muse-checking-execution-history-approvals-stopping-unintended-2026/
- Last 7 days: Muse in India on WhatsApp (Dec 15; iOS first, UPI payments, "your own dedicated virtual machine") https://techcrunch.com/2026/12/15/meta-brings-muse-to-india-after-forcing-instinct-off-whatsapp ; Muse on Meta glasses in US beta (Dec 16): a custom wake word, "phone unlock to protect sensitive data" https://www.pymnts.com/news/wearables/2026/meta-begins-rolling-out-personal-ai-agent-muse-on-glasses/

**App walk** (built app, a day of three entries, laptop and phone): the time stub's four buttons on the phone measured by what a press lands on: start 32 by 15, 📌 15 by 15, duration 39 by 17, end 48 by 14, in a 72 px strip with 10 px between lines (the 📌 the smallest control on the day). Laptop unchanged from 12-13.

**Candidates** (category; impact − effort): the time stub's buttons take a finger (2; 4−2=2) → built; the hourglass asks no question (2; 1, needs a bundle intercept, see Q6); grip bar without words (1; 1); one note at the bottom (7; 1). Nothing in category 1 beat a mis-tap on the times every morning.

**Built**: v0.9.152, [PR #181](https://github.com/Juste-mehou/Personal-OS/pull/181), branch `muse/2026-12-17-stub-finger`, §11.52. On a phone's touch screen (`pointer:coarse` and `max-width:600px`) a transparent `::after` over each stub button takes its whole band: the stub's full width (its own overflow clips it), 8 px of each 10 px gap for the start and the end, 2 for the duration, the top band split where the 📌 begins; the seam keeps the stub's outer 6 px. Measured: start 46 by 22 (was 32 by 15), 📌 25 by 22 (was 15 by 15), duration 69 by 20 (was 39 by 17), end 70 by 22 (was 48 by 14); glyphs, stub and row unchanged, bands touch, never overlap, the laptop unchanged. Test `tests/stub-finger-browser.cjs`. Screenshots in `docs/muse/img/2026-12-17-stub-finger-*.png` (the after picture tints the press areas, which are invisible in use). Nothing for Juste to run; both #180 and this PR change `VERSION` and add a §11 section before §12: whichever merges second keeps both numbers (0.9.152 wins the VERSION line).

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 2, approvals and trust): address comments if any; else the "a yes covers one proposal" audit of the pill's card texts (3), or the grip bar without words (1).

## 2026-12-13 — angle 4: criticism and failures

**State**: [PR #172](https://github.com/Juste-mehou/Personal-OS/pull/172) merged (accepted, no comments); Juste's #171, #174 and the repairs #173, #175 landed, main is v0.9.147, so today is v0.9.148 / §11.48. No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴.

**Findings**
- Gizmodo (Oct 12), holiday travel: Muse booked a restaurant well over the stated budget and put it in the calendar; drafted airline refund emails the airlines do not accept; could not get past United's bot block, so the author booked himself. It "prompts the user to take manual control of the browser" at roadblocks and never fixed its own mistakes. https://gizmodo.com/i-asked-muse-to-help-me-book-my-holiday-travel-it-didnt-fly-far-2000823264
- Cybernews (Sept 28–29), the Marketplace case: Muse accepted a low offer the seller never approved, shared his home address and arranged a pickup; he "didn't tell me any of this until after the guy had left"; Meta says Muse "was following direct instructions and correctly asked for permission". The lesson is the gap between the permission a person thinks they gave and what the agent did with it. https://cybernews.com/news/meta-muse-facebook-marketplace/
- Android Authority (Oct 2), why avoid Muse: a persistent cloud VM plus broad account access, hallucinations an approval step cannot catch once sent, multi-step mistakes that "compound", and no liability rules. Nothing about notification overload or UI. https://www.androidauthority.com/meta-muse-why-avoid-3714199/
- Last 7 days: Muse in the UAE and the six Gulf states (Dec 10; approval before emails and purchases, it messages when it needs sign-off) https://gulfnews.com/business/metas-muse-ai-agent-goes-live-in-uae-what-can-it-do-and-how-to-use-it-1.500778541 ; Semafor (Dec 10) on monetising through small businesses (paywalled, not read).

**App walk** (built app, a day of four entries, laptop and phone): the row's seven buttons on the phone, 16–23 by 17–19 px with 8 px gaps in a 184 px band, the ⤢ 20 by 18; the time stub's buttons 15–17 px tall. Laptop unchanged from 12-10.

**Candidates** (category; impact − effort): the row's buttons take a finger (2; 4−2=2) → built; the time stub's buttons take a finger (2; 2, same way, `src/time-stub.css`); what Spirit did while you were away, listed before it is applied (3; from the Marketplace case, audit first); grip bar without words (1; 1). Nothing in category 1 beat a mis-tap every morning.

**Built**: v0.9.148, [PR #176](https://github.com/Juste-mehou/Personal-OS/pull/176), branch `muse/2026-12-13-row-buttons-finger`, §11.48. By touch only (`pointer:coarse`), each of the seven buttons gets 6 px of side padding, a 25 by 19 minimum, and a row logged together loses its 🔗's 36 px indent by touch (CI caught the wrap at 8 px); a transparent `::after` that extends its press 4 px into each gap, 4 up and 13 down (the next seam covers the last 6); the ⤢ 8 up and 4 to each side. Measured: at least 32 by 30 per button (was 16–23 by 17–19), the ⤢ 26 by 26, row height and glyphs unchanged, neighbours touch and never overlap, the laptop unchanged. Test `tests/row-finger-browser.cjs`. Screenshots in `docs/muse/img/2026-12-13-row-finger-*.png`. Nothing for Juste to run; merge when ready, and one thumb on the phone tells.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 5, conversation and voice): address comments if any; else the time stub's buttons take a finger (2), or the grip bar without words (1).

## 2026-12-12 — angle 3: proactivity and presence

**State**: [PR #170](https://github.com/Juste-mehou/Personal-OS/pull/170) merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.144, so today is v0.9.146 / §11.46 (Juste's open #171 holds v0.9.145).

**Findings**
- Meta (Sept): Muse "keeps working after people close the app, and comes back when something changes or when it needs approval"; it "can make suggestions unprompted and act on details that person only mentioned once"; people "can always tell it to 'forget' specific things it's learned". https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/
- Tom's Guide (Oct 7), ten automations: nearly every "proactive" behaviour ran on a schedule the author wrote (a weekday briefing, daily price checks, an hour-before-deadline nudge); the one thing Muse noticed on its own was a bedtime inferred from sleep data, "usually in bed by 10 pm from Sunday to Thursday". https://www.tomsguide.com/ai/i-used-meta-muse-to-automate-10-tasks-from-reminders-to-trip-alerts-and-i-cant-believe-how-well-metas-ai-handled-everything
- Digg thread (Sheel Mohnot, ~late Sept): Muse is "reactive like it is today"; the wanted loop is "AI notices something → suggests an action → you approve"; a reply: another agent "pinged me about my emails way too often so I had to turn it off". https://digg.com/ai/73kkibse
- Last 7 days: unreleased WhatsApp code (Dec 12, leak, unconfirmed by Meta) would let Muse send messages and create polls; whether it would ask first or label them is not shown. https://insideai.news/news/agentic-ai/muse-ai-whatsapp-features/17007/

**App walk** (built app, laptop and phone, Spirit › Settings): yesterday's finding reproduced in a script (2 to-dos and a baseline before Forget, 0 and none after, the synced record emptied).

**Candidates** (category; impact − effort): Forget keeps your to-dos and says exactly what goes (3; 3−1=2) → built, with the counts folded in (the second item, scored 1, cost one paragraph); the row's buttons take a finger on the phone (2; 2); grip bar without words (1; 1). Nothing in categories 1 and 2 beat a trust break that loses the owner's open to-dos.

**Built**: v0.9.146, [PR #172](https://github.com/Juste-mehou/Personal-OS/pull/172), branch `muse/2026-12-12-forget-keeps-todos`, §11.46. `Memory.forget()` keeps rules, to-dos with their bookkeeping and settings (synced and this device's), removes the rest everywhere; the button moves out of Presence into "What Spirit has learned", whose paragraph and question list what goes (with counts) and what stays. Test `tests/forget-keeps-browser.cjs` (laptop and phone). Nothing for Juste to run; merge when ready.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 4, criticism and failures): address comments if any; else the row's buttons take a finger on the phone (2).

## 2026-12-11 — angle 2: approvals, trust and evidence

**State**: [PR #170](https://github.com/Juste-mehou/Personal-OS/pull/170) still open, CI green, mergeable, no review comments, so today polishes it (docs only) rather than opening a second PR (the rule). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.143; #170 stays v0.9.144 / §11.44.

**Findings**
- Meta (Nov 23, updated Dec 7): "Muse keeps a full record of everything it has done and plans to do next"; "You can see and edit what it remembers at any time", forget a topic or person, or reset all data; "Each yes covers only what you approved"; purchases need approval every time. https://about.fb.com/news/2026/11/muse-is-rolling-out-to-more-people-around-the-world-muse-does-the-work-you-stay-in-control/
- Meta help, managing Muse data: memory is an editable `Memory.md` file (Identity › Memory); deleting a message does not erase what was learned from it ("Muse may still remember information it learned from what you deleted"); forgetting a topic is done "to the best of its ability"; Reset Muse "cannot be undone". https://www.meta.com/help/superintelligence/2225571704857152/
- Remio (Oct 1) on the Inc. dispute: users expect "a declined permission to mean no access", to see why a suggestion appeared, and what revoking access does to cached data; no "why am I seeing this" display exists. https://www.remio.ai/post/meta-muse-privacy-dispute-tests-its-permission-promises
- Hugging Face forum (Oct 1): "A log holding only successful executions lies"; "Nothing found means no value, and no value means execution does not proceed". https://discuss.huggingface.co/t/he-asked-the-agent-to-handle-his-listings-it-set-up-a-meeting-what-meta-muse-already-does-and-what-is-still-missing/182566
- Last 7 days: seven more business connectors (22 in all) and professional tiers from $14.99/month, basic access still free (Dec 10) https://frnt.com/story/100295/meta-expands-muse-ai-agent-with-new-business-integrations-and-subscription-tiers ; Muse in Messenger and Facebook (Dec 11) https://theaiinsider.tech/2026/12/11/meta-brings-its-muse-ai-agent-to-messenger/

**App walk** (built app, laptop and phone, Spirit › Settings): "Forget what Spirit has learned" says "Your rules and your OS data are kept", but `Memory.forget()` keeps only `rule:` records: the `todo:` records and `todos-meta` go too, so afterwards every existing `[]` line is re-baselined and the open to-dos vanish from planning (checked: 2 to-dos before, 0 after, the rule kept, on both widths). The button also sits in the Presence card, beside "Put the pill back", and nothing lists what is about to be forgotten.

**Candidates** (category; impact − effort): Forget keeps your to-dos and says exactly what goes (3; 3−1=2) → tomorrow, first thing, once #170 is merged or has comments; what Spirit has learned, listed with counts before the button (3; 1, same card); the row's buttons take a finger on the phone (2; 2); grip bar without words (1; 1).

**Built**: nothing new; #170 unchanged in code (its test passes here again). Nothing for Juste to run; merge #170 when ready, and until the fix lands, leave "Forget what Spirit has learned" alone if you have open to-dos.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 3, proactivity and presence): the Forget fix (3) on a fresh branch if #170 is merged; else address its comments.

## 2026-12-10 — angle 1: interaction economy

**State**: [PR #170](https://github.com/Juste-mehou/Personal-OS/pull/170) still open, CI green, no review comments, so today polishes it rather than opening a second PR (the rule). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.143; #170 stays v0.9.144 / §11.44.

**Findings**
- Muse reached Messenger and Facebook on Dec 9 ("get help without leaving the chat window you already have open"); over 10 million users, shopping about 25% of daily use; "Users must approve sensitive actions such as purchases." https://cryptobriefing.com/meta-muse-ai-agent-messenger-facebook/ ; https://www.digit.in/news/general/meta-brings-new-muse-ai-agent-to-facebook-and-messenger-here-is-what-it-can-do.html
- Korea launch Dec 10: an Ideas tab "suggests tasks to automate", a Goals feature; in the reporter's tests Muse reserved a train but "failed to open the payment page" and the reporter finished in the Korail app; the cart was filled, the payment left to the user. https://www.koreatimes.co.kr/business/tech-science/20261210/metas-muse-enters-korea-as-ai-agent-race-heats-up
- Before a checkout Muse "prompts the user with the exact merchant total, shipping terms, and item details"; "Requires human confirmation before booking, sending, or paying"; "continues executing steps after users exit the application" (Layer3Labs, Sept 22). https://www.layer3labs.io/guides/meta-muse-review
- Sentinel "can approve an action, block it or defer the decision to the user"; the reviewer's measure of friction is "how much real work Muse removes without creating cleanup" (Build Fast with AI, Sept 9). No public source gives tap or message counts per task, response times, or an undo other than asking in chat (eesel, Sept 9 / Nov 24). https://www.buildfastwithai.com/blogs/muse-personal-ai-agent-review ; https://www.eesel.ai/blog/meta-muse-agent-review

**App walk** (built app, a day of four entries, laptop and phone): on the phone each row's seven buttons (⌛, duplicate, split, 📅, $, lock, 🗑) are 17–23 px wide and 17–19 px tall, in a 180 px band; the first entry starts at 52% of the screen (Q3). Also found: the microphone never dimmed on any device, because keeping the cursor in the field cancels the pointer's default, which stops the browser's `:active`; its own press style from v0.9.121 was dead.

**Candidates** (category; impact − effort): one press state, the microphone included (7, folded into #170 today); the row's buttons take a finger on the phone (2; 4−2=2, hit area widened by CSS in `src/` without changing the glyphs or the row's height) → tomorrow if #170 is merged; grip bar without words (1; 1); one note at the bottom (7; 1).

**Built** (polish on #170, commit `afe8140`): `src/dictation.js` marks the held button `data-pressed`, the one press rule treats it as `:active`, `.pos-dict button:active{brightness}` removed; `tests/press-answers-browser.cjs` holds the microphone too; §11.44 says why. `npm run check`, dictation, read-aloud and voice-review tests pass. Nothing for Juste to run; merge #170 when ready.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 2, approvals and trust): address comments on #170 if any; else the row's buttons take a finger on the phone (2).

## 2026-12-09 — angle 0: visual design, motion and first run

**State**: PR #169 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.143, so today is v0.9.144 / §11.44.

**Findings**
- Meta's design team for Muse includes "sound design, interaction, illustration, photography and visual design"; the interface is built around the character ("How could this not just be the interface itself?"); Charm's screen "turns a glowing yellow when in use". https://fastcompany.com/91651799/meta-muse-design-apple-brainstrust
- Muse was built "to feel like messaging, not an AI app", with "a three-layer status display" serving "your mom and an engineer with the same interface" (episode summary only; details uncertain). https://www.lennysnewsletter.com/p/how-meta-designed-muse-an-ai-agent
- Android Authority, one week in: the assistant sends "little emojis in response or to acknowledge messages"; the avatar types at a laptop while it works; "Don't underestimate the importance of aesthetics." https://www.androidauthority.com/meta-muse-one-week-later-hands-on-3718233/
- Last 7 days: Muse in the EU (Dec 7–8) with "local connector partners"; Charm still US only; Apple Watch since Nov 9. https://www.macrumors.com/2026/12/07/meta-muse-ai-agent-ios-app-eu/ ; https://www.pymnts.com/news/artificial-intelligence/2026/meta-launches-muse-and-local-connectors-in-eu/

**App walk** (press-feedback audit): only 2 of the app's controls had a press state (the microphone, the seam). A held button on the laptop looked like a resting one; on a phone the browser drew its own grey (iPhone) or blue (Android) box.

**Candidates** (category; impact − effort): a press answers at once (1; 3−1=2) → built; grip bar without words (1; 1); one note at the bottom (7; 1). Category 1 had a worthwhile unblocked candidate.

**Built**: v0.9.144, [PR #170](https://github.com/Juste-mehou/Personal-OS/pull/170), branch `muse/2026-12-09-press-answers`, §11.44. One weightless CSS rule: a held button, tab, link or summary dims to 0.6 and comes back on release; no movement, no size change; the browser's tap box off; disabled controls and drag handles left out; an empty passive touch listener so an iPhone shows it. Test `tests/press-answers-browser.cjs`. Nothing for Juste to run; worth one tap on the iPhone to feel it.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 1, interaction economy): address comments if any; else the grip bar without words (1) or one note at the bottom (7).

## 2026-12-08 — angle 6: Spaces, mini-apps and devices

**State**: PR #163 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.142 after Juste's #164–#168 (voice prepared while idle, now in the time editor, review by voice without the check, read aloud from the cursor, dragging between entries), so today is v0.9.143 / §11.43.

**Findings**
- Spaces are pages in the sidebar or the main tabs, and the ones you don't need can be hidden; a space can be scheduled to appear (a weekly planner on workdays, weekend plans on Saturday); direct edits (tick, notes) persist; "for now, every space is personal". https://www.digitalcitizen.life/meta-muse-spaces-custom-apps/
- "Describe an idea in chat, and Muse builds a space"; spaces "keep themselves up to date in the background" from connected apps. https://techcrunch.com/2026/11/06/meta-introduces-spaces-a-new-way-to-collaborate-with-your-muse-agent/
- Muse Charm: the 2-inch screen is given entirely to the avatar; press the fingerprint button to speak; cameras "only capture an image when you ask"; no alerts described. https://about.fb.com/news/2026/12/meet-muse-charm-the-on-the-go-device-made-just-for-your-muse/amp/
- Last 7 days: Muse on CarPlay (Dec 7), voice only, no wake word, conversations continue from the phone; it "cannot control vehicle or iPhone functions". https://www.macrumors.com/2026/12/07/meta-muse-carplay/ ; Muse in the EU (Dec 7), memory "carries across" the app and WhatsApp. https://9to5mac.com/2026/12/07/metas-muse-ai-agent-expands-to-the-eu-following-us-charm-hardware-release/

**App walk** (built app, a day of four entries, laptop and phone at CPU 4×, layout shifts recorded): the pill and the header now stay still, but on the laptop the launcher row slid 160 px left at 0.63 s (layout shift 0.002), when Spirit and Anki added their launchers. On the phone they arrive off screen (the row scrolls), and Spirit's launcher and the Metrics tab are cut at 390 px (the phone-header candidate, waits for Q3).

**Candidates** (category; impact − effort): the launchers' places held (1; 2−1=1, re-scored from 0: every laptop morning, the whole row moves) → built; the pill's grip bar without words (1; 1); hide the launchers you don't use, like Spaces (7/2; waits for Q3); Spaces scheduled to appear (4; already in the backlog). Category 1 had a worthwhile unblocked candidate.

**Built**: v0.9.143, [PR #169](https://github.com/Juste-mehou/Personal-OS/pull/169), branch `muse/2026-12-08-launchers-held`, §11.43. The header draws Spirit's and Anki's launchers' places from the first frame (not shown, `aria-hidden`, never focused); the modules `claim` them when they start, or `release` them if they never do. Nothing in the header or the day moves at open now, laptop and phone; the launchers' order is fixed (Review, Companions, Goals & reflections, Spirit, Anki). Test `tests/launchers-hold-browser.cjs`. Nothing for Juste to run.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 0, visual design and first run): address comments if any; else the pill's grip bar without words (1), or the press-feedback audit (1).

## 2026-12-07 — angle 5: conversation and voice

**State**: PR #154 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q9 and P1 still open, none 🔴. Main is v0.9.136 after Juste's #155–#162 (relationship notes in the editor, voice on the iPhone, kept speech, the seam drag), so today is v0.9.137 / §11.37.

**Findings**
- Meta (Nov 5): Muse Voice starts from a phone icon at the top right; "you can even interrupt"; voice only, the avatar beside the conversation, or full screen; "hundreds of voices"; tasks handled "in the background as you talk". The post says nothing about a transcript. https://about.fb.com/news/2026/11/introducing-muse-ai-voice-expressive-avatars/amp/ ; https://www.androidauthority.com/meta-muse-real-time-voice-chat-mode-3732321/
- MindStudio (walkthrough): calling is "a new input and output layer, not a new set of abilities"; spoken answers leave "no visual record to scan quickly"; voice "less useful as a primary way to handle detailed or sensitive tasks". https://www.mindstudio.ai/blog/meta-muse-voice-video-calls
- An independent guide (not Meta's): no wake word and no hold-to-talk; voice transcripts, "where they exist, are searchable but often long and messy" (uncertain). https://www.museaicodes.com/guides/muse-ai-voice-mode
- Crescitaly checklist (Nov 6): check transcript fidelity on names and dates; "a correction updates the visible plan immediately"; "the destination service confirms the final state, not the spoken reply". https://blog.crescitaly.com/meta-muse-voice-ai-avatar-call-checklist-2026/
- Last 7 days: Muse Charm in retail stores (press the fingerprint button, speak; replies by speaker; no apps; Meta Dec 3, PPC Land Dec 5) https://ppc.land/meta-puts-its-muse-agent-in-a-299-pocket-device-with-no-apps/ ; Muse appearing in the EU through app stores, countries unconfirmed (TestingCatalog, Dec 7) https://www.testingcatalog.com/muse-ai-agent-from-meta-is-now-available-in-the-eu/ ; Bloomberg (Dec 3) on a phone-like Muse device.

**App walk** (built app, a day of four entries, laptop and phone at CPU 4×, layout shifts recorded): 0.6 s (laptop) and 0.8 s (phone) after opening, the Spirit pill arrives and pushes every entry down 39 px (layout shift 0.018 laptop, 0.022 phone; larger than the 0.007 noted on 12-02, since the rows grew). Also a 0.002 shift in the header's launchers on the laptop (left). Chat: Spirit's answers have no 🔊; voice in the OS stays in editors and the Anki tab.

**Candidates** (category; impact − effort): the pill's place held (1; 3−1=2) → built; Spirit's chat answers read aloud (5; capability, backlog); what review by voice heard shown as text (3; audit first); one note at the bottom (7; 1). Category 1 had a worthwhile unblocked candidate, so category 1 today.

**Built**: v0.9.137, [PR #163](https://github.com/Juste-mehou/Personal-OS/pull/163), branch `muse/2026-12-07-pill-place-held`, §11.37. Until Spirit starts, `Stage2SpiritDay` draws an empty pill of the same size (not shown, `aria-hidden`, no buttons), skipped when the pill was dragged elsewhere; the pill then takes the place with a 0.15 s fade (none with reduced motion). Nothing in the day moves at open now, laptop and phone. Test `tests/pill-hold-browser.cjs`. Nothing for Juste to run.

**Answers integrated**: none. **Questions**: none new.

**Tomorrow** (angle 6, Spaces, mini-apps and devices): address comments if any; else the hourglass's confirm → undo note (2) if Q6 is answered, or the review-by-voice transcript audit (3).

## 2026-12-06 — angle 4: criticism and failures

**State**: PR #146 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q8 and P1 still open, none 🔴. Main is v0.9.129 after Juste's #147–#153 (everything on the row, the editor retired), so today is v0.9.130 / §11.30.

**Findings**
- Fast Company (Sept 29): with "allow always" set, Muse accepted a lowball Marketplace offer, gave the owner's address to a buyer who then came to the door, and kept giving it to five more people after being told to stop; Muse itself later wrote "I should probably stop the auto-replies from claiming you're home when I can't verify that." The owner's ask: "clearer signals when an AI is talking on someone's behalf". https://www.fastcompany.com/91614998/metas-new-ai-agent-gave-a-stranger-a-users-home-address-then-he-showed-up
- Gizmodo (Oct 12): travel booking stalled at Expedia and United's bot wall; Muse "buried the note that the airlines don't accept refund requests by email" under good drafts, and each failure ended with the author finishing by hand. https://gizmodo.com/i-asked-muse-to-help-me-book-my-holiday-travel-it-didnt-fly-far-2000823264
- tech-insider round-up (Nov): a patched Mac local-privilege bug (Sept 21), Messages synced after access was declined (Meta disputes), shared-conversation links found in public DNS (feature paused Oct 20), training on by default with the opt-out under Settings › Data controls, 31 of 35 data types collected (Surfshark). https://tech-insider.org/4-reasons-avoid-meta-muse-ai-2026/
- TechCrunch (Sept 27): the trust wall is the business model; the one unprompted suggestion noted (scan for unclaimed funds) was acted on only because Muse raised it. https://techcrunch.com/2026/09/27/can-muse-overcome-metas-trust-issues/
- Last 7 days: Muse took 52% of agent orders on Forter's network over Black Friday week while agent orders stayed under 1% of all; Amazon, eBay and Home Depot still block it, Walmart lets it in through an Agent Gateway "under conditions the user set" (Nov 24). https://cryptobriefing.com/meta-muse-ai-shopping-agent-black-friday/ ; Muse Charm $299 (CNBC, Dec 1) https://www.cnbc.com/2026/12/01/meta-muse-charm-ai-agent-hardware.html

**App walk** (built app, laptop and phone, a day with a "Did it happen?" card and a notice): ✕ No on the card removed the planned entry with nothing said and no way back on the device except Spirit › Activity; ✓ Yes and "Save, it happened" were silent too, though every other direct edit on the day now leaves the one note with Undo (🗑, lock, price, logged together). The card's lines were 11.5 px (floor 12/13). A type audit of the whole morning screen found the legacy day's tabs, status line and budget period at 10–11 px and the stub's AM/PM at 8–9 px (Q9).

**Candidates** (category; impact − effort): the pill's answers say what they did, with Undo (2; 3−1=2) → built, with the card's lines raised to the floor; the hourglass confirm → undo note (2; 1, bundle `confirm`, scope rule); Spirit's answers labelled as Spirit's everywhere it speaks for the owner (3; audit: companions' drafted answers already say so, principle 15); the legacy day's type to the floor (1; 3−3=0, changes the schedule's density: Q9). Category 1's unblocked candidates were below a day's worth or need Juste's say on density, so category 2 today.

**Built**: v0.9.130, [PR #154](https://github.com/Juste-mehou/Personal-OS/pull/154), branch `muse/2026-12-06-pill-answers-undo`, §11.30. `said()` in the day strip: ✓ Yes, ✕ No and "Save, it happened" leave the one bottom note ("Removed Deep work, 9 AM – 10 AM: it did not happen.", "Exercise, 11 AM – 11:45 AM: happened.", "Deep work saved as 7:30 AM – 8:45 AM: happened.") whose Undo is the batch's own `undoBatch`, the same the Activity tab offers; a second Undo says "This was already undone." `.sp-day-item small` 12 px, 13 on a phone. Test `tests/pill-answers-undo-browser.cjs` (laptop and phone). Nothing for Juste to run.

**Answers integrated**: none. **Questions**: 1 new (Q9: the legacy day screen's type under the floor).

**Tomorrow** (angle 5, conversation and voice): address comments if any; else the hourglass's confirm → undo note if Q6 is answered, or the pill's place held (1).

## 2026-12-05 — angle 3: proactivity and presence

**State**: PR #140 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q7 and P1 still open, none 🔴. Main is v0.9.122 after Juste's #142–#144 (dictation, microphone headers, read aloud), so today is v0.9.123 / §11.24.

**Findings**
- TechRadar (Sept 28): Muse's "defining feature" is proactivity; it "is always running and constantly looking for ways to help", flagged three emails "worth a glance", reminded the author to file a story before a trip, and noticed an inbox said Italy where another assistant's record said Portugal. The author turned notifications on for it. https://www.techradar.com/ai-platforms-assistants/i-gave-muse-access-to-my-personal-data-and-now-i-know-why-personal-agents-are-probably-going-to-change-the-world
- TestingCatalog (Sept 9): Muse "can keep working while its app is closed", can start conversations itself, and decides for itself "whether new results warrant a notification"; the owner can "reduce, increase or disable that behavior". https://www.testingcatalog.com/meta-introduces-muse-as-a-proactive-personal-agent
- A widely shared X post (via Digg, ~Sept): the expected shift is "AI notices something → suggests an action → you approve", as yes/no offers tied to a deadline, the moment or a place; the caution is over-notifying (a user switched a rival's alerts off). https://digg.com/ai/73kkibse
- Last 7 days: UK launch with Marks & Spencer and ASOS (Dec 3; the CMA says consumer law applies to agents); Muse Charm on sale in the US at $299 (Dec 2). https://aiagentsdirectory.com/news/ai-agents-news-brief-december-3-2026 ; https://the-decoder.com/meta-puts-its-muse-ai-agent-into-a-299-pocket-gadget-for-us-buyers-as-eu-users-wait-beyond-the-uk-rollout/

**App walk** (built app, laptop and phone, a day with one entry from each of Spirit's sources): every row Spirit placed said only "✦ added by Spirit", at 9.5 px (the type scale's floor is 12 px, 13 on a phone); on the phone the mark sat over the 🗑 and 📝 buttons of a calendar entry. The Q7 audit, then: the row does not say where the entry came from.

**Candidates** (category; impact − effort): an entry Spirit placed names its source on its row (3; 3−1=2; also the 9.5 px mark and the phone overlap, both category 1) → built; the pill's place held (1; 1); the hourglass confirm → undo note (2; 1, needs a hack against the bundle's dialog); morning sum-up on day change (4; 3, waits for Q2); end-of-day card (4; 0). Category 1's unblocked candidates were below a day's worth and category 2's needs a bundle hack, so category 3 today.

**Built**: v0.9.123, [PR #146](https://github.com/Juste-mehou/Personal-OS/pull/146), branch `muse/2026-12-05-placed-from`. `PersonalOSSpirit.placedFrom(entry, date)` reads the phrase from the entry's record (rule text, calendar name, the to-do's note, the note it continues, the habit's count from the ledger, Chat, a keep-in-mind note); `src/spirit-from.js` sets `data-spirit-from` on marked rows from outside the bundle; `src/spirit.css` shows it at 12/13 px on its own line under the content. Nothing recorded → "added by Spirit" unchanged. Test `tests/spirit-from-browser.cjs` (laptop and phone). Phone timings unchanged (`sync-latency`, CPU=4: Update entry handler 106 ms / paint 184 ms against 129–138 / 240 ms for main on the same sandbox). Nothing for Juste to run.

**Answers integrated**: none (Q7 built on its own recommendation: audit first, then what was missing). **Questions**: 1 new (Q8: whether Spirit's reasons in the pill's own cards should name their source the same way).

**Tomorrow** (angle 4, criticism and failures): address comments if any; else the pill's place held (1) or, if Q2 is answered, the morning sum-up on day change (4).

## 2026-12-04 — angle 2: approvals, trust and evidence

**State**: PR #132 merged (accepted, no comments). No answers anywhere (PR comments, the questions doc, `docs/muse/answers.md`); Q1–Q6 and P1 still open. Main is v0.9.118; Juste's open #139 takes v0.9.119, so today is v0.9.120 / §11.21. The questions doc now lives with the log in one Claude Doc (moved 2026-12-03).

**Findings**
- Meta's own security write-up (via DeepLearning.AI, Sept 18): Sentinel checks every outbound request against the permissions set, and when it needs a decision the request "appears as a system dialog rather than as a message in the conversation", so injected text cannot manufacture approval; an approval is tied to one connector and one purpose, limited to a single action, session, task or time span. https://www.deeplearning.ai/the-batch/how-to-secure-agents-for-the-masses
- Users choose per service what Muse may do (read email without sending); Muse keeps an activity history the owner can review; memory can be asked to "forget"; no source describes how it shows evidence or marks an inference (uncertain). https://www.fullstack.com/blog/inside-metas-muse-permissions-tools-and-personal-ai
- Inc. (Sept 23): Muse sent notifications about Messages the author had declined access to, then "gave an explanation he calls made up"; Meta's answer was a technical explanation and "That's on us". The author's point: "a permission dialog isn't the same as user expectations", and explaining after the fact does not answer whether the user expected it. https://inc.com/jason-aten/meta-keeps-apologizing-for-muse-its-explanations-miss-the-point-entirely/91409363
- Meta's safety post is at muse.ai/blog (redirect from research.meta.ai); not fetched this run.
- Last 7 days: Muse Charm on sale at $299 (Dec 2); Bloomberg (Dec 3) reports Meta weighing a phone-like device built around Muse; a South Korea launch this month. https://qz.com/meta-muse-charm-ai-pendant-299-sale-120226 ; https://www.bloomberg.com/news/articles/2026-12-03/meta-considers-phone-like-device-in-hardware-constellation-built-around-muse ; https://borecraft.com/2026/12/03/metas-muse-to-launch-in-south-korea-this-month-shaking-up-ai-agent-market/

**App walk** (built app, laptop and phone with the CPU 4× slower, status changes recorded): at open the status line went saved → pending (17 ms laptop, 51 ms phone) → saved, then "Saving drafts on this device…" for 45–77 ms, twice; every routine save flashed yellow for 6–14 ms and the Daily schedule tab's badge said "Saving…" for as long.

**Candidates** (category; impact − effort): the status line settles once (1; 3−1=2) → built, Q5's date reached; pill's place held (1; 1); hourglass confirm → undo note (2; 1, Q6 open, not blocking); a Spirit inference that names its source in Activity (3; audit first). Category 1 had an unblocked candidate, so category 1 today.

**Built**: v0.9.120, PR #140, branch `muse/2026-12-04-status-line-calm`. One rule for the three places that show a save under way (status line, drafts' words, a tab's "Saving…" badge): a pending state shows only once it has lasted half a second; saved and errors at once; what is shown stays true. `src/integration.js`, `src/session.js`, `src/workspaces.js`; test `tests/status-calm-browser.cjs`. Nothing for Juste to run.

**Answers integrated**: none (Q5 built on its recommendation after its date). **Questions**: 1 new (Q7, lesson from the Inc. piece: what the app should say when Spirit cannot explain a change).

**Tomorrow** (angle 3, proactivity and presence): address comments if any; else the pill's place held (1) or the hourglass's confirm → undo note (2) if Q6 is answered.

## 2026-12-03 — angle 1: interaction economy

**State**: PR #128 merged (accepted, no comments); Q1–Q5 and P1 still unanswered. Main is v0.9.112 after Juste's #131 (time stub, §11.17), so today's work is v0.9.113 / §11.18.

**Findings**
- Muse's approval cards offer "Allow once", "Allow for this task", "Allow for this site", "Always allow" and "Deny", with "See task details" before deciding; you "can ask Muse in chat to undo or stop some actions", while sending an email "can't be reversed"; "Correct any mistakes promptly". https://www.meta.com/help/superintelligence/1385290430137537/
- A two-week review: 44 of 47 tasks "completed cleanly or completed after one clarifying follow-up question"; "if the agent has to ask me twice, the overhead breaks the deal"; a portal failure was "caught on the approval screen", and "the agent's audit log clearly showed what had failed". https://www.aimarketingfocus.com/posts/meta-muse-agent-2-weeks-in/
- Edits go in the same thread and Muse will "apply the edits and confirm what changed"; a new request means a fresh run, so revise rather than restart (DataCamp). https://www.datacamp.com/tutorial/meta-muse-tutorial
- Speed is the most consistently praised trait ("very fast at 200+ tok/s"); the friction is at log-in walls (saner.ai round-up). https://blog.saner.ai/honest-muse-ai-reviews/
- Last 7 days: Muse Charm on sale in the US since Dec 1 at $299 (MacRumors, Bloomberg review Dec 1). https://www.macrumors.com/2026/12/01/meta-launches-muse-charm/

**App walk** (built app, laptop and phone): the 🗑 and 📅 on a day row act at once (good) but say nothing after, and the only way back is Ctrl+Z: none on the phone (recorded since v0.9.28). The pin and split notes with Undo wrapped at half the phone's width and sat under the Timer bar.

**Candidates** (category; impact − effort): removing an entry can be undone from a note (2; 4−2=2) → built; "Sure? Mark this as done" confirm on the hourglass → undo note instead (2; 2−1=1); the day-row editor's Update entry when nothing changed (2; audit); status-line flicker (1; waits for Q5 until Dec 4); pill's place held (1; 1). Category 1's open candidates were blocked or below a day's worth, so category 2 today.

**Built**: v0.9.113, PR #132, branch `muse/2026-12-03-undo-remove-move`. `src/day-undo.js` watches the owner's press on 🗑 and the store's change, then shows "Removed Gym, 7 AM – 8 AM." with Undo, which puts the day back exactly while unchanged since; Spirit's removals and sync applies show nothing; the bundle untouched. Note CSS fixed for phones. Test `tests/day-undo-browser.cjs`. Nothing for Juste to run. Trimmed on review to 🗑 only: a move is two deliberate steps, already says where it went, and can be moved back by hand, so its undo (and hiding the bundle's toast) was more than needed.

**Answers integrated**: none. **Questions**: 1 new (Q6).

**Tomorrow** (angle 2, trust and evidence): address comments if any; else the status-line flicker (Q5's Dec 4 date) or the hourglass confirm → undo note.

## 2026-12-02 — angle 0: visual design, motion and first-run

**State**: PR #123 merged (accepted), no comments on #119 or #123; Q1–Q4 and P1 still unanswered. Main is v0.9.108 (Juste's Calendar tab work, #124 and #125).

**Findings**
- Muse's design director: the app should "feel like messaging, not an AI app"; a conversation surface "that resembles WhatsApp more than a command console", a three-layer status display (essentials / process under way / model detail). https://www.lennysnewsletter.com/p/how-meta-designed-muse-an-ai-agent
- Tokens read from the shipped CSS by a third party (uncertain, one source): one blue accent, 400–600 weights only, enter/exit motion pairs of 200/150 to 500/350 ms, press = brightness, never scale; a density setting. https://github.com/smiler488/muse-design-skill/pull/2
- The app opens on Chat with the avatar at once; while working the avatar "shifts from a portrait into a scene of the agent typing at a desk". No source documents sounds, haptics or what paints first. https://www.androidauthority.com/meta-muse-one-week-later-hands-on-3718233/ ; https://www.clearmud.ai/blog/my-first-impressions-on-muse-ai-by-meta-does-it-earn-a-spot
- First run: sign in, name the agent, chat; "no intimidating blank page"; settings edits draft a chat message rather than opening a form (clearmud, above).
- Last 7 days: Muse Charm orders opened Dec 1 ($299, Dec 3, US only) https://www.macrumors.com/2026/12/01/meta-launches-muse-charm/ ; UK launch with CMA-negotiated terms and no bank access https://www.thekeyword.co/news/meta-muse-uk-cma-terms ; Meta declined the FCA sandbox https://www.shopifreaks.com/meta-launches-muse-in-the-uk-after-turning-down-the-fcas-offer-to-test-it-first/

**App walk** (built app, laptop and phone, CPU 4× for the phone): the schedule painted first and dropped ~130 px when the header arrived (layout shift 0.147 on the phone); the status line changed four times in the first second, twice to a yellow warning lasting 70–110 ms; the Spirit pill arrives ~1 s later and moves the empty state one line (0.007).

**Candidates** (category; impact − effort): the app opens without a jump (1; 4−2=2) → built; the status line does not flicker through states under a moment (1; 3−1=2, tomorrow); hold the pill's place too (1; 1); phone header in the first fifth (1; waits for Q3); grip bar without words (1/7; 1).

**Built**: v0.9.111 (first numbered 0.9.109; renumbered twice, after main took 0.9.109 with #126 and 0.9.110 with #127), [PR #128](https://github.com/Juste-mehou/Personal-OS/pull/128), branch `muse/2026-12-02-opens-without-a-jump`. The header takes its place from its first build (name at once; buttons keep their space and show once they work); while the shell's header is still empty, CSS holds the built header's and the fold toggle's exact place at each width; a folded header is folded from the first paint via the session's device mirror. CLS at open 0.147 → 0.007 (phone), no edit to `legacy/`. Test `tests/first-paint-browser.cjs` (laptop, tablet, phone, folded). Nothing for Juste to run.

**Answers integrated**: none. **Questions**: 1 new (Q5, see the project doc).

**Tomorrow** (angle 1, interaction economy): if this PR has comments, address them; else the status-line flicker (category 1) or the first category-2 candidate from the app walk.

## 2026-12-01 — angle 6: Spaces, devices and everyday jobs

**State**: PR #119 merged this morning (accepted). Main's v0.9.104 checksum fixture is wrong (Juste's PR #121 fixes it); this branch is v0.9.105 with its own fixture, so `npm run check` passes here.

**Findings**
- Muse Charm (Sept 24-25): "personifies the chatbot on the screen as a fuzzy, rotund beige mascot"; a 2-inch OLED with the avatar, "always available to talk to". No public source describes how the avatar shows working, listening or idle states (uncertain). https://www.fastcompany.com/91612532/with-metas-muse-charm-ai-enters-its-kawaii-era ; https://www.androidcentral.com/apps-software/meta/muse-charm-is-the-ai-tamagotchi-everyone-seems-to-be-in-love-with
- Everyday jobs (Tom's Guide, Oct 7, 10 tasks): morning briefing, end-of-day check-in with top 3 priorities, reminder follow-through ("checked in 30 minutes before to let me know it was time to wrap up"), habit streaks, leave-time alerts. Progress on a job is reported only as messages; no working indicator described. https://www.tomsguide.com/ai/i-used-meta-muse-to-automate-10-tasks-from-reminders-to-trip-alerts-and-i-cant-believe-how-well-metas-ai-handled-everything
- Last 7 days: Reuters' $200 holiday test (Nov 9-20, published Nov 30): 11 checkout dead ends, 2 of 5 gifts on time; Ulta failed three times and Muse bought from Sephora instead, with no record of that switch being disclosed; it "asked for approval before completing purchases". https://finance.yahoo.com/technology/ai/articles/metas-ai-agent-muse-hit-194500856.html . Muse placed 53% of agent orders in the week to Nov 28 (Forter); UK launch Nov 28. https://aiagentsdirectory.com/news/ai-agents-news-brief-november-29-2026

**Candidates** (category; impact − effort): the pill shows when Spirit is working (1; 4−1=3) → built; phone header in the first fifth (1; 2, waits for Q3); grip bar without words (1/7; 1); a substitution is a proposal, never silent (3; from the Ulta→Sephora lesson: already the OS's rule, principle 11; nothing to build); end-of-day card with tomorrow's three (4; 3−3=0, backlog).

**Built**: v0.9.106 (first v0.9.105; renumbered when main took v0.9.105 with PR #122 and this branch was brought up to date with main), branch `muse/2026-12-01-spirit-working-glyph`. The ✦ on the pill wears a soft swelling halo while Spirit's model is on a job or a calendar is being read; tooltip and screen-reader line name the job; still halo under reduced motion; unused orb keyframe removed. Test `tests/spirit-working-glyph-browser.cjs` (both motion modes). Nothing for Juste to run.

**Answers integrated**: none (Q1, Q2, Q3, P1 still open). **Questions**: 1 new (Q4, see the project doc).

**Tomorrow** (angle 0, visual design and first-run): if this PR has comments, address them; else the next category-1 candidate (grip bar without words, or the phone header if Q3 is answered).

## 2026-11-30 — angle 5: conversation and voice

**PR #119 still open, no review**: no second PR today. Merged `main` (v0.9.102) into the branch, re-recorded the v0.9.103 checksum, checked the card at laptop and phone widths (screenshots on the PR), and raised the journal lines to 13 px on the phone (the design-token minimum, §12.1).

**Findings**
- Voice calls with an expressive avatar (US, Nov 5): "You can even interrupt if you need to"; the avatar "reacts while you talk, so you can tell it's following along". https://about.fb.com/news/2026/11/introducing-muse-ai-voice-expressive-avatars
- Before sensitive actions Muse asks for explicit permission ("Muse Waiting for permission", Allow / Deny); long tasks "come back when something changes or when it needs approval". https://the-decoder.com/muse-can-shop-write-emails-and-negotiate-prices-for-users-all-through-whatsapp/ ; https://www.chatprd.ai/how-i-ai/meta-muse-review-personal-ai-agent
- The working indicator is the avatar itself (emoji acknowledgements, "typing away at his laptop"); a separate Activity Feed gives "a transparent, step-by-step lineage of every task, including tool calls". https://www.androidauthority.com/meta-muse-one-week-later-hands-on-3718233/ ; https://spyglass.org/metas-amusing-muse/
- Corrections happen by sending another message; no documented edit of a misunderstood request (uncertain). Muse "remembers what matters" and will "forget" on request. https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/
- Last 7 days: Fortune/Reuters (Nov 23) on the proactive messages that unsettled Meta's own staff, blamed on re-engagement prompts that "bias towards the most uncomfortable topics"; an AutoZone order placed by Muse was cancelled after 17 hours (briefs.co, Nov 27). https://fortune.com/2026/11/23/meta-muse-ai-agent-unsettled-meta-own-employees/

**Candidates** (category; impact − effort): phone header so content starts in the first fifth (1; 5−3=2); Spirit's state glyph on the pill (1; 3); "What Spirit has learned", listable and forgettable (3; 4−3=1); Activity lines open what they changed (3; 1); fold the no-clock question into the away card when both show (7; 1); dictation into Chat (5; backlog only).

**Tomorrow** (angle 6, Spaces and devices): if #119 is merged, build the first category-1 candidate; if it has comments, address them.

## 2026-11-29 — angle 4: Spaces and devices

**Findings**
- Spaces (launched 2026-11-06): "a custom experience you create inside Muse by describing your idea"; connected apps keep a space "up to date in the background, so new concert dates, price changes, or savings progress show up without you having to ask"; you can "check things off, add notes, and make edits right in your space, and everything will be there when you return"; spaces live in the sidebar or main tabs, can be hidden, and you can "schedule when they appear" (weekly planner on workdays, weekend plans on Saturday). Sharing is only "exploring". Source: https://about.fb.com/news/2026/11/introducing-spaces-customize-muse-app/ ; also https://www.digitaltrends.com/phones/metas-now-lets-you-build-custom-mini-app-experiences-in-the-muse-app/
- No source describes how a space tells you what changed: no badges or alerts, only "there when you return". Uncertain whether a space can act on its own; Meta's safeguards mention a second agent ("Sentinel") that must approve anything sent to the internet (reported by https://www.digitalcitizen.life/meta-muse-spaces-custom-apps/).
- Muse Charm: a palm-sized keychain device with a ~2-inch screen showing the Muse avatar ("quasi-Tamagotchi feel"); tap the fingerprint sensor and talk without unlocking a phone; "classic v0" per Meta's CTO; December, no price. Sources: https://techcrunch.com/2026/09/23/meta-made-a-tamagotchi-like-wearable-for-its-muse-ai-agent/ , https://www.techrepublic.com/article/news-meta-muse-charm-pocket-ai-device/
- Last 7 days: Meta employees testing Muse got "unprompted notifications that tapped into private information" (a Signal reminder, bank balances mid-chat); a team member said built-in prompts meant to engage users between sessions made the agent hallucinate and "bias towards the most uncomfortable topics". Source: https://fortune.com/2026/11/21/meta-employees-muse-ai-agent-extreme-privacy-violation-encrypted-signal-messages/ . Amazon still blocks Muse checkout; talks under way over search presentation and ads: https://techcrunch.com/2026/11/25/amazon-and-meta-reportedly-in-talks-to-lift-blockade-on-ai-agent-muse/

**Candidates (fun / interactive / alive / useful − effort)**
1. "Since you last looked" card in the pill: what Spirit's journal recorded while you were away — 3/4/5/5 − 2 = **15** → built.
2. Spirit's face on the pill (Charm): a small state glyph, working / waiting on you / resting — 5/2/5/2 − 2 = 12.
3. A tracker from a sentence (Spaces): "track my runs" in Chat proposes a metric or activity — 4/4/3/4 − 3 = 12.
4. Goal hubs: one screen per goal gathering its entries, `#goal` to-dos, notes and companion work — 3/4/3/5 − 4 = 11.
5. "Schedule when they appear": pill cards and Coming up jobs limited to chosen weekdays — 3/3/3/3 − 2 = 10.
Lesson in the other direction (Fortune): the card shows only what the journal recorded, never model text or anything inferred (principle 6).

**Built**: v0.9.103, branch `muse/2026-11-29-since-you-last-looked`. After 4 hours without touching the app (Settings › Since you last looked; 0 turns it off), the first card in today's pill lists the newest four journal lines from every device and a count of the rest, with Open Activity and Got it. Test `tests/spirit-away-browser.cjs`; `tests/spirit-agenda-browser.cjs` updated for the new Coming up job. Nothing for Juste to run: no migration, no redeploy. Version 0.9.103 because the owner's open PR #118 takes 0.9.102.

**Answers integrated**: none yet (first run).

**Questions**: see `docs/muse/questions.md` in the project (3 new, none blocking).

**Tomorrow** (angle 5, everyday jobs and progress reporting): if this PR has comments, address them first; otherwise polish it (phone layout check) and study how Muse reports progress on a job, against Spirit's live view and companions' Now / Next / Done.
