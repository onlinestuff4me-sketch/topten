# What Top Ten is

An app for creating, sharing, and remixing ranked Top 10 lists of anything —
starting with movies and TV. The job it does is identity, not utility: *define
yourself through your favorites, and be seen doing it.* You build a **Ten**
(exactly ten items, ranked), the app's on-device LLM notices patterns in your
picks and suggests ever-more-specific **Topics** to rabbit-hole into, and
what finishing gives you is the list itself. **Everything is readable by
everybody**; the engine that turns browsing into creating is the remix — you
read somebody's Top 10 Westerns and make yours.

**Amended 2026-11-18 (Mischa), superseding the badge-per-list and the reveal
gate.** This used to read: *"finishing a Ten reveals a generated Badge — a
crafted emblem with an inside-joke inscription drawn from your own list.
Other people's badges stay hidden until you make your own take on their
topic, which is the engine that turns browsing into creating."* Both halves
are gone.

Mischa: *"The badge system seems complicated and confusing… Badges is a new
system, like achievements, just one set of achievements you unlock for taking
actions in the app."* And: *"You can read and share anyone's list, and you can
form your own version of someone's list."*

- **No badge per list.** A reward you get every single time is a receipt. The
  composer is retired: `docs/badge-mechanics-audit.md` measured it over 103
  real topics and found it varied two dimensions derived from a hash, put a
  compass on Drama, and wrote one of two hard-coded lines on 35% of lists.
- **Badges are now achievements** — one fixed, hand-drawn set of ten, about
  what you have done across the app rather than about any one list, and the
  locked ones are visible with their conditions stated. See `specs/badges.md`.
- **No reveal gate.** Nothing is withheld from a reader. The pull to create is
  the remix offer sitting on every list you read.

Top Ten is a sibling project to **Stack** (the TV/movie tracker at
`github.com/onlinestuff4me-sketch/stack`). It inherits Stack's process
discipline and its hard-won platform lessons, but it is a different product:
Stack is exhaustive, private-by-default tracking; Top Ten is scarce, expressive
curation. Do not import tracker mechanics (statuses, episodes, watch progress)
here.

# The overarching goal

**Win an Apple Design Award.** This is the stated bar for every design and
engineering decision. It is why the app is native SwiftUI on iOS 26 with Liquid
Glass and on-device Foundation Models, and why "good enough" is not the
standard for motion, haptics, typography, or accessibility. When two options
tie on function, pick the one an ADA jury would respect.

# Locked decisions (2026-08-14, Mischa — via clarifying questions, do not re-litigate silently)

- **Platform:** Native SwiftUI iOS app (iOS 26 minimum) + lightweight public
  web pages for shared lists. No Android. No react-native. The web surface
  exists for virality (a shared Ten must be beautiful in a browser for people
  without the app), not for feature parity.
- **List size:** Ten, always. Every list is exactly 10 ranked items. No
  5-item mode, no partial publishing. An unfinished Ten is a draft.
- **Name:** **Top Ten** (working name; repo `topten`).

  **Amended 2026-08-15 (Mischa).** The user-facing voice is **"Top 10"**, in
  digits, everywhere a person reads it: the splash headline is *"What's your
  Top 10?"*, lists are named *"Top 10 Crime Movies of the 90s"*, and the
  discovery screen is *"Other Top 10 Lists"*. The earlier example, *"What's
  your Ten?"*, is superseded — it had the app calling the same object two
  different things on two adjacent screens, and the criteria-naming rule (PRD
  Req 12) had already made "Top 10" the first two words of every list name.

  **Amended 2026-11-22 (Mischa) — two nouns.** *"Everything should be either
  a list (crime dramas) or a top ten (your top ten crime dramas)."* A **list**
  is the subject, in plain words: *Crime Movies of the 90s*. A **Top 10** is
  one person's ten for a list: *your Top 10 Crime Movies of the 90s*. So list
  names no longer begin "Top 10" (that made the subject, your ten and
  somebody else's ten one name on one screen), and the discovery screen is
  **Browse**, like its tab. "Topic" is gone from copy. Full rule and reasoning
  in `specs/design.md`, *One word per thing*.

  **"Ten" survives in our own writing** — this file, the specs, type names
  (`RankedTen`, `Ten.size`) — where it is a precise term for the object.
  Product copy uses digits; the code and the docs use the word.
- **Badges:** Procedurally composed from a hand-crafted design system, with
  Apple's on-device Foundation Models choosing the composition and writing the
  inscription. No server-side image generation in v1 (may become a premium
  tier later — see `specs/badges.md`).
- **Backend:** Supabase (Postgres/Auth/RLS) for accounts, published Tens,
  topics, and the remix graph — the pattern proven in Stack. Local-first on
  device (SwiftData); publishing requires sign-in (magic link + code).

# Project specs (source of truth)

Read these before making any product, design, or architecture decision. They
capture everything decided so far and the reasoning behind it, and they are
updated whenever a decision is made — not just read once.

- `specs/prd.md` — problem, goals, non-goals, object model, numbered P0/P1/P2
  requirements with acceptance criteria, success metrics, phasing. **The live
  answer to "what are we building right now."**
- `specs/design.md` — the **Laurel** design system: direction, tokens,
  typography, Liquid Glass usage rules, components, motion, haptics,
  accessibility.
- `specs/badges.md` — the badge system: composition layers, the Foundation
  Models pipeline, inscription rules, the reveal ritual, gating, fallbacks.
- `specs/tech-stack.md` — locked stack, repo structure, verification loops,
  platform constraints, and every trap inherited from Stack.
- `docs/` — investigations and options considered.

# Write the decision down, with the reason, in the same change

Every product, design, or architecture decision lands in the specs **in the
commit that implements it** — not in a later cleanup pass. (Rule inherited
from Stack, where an audit found the code ahead of the docs.)

- **Product / behaviour** → `specs/prd.md` (numbered requirement, or a dated
  amendment to one).
- **Anything reusable — a token, a component, a rule about states** →
  `specs/design.md`.
- **Badge composition, inscription, or reveal rules** → `specs/badges.md`.
- **Stack, constraints, platform gotchas** → `specs/tech-stack.md`.
- **Investigations and options considered** → `docs/`.

Record the REASONING, not just the outcome, and keep the measurements that
justified a choice. Superseding an earlier decision means EDITING it in place
and saying what changed and why, so the file never quietly contradicts the
code. Date and attribute every decision.

# Working relationship

- Mischa is directing this as a **non-technical PM**. Handle all technical
  setup (installs, config, project structure, signing) autonomously — surface
  a decision only when it has a real product or cost trade-off.
- Build in **small, verifiable milestones**. After each one, report in plain
  language what now works, not a diff.
- **Self-verify before calling anything done.** Actually run the thing and
  check the result rather than declaring success from reading the code.
- **Never round a partial result up to "working."** If three of four things
  pass, say which one didn't and name the exact variable, build step, or
  domain that would fix it.
- **A screenshot is not verification.** It proves one state of one screen
  with one fixture. Screenshots judge layout and copy; tests judge behaviour.
- **Never print secret values** — presence and length only, in every report
  and every command's output.
- **Pushing to `main` (decided 2026-08-14, Mischa).** Claude may push straight
  to `main` without a PR, on two standing conditions: **say what is going to
  `main` before pushing it, and confirm what actually landed after.** Reasoning:
  the web surface deploys from `main`, so routing every prototype iteration
  through review would stall exactly the feedback loop M1.5 exists to create;
  the announce/confirm protocol keeps Mischa's visibility without the round
  trip. Work is still developed on a branch and merged in — `main` is never the
  working surface.
- Update `specs/` as scope evolves — it's a living record, not a one-time doc.
- When Mischa gives a vague visual direction ("bigger", "warmer"), pick a
  value, apply it, and report the value chosen — don't iterate to discover
  his number.
- **Orchestrator mode (2026-11-30, Mischa, for every project's main
  session).** This session is the only one Mischa talks to about Top Ten.
  Hand work to helpers inside the session (they don't appear in his sidebar
  and only their summary comes back); start a separate session only for work
  that runs for hours in parallel or needs his Mac, titled "Top Ten: <task>",
  and summarise its result here when it ends. Each helper verifies its own
  work; an independent review only for large or risky changes. **Every reply
  ends with what is needed from him, what exactly to review (link + what to
  tap), and what decision that informs** — or one line saying nothing is.
  His "Project Inbox" page shows each session's latest summary and its
  waiting-on-you line, so keep both short and specific.
- **Review pages use the Review Kit (2026-12-02, Mischa).** Every review or
  decision page is built with the kit at
  https://claude.ai/artifact/FbT776y7x5V1copt2TYUo7 — read section 1 of its
  `PLAYBOOK.md` with the Artifact tool before building one; don't copy the
  playbook here. Top Ten has **one standing review page**,
  https://claude.ai/artifact/5hkxj1JJGU69giSBPeteCa, republished each round
  with a new round id; his picks arrive through **Send to Claude** (verdicts
  in its db collection `reviews`, doc ids `<item>@<round>`), never "tell me in
  chat". Log each round's verdicts, with his words, in the specs as dated
  amendments. **One topic per card** — round 3's "Lists and Top 10s" card
  bundled five changes and came back *"Too many different topics to respond
  to here in one card."*

# Verification: two environments, know which one you're in

The repo is structured so that logic and UI verify in different places — see
`specs/tech-stack.md` for the full workflow.

- **Cloud sessions (Linux, no Xcode):** can build and test `TopTenKit` (the
  platform-independent Swift package holding models, ranking, topic, and
  badge-composition logic) with `swift test`, and can build/test/deploy the
  web share pages end-to-end with Playwright. Cloud sessions **cannot**
  compile SwiftUI or run the app — do not claim app-level verification from
  a cloud session.
- **Mac sessions (Mischa's machine):** full loop — `xcodebuild`, simulator,
  XCUITest, snapshot tests, TestFlight via EAS-equivalent (Xcode Cloud or
  fastlane; see tech-stack.md). UI work is verified here.
- **CI (GitHub Actions macOS runners):** builds the app and runs the full
  test suite on every PR, so cloud-written Swift gets compiler + test feedback
  without waiting for a Mac session.

**When CI runs (decided 2026-11-18, Mischa — "Main only, skip docs-only
changes").** On a push to `main` with `paths-ignore: ['**.md']`, on a pull
request into `main`, and on `workflow_dispatch`. **Not on a push to any other
branch**, so a branch push gets no run of its own — work is pushed to both the
branch and `main`, and 6 of the 13 runs that day were the second run of an
identical tree. Reason: fewer runs, and fewer "run failed" emails; the minutes
themselves are free while this repo is public.

**The ignore list is `'**.md'`, never `docs/**`.** In this repo `docs/` is not
documentation — `docs/prototype/` **is** the web prototype and the thing the
browser job tests. Ignoring `docs/**` would switch CI off for every prototype
change and leave it running on spec edits, which is exactly backwards.
Markdown is the only thing here that cannot break a build.

**A branch with no CI run of its own raises the bar on local verification.**
Run all three suites before pushing. `drive.js` now runs the way CI runs by
default — no poster mirror, every image broken — so one run is the whole
check:

```sh
node drive.js && node drive_share.js && node drive_db.js
```

*Superseded 2026-11-18 (same day): this said to run `drive.js` twice, once
with `POSTER_MIRROR=$(mktemp -d)`, because the default was the mirror and the
two worlds disagreed. Making the default the stricter of the two removes the
second run and the disagreement together. `POSTER_MIRROR` still works if you
want artwork; almost nothing needs it.*

**Screenshots and GIFs come from `shots.js`, not from the test suite.**

```sh
node docs/prototype/shots.js            # what it can photograph
node docs/prototype/shots.js case       # one still, real artwork
node docs/prototype/shots.js wall       # an animated GIF
node docs/prototype/shots.js review     # the whole set, ~30s
```

It always runs with the poster mirror, refuses to run without one, and
reports poster coverage and sideways spill on every capture — so a review
image is never quietly artless.

**Real poster art in every review image is a standing requirement (Mischa,
2026-11-18): "We need to maintain that moving forward."** The mirror is
gitignored — 228MB of TMDB's artwork is not ours to carry — so a fresh
container has none. Rebuild it before taking any picture:

```sh
node docs/prototype/mirror.js     # 6,938 files, under 30 seconds
```

That command is committed for exactly this reason. Until 2026-11-18 the only
thing that could build the mirror was a throwaway in a session scratchpad,
which meant the guarantee was one container restart from "`shots.js` refuses
to run and nobody remembers why". **`drive.js` proves it works; `shots.js`
shows what it looks like.** Keeping them separate is why the suite is one run
instead of two and why review images stopped depending on whichever
throwaway script was written that day.

**Pushed is not shipped.** For the web pages, confirm a Vercel deploy actually
ran before telling anyone a change is live — and remember the committer-email
trap in `specs/tech-stack.md`, which has already cost two full sessions on
Stack.

# Quality gates for the ADA bar

Before any milestone is called done:

- Dynamic Type from XS to accessibility sizes without truncation or overlap.
- VoiceOver pass on every new screen; ranked positions announced meaningfully.
- Reduce Motion honored — every ceremony lands on the same end state.
- 44×44pt minimum targets; contrast at WCAG AA in both light and dark.
- Haptics and motion match the specs in `specs/design.md` — no ad-hoc
  durations or generator types typed inline.
