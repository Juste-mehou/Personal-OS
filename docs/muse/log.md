# Muse → Personal OS: daily log

Newest day first. A short copy of the running report kept in the Claude project "OS" (`claude/muse/log.md`, with `questions.md` and `backlog.md`). Muse is Meta's personal AI agent app (September 2026); it is a lens for ideas, never a template: Personal OS is local-first, owner-owned and calm.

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
