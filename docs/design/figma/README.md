# Figma Make design reference

Cole's mockup of the app, built in Figma Make (2026-12-17). It is the **visual target** for screens not built yet, and for restyling built ones in Phase 3 (see PLAN.md). SPEC.md still wins wherever the two differ.

- Live mockup: https://amend-prior-71361139.figma.site/ (published Make site; may be taken down, so the screenshots here are the lasting copy)
- Make file: https://www.figma.com/make/Arx7OOvU2ZZI1ZsCZ1knoD (needs Cole's Figma login)

## Screens

| File | Shows | Used by |
| --- | --- | --- |
| `home.jpg` | Home: full-width cover hero with title over it, three stat tiles, latest entry, quick-action row, bottom tab bar | P2.5, P3.4 |
| `home-session-live.jpg` | Home while a session runs: "Session live" strip with timer, left button becomes End session | P2.9 |
| `new-entry.jpg` | New Entry: game header, big text box, type chips, Save pinned to the bottom | P2.6 |
| `start-session.jpg` | Start session: clock reading prefilled with the estimate, − / + stepper, Skip, recent sessions | P2.8 |
| `library.jpg` | Library: search, stage chips with counts, stage dropdown per row, up/down reorder | P4a.2, P4a.3 |
| `game-detail-overview.jpg` | Game Detail, Overview tab: stat tiles, tracked vs estimated playtime bar, rubric score + tier, plan notes, session history | P4a.5, P4a.6 |
| `game-detail-journal.jpg` | Game Detail, Journal tab: entries grouped by session on a timeline | P4a.7 |
| `game-detail-review.jpg` | Game Detail, Review tab: Mark finished, source notes, review draft, score + tier | P4a.9, P4a.10 |

Rankings, Release Tracker, Rubric Editor and Achievements are "coming soon" placeholders in the mockup, so there is no design for them yet.

## Don't copy

These parts of the mockup conflict with SPEC.md:

- **Name "Vantage" and the "AK" avatar.** The app is Checkpoint, with one user and no accounts.
- **AI boxes** ("Your read so far", "AI opinion summary", "Still to explore"). SPEC: no AI items or placeholders until the AI integration exists.
- **Mic button on New Entry.** It would need the Web Speech API, which SPEC rules out. The iPhone keyboard's dictation key does the same job.
- **Skip on Start session.** Holding Start session on Home does that job (quick start, P2.8).
- **No save toast.** Keep SPEC's "Saved to [game]" toast with Undo.
- **Custom display font.** SPEC uses the system font for now (open question).
- **Sample numbers.** Show what the logic computes; hide rows with no data, as Home already does.
