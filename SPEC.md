# Checkpoint — Spec

**Checkpoint** is the app's name everywhere (code, manifest, home-screen label, docs).

Single source of truth for what the app does and why. When a design decision changes, update this file in the same commit.

## Purpose

A personal game companion where I plan what to play next, journal my thoughts and progress during a playthrough, and rank and review games once I'm done.

The app is organized around each game's **lifecycle**:

`watchlist → backlog → up next → playing → finished / dropped`

A game can also go **on break** from playing, and come back. Rules: Lifecycle rules, under Planning.

Planning is managing the early stages. Journaling happens while playing. Review and ranking happen at the end.

## Problem

I currently track games in a phone spreadsheet, which is too slow for capturing thoughts mid-session. I need to jot down a thought in seconds while playing. When I finish a game, my notes from the playthrough should already be collected, so writing the review means editing them, not starting from scratch.

## User and context

- For now, I am the only user. Version 1 has no accounts, sharing or multi-user features, but the data model is built so they can be added later (see Future direction).
- I play on a PS Portal around the house and in a dark home theater.
- My phone (iPhone) is always within reach and is the main interface.
- I only play games I can pause, so capture must be fast but does not need to be one-handed or eyes-free.
- I enter thoughts by typing or speaking (voice becomes text). I only ever read entries back; there is no audio playback.

## Core features

### 1. Quick capture (top priority)
- Create a typed or spoken log entry for the current game in a couple of taps.
- Entries attach to the current game, and to the open session if there is one. **An entry can have no session**; saving one never starts a session on its own.
  - Attaching rules: the note goes to the current game's open session (and that session's playthrough) if there is one; otherwise to the game's open playthrough if it has one; otherwise to the game alone. An open session on a *different* game (another game is pinned) is not attached. A session past its auto-close deadline counts as closed. Text is trimmed at both ends; blank text is refused.
  - **A note is dated when I started it**, not when I saved it. One finished the next day still goes to the game it was started for, and to the session that was running then, even if that session has ended since.
  - Editing the session also sets the playthrough to that session's; only sessions of the same game can be picked. A note whose session was deleted shows as "no session".
- Optional entry type: thought, plan note, next-session note.
- **Edit and delete entries.** Any entry's text, type and session can be edited later. Delete is a soft delete with an Undo toast, since the record isn't erased anyway.
- **Save feedback:** saving shows a toast, "Saved to [game]", with **Undo** for a few seconds, and the Home dashboard updates immediately (last notes, next step). Undo soft-deletes the entry and reopens the note with its text; if I've started a newer note, that one stays and the toast offers to put the old entry back. *Possible later polish:* a purple pulse on the dashboard.
- **Next step done:** a next-session note can be marked done, with Undo. It stays a note; it only leaves the top of Home. Changing a note's type clears the mark.
- **Text is never lost.** Every keystroke on New Entry and Edit Entry is kept as a draft on the phone, so Back, a reload or iOS closing the app doesn't lose it.
  - One New Entry draft at a time. It remembers its game and start time. Opening New Entry brings it back, and Home shows an **"Unsaved note"** line that opens it.
  - An unfinished edit is kept per entry, apart from the saved entry until Save. When it's brought back, **Use saved version** drops it (with Undo).
  - Drafts aren't records: they are stored apart from the database and left out of the export file.
- **Save sits in the text box's bottom row, on the right**, opposite **Clear** (New Entry) or Use saved version (Edit Entry), so both stay above the open keyboard. The box has a fixed height (five lines, four on short phones) and longer text scrolls inside it. Clear has Undo, but never over a newer note.
- **Pop-ups wait while I write.** "Are you still playing?" and the forgotten-session question don't appear on New Entry, Edit Entry or the screens after Start and End; they come up when I leave. A session past its limit still closes on time meanwhile.
- **The back arrow goes back one step** in the history instead of adding one, or to Home when there is nothing to go back to.

**Current game rule:**
1. **Pin (provisional).** I can pin a game by hand (hold it in the Library, or "Pin to Home" on its page). A pinned game is the current game, overriding step 2. The pin lasts until that game leaves "playing" (on break, back in the queue or backlog), is finished or dropped, or another game is pinned, which replaces it. Only one game can be pinned.
2. **Latest activity.** With no pin, the current game is the game in "playing" with the most recent session or log entry. Several games can be in "playing" at once; this rule picks one without asking.
   - *Activity* means a playthrough starting, a session starting or ending, a clock reading, or a log entry (with or without a session). Playthrough start counts so that "Start playing" makes the game current before it has any sessions or notes. A "playing" game with no activity still qualifies, ranked last; ties go to the clock that gained most (the clock times of one weekly check-in share a moment), then to the lowest game ID so the result is stable. A weekly check-in's starting point isn't activity.
   - Deleted records are ignored. A session or clock reading whose playthrough is deleted is ignored; an entry whose session was deleted still counts on its own time.
   - A pin can point at a game in any stage except finished or dropped. A pin to a finished, dropped, deleted or missing game is stale: it stays stored but is ignored.
3. **Empty.** If nothing is pinned and no game is in "playing," Home shows the empty state (see Home screen detail).

The pin is **provisional**: I may replace it after real use. Keep it isolated so it can be swapped out without touching the rest: one pure function in the current-game module decides the current game, and the pin is a single stored setting (the pinned game's ID), not a field spread across Game records. Removing the pin means deleting that setting and step 1.

### 2. Sessions and playtime
**Three ways to log.** Settings has **"How I log"**:
- **Start and End** (default): the timer described below.
- **Only when I stop:** no timer. A **Checkpoint** button takes Start's place and opens the Checkpoint screen. No 4-hour question and no forgotten sessions, and it never reminds me to log anything, so not using it is the same as turning sessions off.
  - **"What were you about to do?"** and one number, all optional, but Done needs at least one of them. Nothing is saved before Done, which has Undo. Leaving without Done keeps what I typed, on Home's "Unsaved note" line.
  - **The number** is the in-game clock once the playthrough has a clock time. Until then it asks **"How long did you play?"**, because many games have no clock. One tap switches to the other question, which empties the boxes.
  - **A clock time is saved without a session:** the app doesn't know when I started, and total playtime follows the clock anyway. It is checked like any other clock time.
  - **A length is saved as a session** that ended when I typed it. It looks wrong, and needs **Save anyway**, when it overlaps play already logged by more than 5 minutes (no minute counts twice), or is over 12 hours (it may be a clock time).
  - The note is dated when I started it, the number when I last changed it.
- **Once a week:** no timer and nothing to tap while playing. Once a week I type what each in-game clock says, and the app works out how much I played. For play in scraps of a few minutes, where a session doesn't feel real. The rules are `src/logic/weekly.ts` and `weeklyPlay.ts`.
  - **The check-in** is one list of every game I'm playing that is logged this way, each with its last clock time and two boxes. A game I didn't play stays blank. Done needs at least one clock time; everything is saved together, with Undo.
  - **When:** Home shows a **"Weekly check-in"** row from the day picked in Settings (default Sunday) until I do it or tap **Skip this week**. The very first one is due at once, because it gives the starting points. A late one doesn't move the day. One up to two days early counts for the coming day. A **Check-in** button in Start's place opens it at any time.
  - **The week's play** is this check-in's clock time minus the one before, e.g. "2h 10m last week" on Home, for a week. A missed check-in gives "5h 10m in 2 weeks"; it is never split. The first check-in counts from the last clock time there was; with none, it is only a starting point.
  - **A game started since the last check-in** has no clock time to count from, so a checkbox asks **"New save? Count all of it"** (before the very first check-in: started in the last 7 days). Ticked, the clock counts from 0:00 at the moment I started playing, which is saved as a clock time. Not ticked, it's a starting point.
  - **Typing shows the gain** ("+2h 10m") and the total of all games, because in a whole week a typo can still look possible. Clock times are checked like everywhere else; Done then asks for Save anyway.
  - **The same clock time as last time** means I didn't play, so it isn't saved.
  - **Home's game** after a check-in is the one played most, unless one is pinned. A starting point doesn't count as playing.
  - Leaving without Done keeps what I typed, on Home's row. Notes work as always.
  - Games with no in-game clock can't use it yet.
- **Which games:** the setting goes for every game that has no choice of its own, not only for new games. A game's own choice is on its page (Game Detail). With only such a game logged once a week, Settings still has the day of the check-in.
- **Switching is safe at any time**, because total playtime follows the in-game clock in all of them. A session still running when I switch ends the normal way, with its 4-hour question, and a forgotten one still asks. Checkpoint or Check-in appears after that.

- Start/End Session button tracks real-world session time.
- **Start is one tap**: the session begins at once, with Undo. Only when the playthrough has no clock time yet, it then asks for the **in-game clock**, which can be skipped. The answer counts from the session's start.
- **End is one tap**: the session is saved at once, ending at that tap. Then the **stop screen** opens, where everything is optional:
  - **"What were you about to do?"** is saved as the next-session note, on that session.
  - **In-game clock.** The boxes start empty. The app shows its estimate (the last clock time + recorded session time since, not real time since, which would add days I wasn't playing), and one tap on "It says 9:07" confirms it. **Only a clock time I typed or confirmed is saved**, never an untouched estimate.
  - **Undo** makes the session run on. It is there as long as the session could still be running (its auto-close time hasn't passed, and no other session is open).
  - **Leaving without Done** loses nothing: the session is saved, and what I typed waits on Home as an "Unsaved note" (or "Unsaved clock time") line that opens the screen again. After an Undo it waits for the next End of that session instead.
  - **After Done**, the toast has Undo too: it takes the note and clock time back and reopens the screen as it was.
- **When the clock and the timer disagree** (stop screen):
  - The clock gained over 5 minutes *less* than the timer: it offers the clock's length ("Use 30m"). It never changes the session by itself, because some clocks pause in menus.
  - The clock gained *more*: no offer. That is play I didn't record, which already counts as untracked playtime.
- **Clock times are checked.** A clock time looks wrong when it's lower than the playthrough's last clock time, or gained more than the real time since then (over 5 minutes more).
  - It isn't saved until I confirm it. The warning names the last clock time and what saving does to the playtime ("from 8h 25m to 30m"), and Save becomes **Save anyway**. Changing the number clears it.
  - Asked, not refused: an older save really does lower the clock, and the earlier clock time may be the wrong one.
  - One from before others (added for an earlier day, or corrected) is also compared with the clock time after it: that one mustn't be lower, or have gained more than the real time in between.
  - The same rule holds everywhere a clock time is typed. A playthrough's first clock time has nothing to be compared with.
- A clock reading can also be added on its own from Game Detail, with no session (e.g. "I played at a friend's house, it says 32:10 now").
- **Total playtime follows the latest in-game clock reading**, not the sum of recorded sessions, plus any recorded session time after that reading (a session ended without a reading). A playthrough with no readings shows its session time.
- **Only a length I confirmed counts as playtime.** A session whose end is the app's guess adds none, while it waits for an answer and also after "Not sure". Home then shows "8h 25m + 1 untimed session". The next clock time makes the total right, so the "+ 1" goes away; that session's own length stays unknown, and the time shows up as estimated untracked.
  - Until then the app can't know what the clock says, so it shows no estimate: no "It says 9:07" on the stop screen, and no in-game time in the "Session live" strip.
- Gaps between readings that no recorded session covers show as **estimated untracked playtime**. This covers sessions I forgot to record. Per gap: in-game time gained minus session time recorded in that gap, never below 0; a clock that went backwards adds 0.
- In-game clocks can pause in menus or roll back on reload, so estimates are approximate and readings are always editable.
- **One open session at a time.** Starting a session for another game ends the open one first.
- **Forgotten sessions auto-close.** The session max is **4 hours** by default; Settings offers 1 to 12 hours. A limit that would close the running session at once is refused, because that would guess an end time while I'm playing.
  - **At the max**, the app asks **"Are you still playing?"**
    - *Yes* keeps the session open and asks again one max period after the tap. The tap time is stored on the session (`stillPlayingAt`), so closing the app after Yes doesn't lose it.
    - *No* ends the session at that tap, then asks when I really stopped, with the pop-up below: I may see the question long after I quit. "I just stopped" keeps the tap.
    - *No answer within 10 minutes* auto-closes the session with **end time = start + max + 10 minutes**, marked as not checked. After a Yes, the same rule runs from the tap: end time = last Yes + max + 10 minutes.
  - **Evaluated lazily, no push notifications in v1.** iOS PWA push needs a server, and Checkpoint is local-only. So the check runs whenever the app is open or opened:
    - If the app is open when the max is reached, the prompt appears live and the 10-minute timer runs in the app.
    - If the app is closed, the next time it opens it looks for an open session past start + max + 10 min, closes it with that end time, and shows the auto-close prompt.
  - **Auto-close prompt:** asks for the **in-game clock** and works out the end time: start + what the clock gained since the session started. Reason: I can read the clock off the save, but I won't remember when I stopped.
    - The clock at the start is the reading taken then, or without one an estimate (last reading + sessions since), shown as "about".
    - **How long did you play?** is the other way to answer, saving no clock reading. It is asked first, with the clock optional, when there is no earlier reading. It is also asked when the clock can't tell: lower than at the start (an older save), or more than 5 minutes ahead of the time that has passed.
    - **If I've played that run since** (a later session or clock time), the clock has moved on and can't tell, so it only asks how long.
    - **Not sure** saves the session as untimed: it is kept, but adds no playtime. The toast has Undo.
    - **Only Save uses what I typed.** Not sure, Later and "I just stopped" are answers of their own, so they ignore numbers left in the boxes (Cole, 2026-12-28).
    - **Save with only a clock time** that can't give the length (no earlier clock time, or one that doesn't fit) saves the clock time, which makes the total right, and leaves the session untimed. The pop-up says so.
    - **Later** (provisional) stops the pop-ups about that session. Home shows one row, "Forgotten session", and tapping it asks again. Several share the row ("2 forgotten sessions"), newest first. "Are you still playing?" has no Later, because it closes by itself.
    - An end time is never in the future.
    - The pop-up comes back until I answer it or tap Later. Several unchecked sessions are asked about one at a time, newest first.
  - **End-time rule (which wins):** an auto-closed session always gets start + max + 10 min, never the time of its last entry or clock reading. Reason: entries are sparse, so "last activity" would cut off any playing I did after my last note and systematically under-count. The timeout end time is predictable, and the prompt is where I correct it. The old "later of last entry or clock reading" rule is retired.
  - Ending a session by hand (End Session, or starting another game) is unaffected: its end time is the moment I tap End session on Home, or the moment I start the other game. Exception: if its auto-close deadline has already passed (e.g. I start a new session the next day and the app never ran the check), it gets the auto-close end time instead and waits to be checked, as if the check had run.
  - An end time can't be before the start time.

### 3. Planning
- Manage the backlog and a reorderable up-next queue.
- Watchlist for unreleased games, with release dates and a day-one flag.

**Lifecycle rules** (P4a.1; the table and the rules are `src/logic/stages.ts`):

| From | Can go to |
| --- | --- |
| Watchlist | playing, up next, backlog |
| Backlog | playing, up next, watchlist |
| Up next | playing, backlog, watchlist |
| Playing | on break, finished, dropped, up next, backlog |
| On break | playing, finished, dropped, up next, backlog |
| Finished, dropped | playing, up next, backlog |

- **On break:** I stopped, but may go on. The playthrough stays open, so playing again continues the same save. For any game, not only endless ones.
- **Endless games** (Balatro, Rocket League): a flag on the game, for games with no ending. They can't be finished. I can switch the flag at any time; it changes which moves are offered and never what's already stored.
- **Retired:** what the dropped stage is called on an endless game, because I can be over a game I loved. On break = I could pick it up again; Retired = I'm over it. It's a label, not a stage of its own.
- **Leaving playing, finishing and dropping** end the game's running session (a forgotten one gets its auto-close end time) and remove its pin.
- **Playing** goes on with the open playthrough, or opens a new one. When the last playthrough was dropped, the app asks first: continue the old save, or start over? Also when the game was queued in between.
- **A started game that's back in the backlog or queue** keeps its open playthrough, and can be dropped from there.
- **Up next:** a queued game joins the end. Reordering changes one game's number, unless there's no number left between its neighbors; then the queue is renumbered 1, 2, 3…
- **Every move can be undone**, until the game moves again or something is logged on the playthrough the move opened.

**Add Game** (P4a.4; the rules are `src/logic/addGame.ts`): adding a game by hand.
- **Fields:** title, Endless, stage (Backlog, Up next, Playing or Watchlist), platform, release date. Only the title is required. Endless is right under the title, here and in Edit game, because it changes what the fields below offer.
- **Opened from** Add in the Library (starts on Backlog) and from Home when nothing is queued (starts on Up next).
- **Stage:** up next joins the end of the queue; playing opens a playthrough now, as Start playing does.
- **Platform:** typed, or picked from the ones I already use. It's the plan, kept on the game: the next new playthrough starts with it.
- **Release date:** the year alone is enough; month and day are optional. A day that doesn't exist is refused.
- **A title I already have** gets a warning, and can be added anyway (a remake may share the name).
- **After saving** I'm back where I was. Undo removes the game and opens the form as it was; it's refused once something is logged on the game.
- **What I typed stays** when I leave without saving. Clear empties the form, with Undo.
- The keyboard's Done key only puts the keyboard away; the button saves.
- Until the game database lookup exists, a new game shows its letter as cover.

**Past games** (P4a.11; the rules are `src/logic/pastGame.ts` and `runs.ts`): I can add a game I already played straight to finished or dropped, without going through the life cycle: no sessions, no finish flow.
- **Where:** "Already played", next to the stages in Add Game.
- **Required:** title, and finished or dropped. **Optional:** platform, when it ended (year, month or exact day, not in the future), hours played (42 or 42.5), tier, a short review. What I leave empty is stored as not known.
- **An endless game** can only have been dropped, which reads "Retired".
- **Adding several:** Save empties the form and stays on "Already played". The toast names the game, with Undo.
- **Same title as an existing game:** a warning, but saving is allowed.
- **What counts as a past game:** its latest run ended before it was added to the app, or has no exact end. So the games from my old tracker count too.
- **No "No tier yet" badge** on past games. I can still add any of those later.
- Rubric scores come with P4b, and cover art with the game database lookup.

**Edit game** (P4a.11; the rules are `src/logic/editGame.ts`): "Edit or delete" on a game's page, for every game.
- **Every game:** title, platform, release date, Endless. **A finished or dropped past game** also: how it ended, when, hours, tier, review.
- **Platform** is the one the Library shows: where I play or played the game, or where I plan to play it while it waits for a new run. Changing where I played it leaves a different plan alone.
- **Hours** can change only while they are all that's known about the run's playtime. One number can't replace sessions or several clock times, so then the box isn't there.
- **An end date I change** replaces an exact one; it can't be before a known start.
- **Unsaved changes stay** when I leave; "Use saved" drops them, with Undo. Save goes back to the game's page. Delete goes past it, back to where I opened it from.
- **Delete** takes the game's notes, sessions and clock times with it, says so, and has Undo.

### 4. Review
- When a game is finished, show all its log entries together plus an AI summary of my opinions (once the AI integration exists), and write the review from them.

**Finish flow.** Marking a game finished starts a guided sequence: **tier → one sentence → score**. *The order is provisional: I'm not sure about it, and reordering the steps is cheap, so I'll decide after using it.*
- Each step has **"Skip for now"**. Finishing never blocks on any step.
- **Tier** is one tap. **One sentence** is the review box: one line is enough, more is fine. My notes are listed under it, and tapping one copies its text into the review.
- **Start it from the stop screen** too, with an **"I finished it"** button, because credits usually roll during a session. Game Detail keeps its own finish action.
- **One badge at most: "No tier yet".** Tapping it opens the tier step. It is computed from the game's data, not stored. An empty review or score shows no badge.
- Marking a game *dropped* does not start the flow.

### 5. Ranking
- **Master rubric**, editable: categories contain subcategories; each subcategory has a **fixed max point value** set in the rubric, not per game.
  - Example: Combat → Fun (10 pts), Complexity, Fairness (5 pts), Smoothness.
- **Per game:** I opt in to the subcategories that apply and award points for each. Subcategories not opted in do not count.
- **Score** = points earned ÷ points possible, shown out of 100. Higher-point subcategories naturally carry more weight. No opted-in subcategories = no score.
- **Rubric changes don't rewrite past scores.** Each score remembers the max points of its subcategory at the time I scored it, and "points possible" uses those remembered values. If the rubric has changed since a game was scored, Game Detail shows a small "rubric changed" notice and offers to rescore.
- **Gut-feel tier** (S, A, B, C, D, F): assigned by feel, separately. Never calculated from the score.
- An endless game can get a tier and score at any time, since it never finishes.
- Rankings view: finished games, and endless games with a tier or score, sorted by score or grouped by tier. Show both on each game so disagreements between score and tier are visible.

### 6. Achievements
- Per game: completion goal (platinum/100% or none), progress %, notes on missable trophies.
- Entered manually for now. Structure the data so it could later sync from Steam or PSN.
- **Completion candidate:** when a game's tier is B or higher and it has no completion goal, flag it and offer to set the goal to platinum/100%. (I try to 100% or platinum games I rate B or better.)

### 7. Approved UX changes (2026-12-22, built)

From the UX review. Sections 1 and 2, Screens and Home screen detail describe the app as built today. Each task below moves its part into them when it's built. Built and moved so far: P2.15 (protect the note), P2.16 (start and stop), P2.17 (forgotten sessions; still provisional, revisit in P3.6), P2.18 (notes on Home), P2.19 (two ways to log).

Everything here is built. What's left of the review is in PLAN.md: the finish flow (P4a.9).

## Screens

| Screen | Contents |
| --- | --- |
| Home | Top half: current-game dashboard (or the empty state). Bottom half: three quick-action buttons. |
| Log Entry | Text box (keyboard dictation works here) with Clear and Save in its bottom row, optional type. |
| Start clock | Asks for the in-game clock right after Start, only while the playthrough has no clock time. Skip or Undo. |
| Stop screen | The session just ended (game, length, end time), "What were you about to do?", the in-game clock, Done and Undo. Opened by End session. |
| Checkpoint | For "Only when I stop": "What were you about to do?", the in-game clock or how long I played, Done. Opened by Checkpoint on Home. |
| Weekly check-in | For "Once a week": every game I'm playing with its last clock time, two boxes and what it gained; Done, Skip this week. Opened by Home's row and by Check-in. |
| Your notes | All of one game's notes, newest first, each with its day, type and whether its step is done. Tapping one opens Edit Entry; going back returns to the same place in the list. Opened from Home. |
| Edit Entry | One entry's text, type and session; delete with Undo. Opened by tapping an entry. |
| Library | All games, grouped by stage, with filters and a title search. Tapping a game opens its page (Game Detail). Holding a game pins it. Up next can be dragged into another order. Add opens Add Game. See Library, below. |
| Add Game | Title, stage, platform, release date, Endless; or "Already played" with how it ended. Opened from the Library, and from Home when nothing is queued. See Planning, Add Game. |
| Edit game | A saved game's title, platform, release date and Endless; for a past game also how it ended, hours, tier and review. Delete with Undo. Opened from the game's page. See Planning, Edit game. |
| Game Detail | One game's full history: stage, pin toggle, "No tier yet" badge, cover art, playtime (incl. estimated untracked), sessions, clock readings (add/edit), entries timeline grouped by session (entries with no session shown on their own), plan notes, review, rubric scoring, tier, trophy progress. Opened from the Library, and from the title on Home. Built so far: see Game Detail, below. |
| Play history | All of one game's sessions and clock times, newest first. Opened by "See all" on its page. |
| Session | One session: length, times, its clock times (each opens Clock time), Delete with Undo. |
| Clock time | Add one, or change or delete a saved one; its date too when it stands on its own. |
| Rankings | Finished games, and rated endless ones, by score or by tier. |
| Rubric Editor | Manage categories, subcategories, point values. |
| Release Tracker | Watchlist games by upcoming release date, with countdown and day-one flag. |
| Settings | How I log (with the day of the weekly check-in) and session limit (a list, saved when picked), Automatic backup, Export, Import with its confirm pop-up. |
| Achievements | Current game's completion goal, progress, missable notes. Opened from Home and Game Detail. |

**Moving between screens:** a tab bar (Home, Library) at the very bottom of those two screens; on Home it sits below the three buttons. Rankings and Releases join it when they exist. Every other screen has a back arrow and no tabs, so nothing sits next to a form to tap by mistake.

### Library
The rules are `src/logic/library.ts`.
- **Order:** playing, on break, up next, backlog, watchlist, finished, dropped. Up next is in queue order, every other group goes by title.
- **Filters:** All, then only the stages that have games, each with its count. **Endless** shows the endless games I could pick up again; retired ones are left out, and stand under Dropped with a "Retired" tag.
- **Search:** by title, inside the chosen filter. It ignores capitals, accents and punctuation (the iPhone types a curly apostrophe).
- **A row:** cover or letter, title, and what is known of platform, release year and playtime.
- **Tapping a game** opens its page; going back shows the list as I left it: same filter, search and place.
- **Holding a pinned game** unpins it. A game that has ended can't be pinned.
- **Reordering up next:** each queued game has a handle at the right; touching it drags at once. The rest of the row keeps its tap, hold and scroll. The page scrolls while the finger is near the top or bottom. Letting go saves, with Undo; a touch the phone interrupts saves nothing. The handles show in All and Up next with two or more queued games, and not while searching or in Endless: with queued games hidden, a place in the list isn't a place in the queue. The geometry is `src/logic/queueDrag.ts`.

### Game Detail
One page per game (`#/game/<id>`); the rules are `src/logic/gameDetail.ts`. Built so far (P4a.5, P4a.6): the header, the playtime, sessions and clock times, and what I can change. The notes timeline (P4a.7), the badge (P4a.8) and editing the review (P4a.10) follow.
- **Header:** cover or letter, title, platform, release date as precisely as known.
- **Stage:** a button with the stage's name. It opens a pop-up with only the moves the lifecycle rules allow. A move has Undo.
- **Playtime:** the total, untimed sessions it's missing, the number of sessions, and when I last played. Hours I typed for a past game don't count as having played then.
- **"About 55m not in a session"** is the estimated untracked playtime. Hidden when there is none, and for a game logged only when I stop or once a week: nearly all its play would count as that.
- **Sessions and clock times:** the last three, **See all** for the whole list, and **+ Add**. The rules are `src/logic/playHistory.ts` and `clockEdit.ts`.
  - **A session** is one row with its length and its clock times ("42m, 8:53 → 9:35"). It opens the session, where each clock time can be changed. Its start, end and length can't be.
  - **A weekly check-in** says what it came to ("2h 10m in a week", "5h 10m in 2 weeks"), by the rule Home uses, so past weeks can be looked up. Any other clock time without a session shows what it gained.
  - **Hours I typed for a past game** are listed without a day, because that day says nothing about when I played.
  - **Played more than once:** listed per run, the one going on first.
  - **+ Add** saves a clock time without a session, for now or an earlier moment, on the latest run. Not there for a game I never started, or one from before the app (Edit game has its hours).
  - **Changing a clock time:** the number always. The date only when it stands on its own: one from a session sits exactly at its start or end, or minutes would count twice, and one from a check-in keeps the check-in's.
  - **Deleting a session** keeps its notes and clock times, and says what it does to my playtime. Deleting either has Undo.
- **When it's known:** the end date of a finished or dropped game, my tier and my review, to read only.
- **Endless** and **Pin to Home** are switches that save at once; the pin also has Undo.
- **How I log:** "Same as Settings", or this game's own choice.
- **A game that has ended** has no pin and no "How I log", because they would do nothing.
- **Edit or delete** opens Edit game.

### Home screen detail
**Top half — dashboard for the current game:**
- Above it, only while a new note is typed but not saved: the **"Unsaved note"** line with its game and text
- Also above it, only when one is due or half typed: the **"Weekly check-in"** row
- Also above it, only while a session was put off with Later: the **"Forgotten session"** row
- Also above it, only when the automatic backup needs me: **"Last backup was 4 days ago"**, with a link to Settings
- Cover art, fading out towards the bottom with the title on the faded part; tapping the title opens the game's page
- Total playtime (and how many untimed sessions it is missing) and session count, which is hidden while there are none; after a weekly check-in also what it came to, for a week
- **"Last played 3 weeks ago"**, from a week after I last played. Playing means a session or a clock time, not a note. Hidden while a session runs.
- **"Where you left off"**: the newest next-session note with its age and a **Done** button, until it's done. An older one doesn't take its place.
- **"Your notes"**: the last two other notes with their day, and a link to all of them
- Trophy progress %
- *Once the AI integration exists:* AI summary of my opinions so far, and rubric categories I haven't written about yet (so I know where to add detail)

**Empty state** (nothing pinned, no game in "playing"):
- Shows the **top game in the up-next queue** (cover art, title) with a large **"Start playing"** button. Tapping it moves the game to "playing," which makes it the current game.
- If the up-next queue is empty too, it shows an **"Add a game"** button instead, which opens Add Game.
- The three quick-action buttons stay the same.

Home must be useful **without AI**: everything above the AI line works from local data alone. Until AI exists, the AI items are simply not shown; no placeholders or empty boxes.

**Bottom half — three buttons in a symmetrical row:**
- Center (largest): **New Entry**
- Above the buttons, only while a session is open: the **"Session live" strip** with whole minutes played and the estimated in-game clock, when there is one (and the game's name if it isn't the current game).
- Left: **Start/End Session**, or **Checkpoint** for a game logged only when I stop, or **Check-in** for one logged once a week
- Right: **Achievements**

The row stays fixed at the bottom of the screen while the dashboard scrolls behind it.

## Data model

**Rules for every record** (so sync and multiple users can be added later without a rewrite):
- ID is a UUID, never an auto-incrementing number.
- Has `createdAt` and `updatedAt` timestamps.
- Deletion sets a `deletedAt` timestamp instead of erasing the record, so deletions can sync.
- **Timestamps are ISO 8601 UTC strings**, e.g. `2026-12-15T16:32:09.000Z`: readable in the export file, unchanged by JSON, and they sort correctly as text. **Release dates are date-only strings** at year, month or day precision (`2027`, `2027-09`, `2027-09-14`), since unannounced games rarely have a full date and a UTC instant could shift a date by a day.
- Exact field names and allowed values live in `src/logic/types.ts`.
- All reads and writes go through one data-access layer; UI code never talks to IndexedDB directly.
- **Each rule about a value has one owner.** The rule is a pure function in `src/logic`, the data layer enforces it on every save, and screens only show its message. Clock times: `clockRule.ts` owns the rule, and `repos.clockReadings.record` and `edit` are the only ways to save one (there is no plain create or update). They refuse a doubtful time unless told I confirmed it, and a time later than now always. Importing a backup doesn't ask again; it only refuses clock times that aren't whole minutes from 0 up. Lengths typed on the Checkpoint screen work the same way: `lengthRule.ts` and `repos.checkpoints.save`.
- **Links stay valid.** The data layer refuses a write whose parent link points at a missing or deleted record, a log entry whose playthrough belongs to another game, an entry or clock reading whose session belongs to another playthrough, or a second live rubric score for the same game and subcategory. Parent links on playthroughs, sessions, clock readings and rubric scores can't change after create.
- **Deleting cascades, and undo restores the batch.** Deleting a game also soft-deletes its playthroughs, sessions, clock readings, entries and scores; deleting a playthrough, its sessions, clock readings and entries; deleting a rubric category, its subcategories. All share the parent's `deletedAt`, so restoring the parent brings back exactly that batch. Deleting a session keeps its entries and clock readings, which then count as having no session.

**Stored vs. computed:** a record stores only facts I entered or that came from outside. Anything that can be calculated from other records is computed when needed and never stored, so it can't drift out of sync with its source. See the computed list at the end of this section.

**Game** — the title itself (e.g. FF7): my plan for it now and my current opinion of it
- title, cover art, lifecycle stage, up-next position (empty unless in up next), release date, day-one flag
- completion goal (platinum/100% | none), trophy progress %, missable-trophy notes
- review text, gut-feel tier
- logging style (start and end | only when I stop | once a week, schema version 8; empty = same as Settings; schema version 5)
- endless flag (schema version 6, together with the stage "on break")
- platform: where I plan to play it (schema version 7; empty = not set). What I really played on is the playthrough's.
- Cover art, platforms and release date come from a game database lookup (sample data until the integration exists).
- Up-next position is a stored number (lower first) because the order is a fact I enter. A plain number so a game can later go between two others (e.g. 2.5) without renumbering.

**Playthrough** — belongs to a game; one run of it (e.g. my 2027 PS5 save, or a New Game+ in 2030)
- platform, label (optional, e.g. "NG+"), start time (empty = not known, since schema version 9), end time and outcome (finished | dropped)
- rough end date (year, month or day; schema version 9), for a run whose exact end isn't known. Never together with an end time.
- **Only the outcome says a run is over.** An ended run may have an end time, a rough end date, or neither; a run without an outcome has none of them. The data layer and import refuse anything else.
- Why it exists: an in-game clock belongs to a save file. A replay or restart starts a new clock at 0:00, which would break "total playtime = latest reading" if readings belonged to the game. Sessions and clock readings therefore belong to a playthrough.
- Stage stays on Game (the plan now); playthroughs are the history of runs. A game finished in 2027 and queued for a replay is in "up next" with one finished playthrough. The lifecycle rules open a playthrough on "Start playing" (if none is open) and close it with an outcome on finish or drop. Resuming a dropped game asks: continue the old save (reopen that playthrough) or start over (new playthrough). A break keeps the playthrough open.
- Review, tier, rubric scores, completion goal and trophy progress stay on Game: trophies usually carry across runs, and Rankings use one current opinion per game.

**Session** — belongs to a playthrough
- start time, end time (empty while open), end state, last "still playing" time (empty until I answer Yes; added in schema version 2)
- **End state** (schema version 3, replaced the auto-closed flag): what is known about the end time.
  - *known*: I ended it or answered the question. Also the value while a session is open.
  - *unchecked*: the app closed it, or I answered No to "Are you still playing?". The pop-up asks.
  - *later*: I tapped Later. Home's row asks.
  - *untimed*: I answered Not sure.
- At most one live session is open at a time; the data layer refuses a create, edit or undo that would open a second one.
- No game ID of its own: the game is reached through the playthrough, so there is no second copy to disagree.

**Settings** — one record of app settings, always with the same fixed ID (a valid UUID) on every device, so a later sync sees one record instead of one per device
- session max (minutes, default 240), pinned game ID (empty when nothing is pinned; provisional, see Current game rule), logging style (default: start and end)
- weekly check-in (schema version 8): its day (0 = Sunday to 6, default 0), and when I last did or skipped one (empty = never). Stored, because a skipped week leaves no clock time to tell by.
- Defaults are not saved on read: a fresh install reads the defaults without writing, and the first saved change creates the record. A field missing from a stored record reads as its default, so the app needs no migration for a new setting. The export file does, because import wants every field.
- Session max is a whole number of minutes, at least 1. A new pin must point at a live game that hasn't ended (`canPin`); a pin whose game was deleted later stays stored and is ignored by the current-game rule.

**Clock reading** — belongs to a playthrough; optionally belongs to a session
- in-game time (stored as minutes), when it was taken, source (session start | session end | manual | weekly, schema version 8)
- Editable and deletable like any record. A reading can exist with no session.

**Log entry** — belongs to a game; optionally belongs to a playthrough and to a session
- timestamp, text, optional type (thought | plan note | next-session note), when it was marked done (empty = not done; next-session notes only; added in schema version 4)
- Keeps its own game ID because a note can have no playthrough (e.g. on a watchlist game). When it has one, the playthrough's game must match.

**Rubric category**
- name, display order

**Rubric subcategory** — belongs to a rubric category
- name, max point value, display order

**Rubric score** — belongs to a game and a rubric subcategory
- points awarded, max points at scoring (a copy of the subcategory's max when I scored it)
- A subcategory is "opted in" for a game when a (non-deleted) score exists for it. At most one per game and subcategory.

**Computed, never stored**
- Playtime of a playthrough: its latest clock reading by time taken (0 if none) + recorded session time after it (sessions with a known end only). A game's total across runs: the sum of its playthroughs' playtimes.
- Estimated untracked playtime: for each pair of a playthrough's consecutive readings, clock time gained minus session time recorded between them, floored at 0. Overlapping sessions count once; an open session runs until now.
- A game's finished or dropped date: its playthroughs' end times or rough end dates.
- Whether a game is one I played before adding it (see Past games).
- Untimed sessions missing from the total: sessions without a known end since the latest clock reading.
- Session duration and session count.
- A week's play: the last weekly check-in's clock time minus the one before.
- Current game (see the Current game rule).
- Score: sum of points ÷ sum of max points at scoring.
- "Rubric changed" notice: any score whose max points at scoring differs from the subcategory's current max.
- Completion candidate flag.
- "No tier yet" badge.
- Whether an open session is overdue (past (last Yes, else start) + max) and its auto-close end time.
- AI opinion summary and uncovered rubric categories: generated from log entries. They may be cached to save API costs, but the cache is disposable and is regenerated when entries change. It is never treated as data.

## Visual style

- Futuristic, high-budget, focused.
- Reference: PS5 home screen — dark, cinematic, built around large cover art. A starting point, not an exact model.
- Dark mode by default (used in a dark home theater). Near-black background.
- Purple primary accent; cool secondary accent (cyan or blue) used sparingly.
- Subtle glows, smooth transitions, depth — restrained. One focal point per screen, generous spacing, no clutter.
- Red, orange and yellow are **not part of the theme**. Use them only for functional signals (errors, destructive-action warnings).
- Tier colors: purple-to-blue gradient (S = bright violet → F = dim slate blue).
- **Design reference (2026-12-17):** Cole's Figma Make mockup, saved as screenshots in `docs/design/figma/` with a list of what not to copy. It is the visual target for screens from P2.5 on; built screens are restyled to it in Phase 3. This spec wins where the two differ.

## Platform and technical decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Platform | PWA added to the iPhone home screen | Developed on Windows; a native iOS app needs macOS or a paid Apple Developer account plus cloud builds |
| Language | TypeScript | Compiler catches mistakes; typecheck is a check Claude can run |
| UI | React + Vite | Most common setup, most examples |
| Storage | IndexedDB via Dexie | On-device, offline, can sync to a server later |
| Tests | Vitest | Fast, works with Vite |
| Hosting | Cloudflare Workers (static assets, free tier); build `npm run build`, deploy `npx wrangler deploy`, settings in `wrangler.jsonc` | Auto-deploys on push to `main`; preview builds for other branches |
| CI | GitHub Actions: typecheck + tests on every push and pull request | Catches mistakes automatically, even in diffs I don't read closely |
| Secrets | Small serverless function (later) | API keys never ship in client code |

**Data safety**
- **Protected storage:** every launch asks the browser not to clear the journal when space runs low (`navigator.storage.persist()`). iOS asks me nothing and decides by itself; opening from the home screen counts in favor. On my iPhone it said no (2026-12-30), and WebKit has an open bug report about it always saying no (271401), so a backup somewhere else is what protects the journal. The app keeps asking, since a later iOS may say yes. Even a yes doesn't cover deleting the app or its data.
- **Works offline (P2.12):** the phone keeps a copy of the app's own files and always opens from it. The app has to be opened once with internet, from the home-screen icon, to make the copy.
  - **A new version** downloads next to the running one, complete or not at all. Then Home shows a row, **"New version ready"** with **Reload**. Ignored, it starts once the app has been fully closed. The app never reloads by itself.
  - A row and not a toast, because a toast would push away "Saved · Undo". Home only, so never while I'm writing. It looks for a new version at launch and whenever the app comes back.
  - Built as our own small service worker (`offline/sw.js`) instead of `vite-plugin-pwa`: the app is a handful of files, and the plugin brings a long chain of packages. The build writes the file list. `npm run dev` has no service worker, because it would keep serving old code.
- **Settings → This device** shows both: "Works offline" and "Storage protected", with advice when one isn't true.
- **Automatic backup (P2.21), only while I'm the only user.** The app saves the export file to its own private Dropbox folder by itself.
  - **When:** 5 seconds after the last change, and when the app opens, comes back, goes to the background or gets internet again. Only if something changed since the last backup. No fixed schedule: iOS doesn't let a closed web app run, and a closed app has nothing new.
  - **How it knows:** it compares a fingerprint (hash) of all records with the last backup's, so no save can forget to report a change.
  - **Files:** one per day (`checkpoint-2026-12-30-a1b2.json`), replaced by later backups that day. The app never deletes one. The last four characters are made new at every connect, so a phone that lost its journal can't replace older files. An empty journal is never uploaded.
  - **Restore:** save the file from Dropbox to the phone, then Import.
  - **When it fails** it tries again by itself. Home shows a row once changes have waited 3 days, connected or not, or at once when Dropbox refuses the connection, because only I can fix that.
  - **Connecting:** Settings → Connect Dropbox opens Dropbox, which shows a code to paste back. The connection stays on the device, apart from the journal and never in the export file. Disconnect forgets it, with Undo.
  - **The switch:** `AUTO_BACKUP_ON` in `src/logic/autoBackupPolicy.ts`. Off, the build drops the whole feature. **Turn it off before anyone else uses the app.** Dev and PR previews save to `preview/`, apart from the real backups.
  - **To delete it for good:** the files named `autoBackup*`, `AutoBackup*` and `dropbox*` in `src/`, then whatever the typecheck reports.
- **Export and import ship in the first version.** Browser storage is not a backup, and a backup I can't restore isn't a backup.
- **Export** writes one JSON file containing every record of every type, including soft-deleted ones, plus a header: `schemaVersion`, `exportedAt`, app version.
  - File layout: `format: "checkpoint-export"` (so import can reject other JSON), `schemaVersion`, `exportedAt`, `appVersion`, then `tables` with one list per table. Records are stored exactly as in the database and sorted by id, so the same data always gives the same file. The Settings list is empty if no setting was ever changed (defaults live in code). Suggested file name: `checkpoint-<exportedAt with dashes for colons>.json`.
  - All tables are read in one read-only transaction, so the file is a consistent snapshot.
- **Import** reads that file, checks `schemaVersion`, migrates older versions forward, and refuses newer ones it doesn't understand. In v1 import replaces all data: it asks for confirmation and automatically exports the current data first. (Merging belongs with sync, later.)
  - Checks before writing anything: the format marker; exactly the fields each record type has, with valid values; timestamps in the exact `toISOString()` shape (times are compared as text); unique ids; every link points at a record in the file (deleted ones count); linked records agree; at most one open session; one live score per game + subcategory; one Settings record with the fixed id. It checks only rules the app itself enforces, so any real backup imports again. Problems are listed in plain words, at most 10.
  - Then every table is cleared and refilled in one read-write transaction: a failure part way leaves the old data. The confirm step and the automatic backup export happen in the Settings screen, before import is called.
  - **On screen:** a file that can't be imported is refused with the reasons. A good one opens a pop-up comparing it with this device (date, then games, sessions and notes, deleted ones left out). **Back up and replace** saves the backup first, and closing the share sheet replaces nothing. **Replace without a backup** appears only after the backup failed. With no records at all on the device, there's no backup and the button says Import.
  - Unsaved notes (drafts) aren't in the file and stay on the device through an import.
- **How a file is saved:** the share sheet ("Save to Files") on a phone, a download on a computer. In an iPhone home-screen app a download opens a preview with no way back.
- `schemaVersion` goes up whenever the stored data shape changes, in step with the Dexie version migration.
- **Round-trip test required:** export sample data, import it into an empty database, export again; the two files must match (except `exportedAt`). Also test importing a file from each older `schemaVersion`.

**Voice input**
- Use a large text field and the iPhone keyboard's built-in dictation. No Web Speech API in v1 (unreliable in home-screen PWAs).

**Architecture**
- App logic (rubric scoring, playtime estimation, lifecycle rules, current-game rule incl. pin, session auto-close and its overdue check (pass the current time in, so tests don't depend on the clock), finish-flow badges, export/import, data model) lives in plain TypeScript modules, separate from UI components. This logic must have unit tests.

**Continuous integration**
- A GitHub Actions workflow runs `npm ci`, the typecheck and all tests on every push and every pull request. A red check means don't merge or deploy until it's fixed.

## Integrations (later — sample data until then)

- **Game database** (e.g. IGDB): search by name to fill cover art, platforms, release dates. Commercial use may require an IGDB partnership and visible attribution; RAWG's terms are non-commercial only. Check licensing before building on either.
- **AI summary**: summarize log entries and find uncovered rubric categories. Costs money per call, so in a published app it is a per-user running cost (a natural paid-tier feature).
- **Discord (sharing)**: post finished games to Discord. First a Share button using the iOS share sheet (no server, works with any app); then an optional webhook auto-post on finish. The webhook URL lets anyone who has it post to that channel, so it is entered in Settings and stored on the device only, never in code, and left out of the export file. A published multi-user version would route posts through a serverless function or Discord's OAuth webhook flow. Showing Checkpoint in Discord's status (Rich Presence) is not possible from an iPhone web app.
- **Trophy sync**: Steam has an official Web API. PSN has only unofficial, reverse-engineered APIs that can break and carry account risk; acceptable for personal use only, never in a published app. Manual entry until decided.

## Open questions

New questions from using the prototype go here.

From the Figma mockup (2026-12-17); decide each when its task comes up:
- **Plan notes with checkboxes** (mark one done)? Needs a new field on log entries, so a Dexie version + export migration. Decide at P4a.7.
- **Platinum after finishing.** The app offers platinum once a tier is B or better, but by then the game has left "playing", and there is no way to go on with the same save. Decide at P4a.9.
- **Display font** for headings (mockup uses a geometric display face) vs. the system font. A web font must be bundled for offline use. Decide at P3.4.

**Decided** (kept here so the reasoning isn't lost)
- *New Entry without a session:* entries may have no session; saving one does not auto-start a session.
- *Rubric versioning:* scores keep the max points they were scored under; rescoring is offered, never automatic.
- *App name (2026-12-12):* **Checkpoint**. Short enough to fit under an iOS home-screen icon, and a gaming term for "save your progress," which is what a journal entry is.
- *Empty Home (2026-12-12):* top up-next game with "Start playing," or "Add a game" if the queue is empty. Home always offers the next useful action instead of a blank dashboard.
- *Save feedback (2026-12-12):* "Saved to [game]" toast with Undo, plus an instant dashboard update. Names the game so a save to the wrong game is caught right away; purple pulse is optional polish.
- *Finish flow (2026-12-12; order and badges changed 2026-12-22, see UX review below):* guided review → score → tier, each skippable, with "Needs …" badges. Guides me while the game is fresh, but never blocks finishing, and the badges keep skipped steps from being forgotten.
- *Current game pin (2026-12-12, provisional):* manual pin by long-press or pin icon; lasts until the game is finished or another is pinned; overrides latest activity. Handles juggling several "playing" games; isolated so it can be replaced after real use.
- *Session auto-close (2026-12-12):* default max 4 hours (was 6), "Are you still playing?" at the max, auto-close at start + max + 10 min with no answer, checked lazily on app open. 4 hours is closer to a real session; the timeout end time replaces the last-activity rule because sparse entries under-count; no push because it needs a server.
- *Record types (2026-12-15):* ISO 8601 UTC string timestamps; partial release dates; up-next order as a number on Game (over a linked list, which is fragile on disk and in sync, or a queue array, which duplicates stage); a **Playthrough** record between Game and its sessions and clock readings, so replays, restarts and platform changes don't break playtime; a fixed Settings ID for sync. Reasoning: the "Stress test: Checkpoint record types" doc, and this section.
- *Data layer (2026-12-15):* link checks and cascade soft delete as in Data model. Deleting a session doesn't delete its notes, because deleting a mistaken session shouldn't throw notes away. What deleting a rubric subcategory does to its scores is left to P4b.1.
- *Current-game activity (2026-12-15):* activity includes playthrough start and clock readings, not just sessions and entries, as in the Current game rule. Without playthrough start, "Start playing" would not make a game current while an older playing game has notes. Ties break on game ID.
- *Settings defaults (2026-12-15):* defaults live in code (`src/logic/settings.ts`) and are not written until a setting is changed, so a later change to a default reaches everyone who never changed that setting. The first save stores the whole record, so the other settings are fixed at their defaults from then on.
- *Playtime (2026-12-15):* playtime = latest clock reading + recorded session time after it, not the reading alone. Skipping the end reading is common, and without this playtime would look stale and a sessions-only run would show 0. The same number prefills the session-start reading, replacing "last reading + real time elapsed", which would add days of not playing.
- *Home-screen app shell (2026-12-15):* manifest `display: standalone`, near-black `#0b0b12` background/theme color. Icon is a placeholder purple "C"; sources in `public/icons/*.svg`.
- *App shell and theme (2026-12-17, P2.1):* iOS status bar style changed from `black` to `black-translucent` with `viewport-fit=cover`: the app draws under the clock area, and the shell pads every screen by `env(safe-area-inset-*)` once (re-add the home-screen icon after a change; iOS reads it at install). Screens are addressed by hash (`#/`, `#/entry`, `#/settings`) with a small router of our own (`src/logic/routes.ts`): no dependency, and the static host needs no fallback rule. Unknown addresses show Home. Theme colors, type and spacing are CSS variables in `src/ui/theme.css`; a test fails if any color there outside `--error*` is red, orange or yellow. Font is the system font (SF Pro on iPhone).
- *Live data and sample data (2026-12-17, P2.2):* Screens read through `useLiveData(query, deps)` (`src/ui`), built on `watch()` in `src/data` (Dexie `liveQuery`), so any write re-renders the screens that read it and UI still never imports Dexie. One app database: `getAppData()` in `src/data`. Sample data is seeded on start in `npm run dev` and in Cloudflare builds of PR branches (previews), never in builds of main or local production builds: `shouldSeedSampleData` (`src/logic`) reads Cloudflare's `WORKERS_CI_BRANCH` at build time and `vite.config.ts` bakes the answer in, so the real app's bundle doesn't contain the sample set. Previews are separate sites to the browser, so their storage never mixes with the real app's.
- *Home dashboard (2026-12-17, P2.3):* `homeDashboard(records, now)` in `src/logic` builds the card from `currentGameId` and `gamePlaytime`, so Home can't disagree with other screens. Next-session note = newest entry of that type; "Last entry" = newest entry that isn't that note, so one entry never shows twice (Cole OK'd). Missing data (cover art, trophy %, entries) hides its row; no cover shows a tile with the title's first letter. Playtime shows as "8h 25m" (rounded to whole minutes). Untracked playtime stays on Game Detail. The card updates when any record changes, and once a minute while a session is open (P2.9).
- *Home empty state (2026-12-17, P2.4):* `homeEmptyState(games)` picks the top up-next game: lowest `upNextPosition` (as a number), a game with no position last, ties → lower id, deleted skipped; none = "Add a game". "Start playing" = `repos.games.startPlaying(id)`, one transaction: stage → playing, its queue position cleared (other games keep theirs; only order matters), and a playthrough opened now (no platform yet) if none is open, which makes it current at once. Allowed from watchlist, backlog and up next; already playing is refused. Finished and dropped were refused too until P4a.1 (Lifecycle rules). Cole OK'd.
- *Session lifecycle (2026-12-16):* the "Yes, still playing" tap is stored as `stillPlayingAt` on Session (schema v2), since keeping it only in memory would let a later app open auto-close a session I had just confirmed. Next prompt = (last Yes, else start) + max; auto-close end = that + 10 min. A session ended after its deadline gets the auto-close end time, not `now`, so a forgotten session doesn't count the hours I wasn't playing. Yes after the deadline is refused.
- *Discord (2026-12-15):* sharing first (share sheet, then optional webhook); anything that reads from Discord waits for sync. Sending to Discord works straight from the phone; receiving needs something awake while the phone sleeps, which is a server. Reasoning: the "Discord integration for Checkpoint" doc.
- *Export format (2026-12-16, P1.9):* records sorted by id and settings exported as stored, not with defaults filled in (store facts only). The export `schemaVersion` is its own constant in `src/logic` (logic can't import from data); a test fails if it drifts from the Dexie version. Cole approved.
- *Import (2026-12-16, P1.10):* all-or-nothing; validation covers field types and the data layer's cross-record rules, nothing stricter. Migrations mirror the Dexie upgrades (v1 → v2 adds `stillPlayingAt: null`). Cole approved.
- *Figma design (2026-12-17):* Cole's mockup is the visual target for unbuilt screens (P2.5 on, Phase 4a), and restyling built Home is P3.4/P3.5 rather than now, since Home gets retuned after real use (P2.13) anyway. Not copied: the name "Vantage", AI boxes before AI exists, the mic button (no Web Speech API), dropping the save toast. Cole chose this.
- *Quick-action row (2026-12-17, P2.5):* `quickActions(input, now)` decides the buttons. Session button: **End** while a session is open and not past its auto-close deadline (even one on another game than the current one, or with no current game; several open → latest started); else **Start** on the current game's open playthrough (one tap, P2.16); greyed with "Pick a game first" (no current game) or "No open playthrough". New Entry is greyed with "Pick a game first" when no game is current, since saving needs one. Achievements always opens its screen (stub until P4c.1, `#/achievements`). All three buttons stay on the empty Home, greyed rather than hidden. Cole OK'd.
- *Log Entry screen (2026-12-20, P2.6):* the screen reads the current game once when it opens and saves to that game, so the "Saved to [game]" toast always names the game it showed. Type chips start with none picked; tapping the picked one clears it. Save is greyed until the text has a visible character. Save goes back to Home (no staying for another note); the toast shows at the top of the screen (over the title bar, like an iOS banner; Cole's choice) with Undo for 5 seconds, via an app-level toast so it survives the screen change. Back drops the draft. No current game: "Pick a game first" with a link to Home. Cole OK'd.
- *Edit Entry screen (2026-12-21, P2.7):* tapping "Next time" or "Last entry" on Home opens that entry's own screen (address `#/entry/<id>`, so a reload stays on it): the New Entry form filled in, plus a session picker (this game's sessions newest first, or "No session"). Save is greyed until something changed, then goes Home with "Changes saved" (no Undo; edit again instead). Delete has no "Are you sure?": it goes Home with "Entry deleted" and Undo for 5 seconds. Editing never changes the entry's own time, so an old note doesn't become the newest. Back drops unsaved edits. Older entries become reachable with the Game Detail timeline (P4a.7), which opens the same screen. Cole OK'd.
- *Fixed quick-action bar (2026-12-21, P2.14):* Home's three buttons stay at the bottom of the screen, on a solid background, while the page scrolls, so they're always in reach. Built as an optional bottom-bar slot in the app shell using `position: sticky`: it keeps its own space, so it never hides the end of the content and no height is hard-coded. If P4a.2 adds a tab bar, it can go in the same slot below the buttons. Cost: about a fifth of the screen height; shrink the row if it feels cramped. Cole OK'd.
- *Only the middle scrolls (2027-01-01, P2.23; replaces the sticky bar of P2.14):* the iPhone stretches a scrolled page past its end and springs it back, and the sticky bar moved with it. On screens with a bottom bar (Home, Library) the shell is now exactly as tall as the screen, and only the part between the title and the bar scrolls; the title stays put too. The content is always 1px taller than its box, because iOS doesn't bounce what can't scroll. Tried first: turning the bounce off everywhere. Cole missed it: it's a fidget, and a dead stop feels wrong. Screens without a bar still scroll the whole page, because nothing there moves that shouldn't, and iOS handles a form with the keyboard open best that way. `pageScroller()` says what scrolls on the screen showing now. Cost: in the Library, tapping the iPhone's clock may no longer jump to the top.
- *Start session clock prompt (2026-12-21, P2.8; replaced by P2.16):* Start session on Home opens its own screen (`#/start-session`); nothing is saved until **Start session** is tapped there, and that tap is the session's start time. Reason: a stray tap on Home records nothing; the cost is the few seconds spent on the prompt. Hours and minutes are separate boxes because the iPhone number pad has no ":"; − / + move one minute. A clock lower than the last reading is allowed, with a note (older save). The session and its reading are saved together or not at all, with the same timestamp, so playtime after the reading is exact. A forgotten session past its auto-close deadline counts only up to its auto-close end time in the estimate, since starting ends it there. Left out of the mockup: recent sessions (P4a.6 has them) and the "About estimates" box; its "elapsed real time" text contradicts the estimate rule. Home still offers End while any session is open, so starting for another game directly is only a data-layer path for now. Cole OK'd.
- *Quick start (2026-12-21, P2.8; replaced by P2.16):* holding Start session on Home for half a second starts a session at once, with no clock reading, and shows "Session started" with Undo. It replaces the prompt's "Skip the reading and start" button, whose label was unclear. The estimate is not saved as a reading, because nobody checked it; playtime still adds the session's own time. Long press rather than double press, because a double press would make every normal tap wait to see if a second is coming. iOS web apps have no built-in long press, so `useLongPress` is a timer; it swallows the click that follows a hold, which would otherwise hit the End button now in the same place. Holding is invisible, so the button says "Hold to quick start". Cole's idea; the half second, Undo and hint are defaults he can change.
- *End session clock prompt (2026-12-22, P2.9; replaced by P2.16):* End session on Home opens its own screen (`#/end-session`), the same clock form as Start. The end time is fixed when that screen opens and shown on it ("Ends at 9:42 PM · 42m session"), because that's when I stopped playing: an interruption before confirming doesn't add minutes, and the prefilled estimate counts up to the same moment. Back saves nothing and the session keeps running; opening End again takes a new time. End time and reading save together or not at all, with the same timestamp, so none of the session counts on top of the reading. Holding End ends at once with no reading, with Undo (reopens it), mirroring quick start. On-screen text says "clock time", not "reading". Cole OK'd.
- *"Still playing?" and auto-close pop-ups (2026-12-22, P2.10):* both are pop-ups over whatever screen is showing; the screen stays as it was underneath, so a half-typed note survives. They have no close button because each can be answered with one tap. The first version asked for the end time; after trying it, Cole changed it to the in-game clock or how long I played, because the end time is the hardest thing to remember. The boxes start empty, because an estimate would include hours I may not have played. The auto-closed flag now means "this end time hasn't been checked" (auto-close, or No to "Are you still playing?"): the pop-up keeps coming back, even after iOS kills the app, until I answer, which clears the flag. No schema change; the cost is that a checked session no longer shows it was auto-closed. No pop-ups or auto-close on the End session screen, where I'm already ending it.
- *"Session live" strip (2026-12-22, P2.9):* kept, above the buttons in Home's bottom bar, counting whole minutes rather than the mockup's seconds: a forgotten session is easy to spot without a number that never stops moving, and Home redraws once a minute. Home's playtime moves with it. The redraw is timed from the session's start, and also runs when the app returns from the background (iOS pauses timers there). Cole chose minutes.
- *Games with no ending (2026-12-30, P4a.1):* a stage **On break** plus an **Endless** flag. The flag says what kind of game it is, the stage says where it is now; the flag alone would still leave a stopped game with nowhere to go. Cole chose both. He also wanted to tell endless games he might pick up again from ones he's over (Mobile Legends), so the dropped stage reads **Retired** on an endless game. Not a third stage: it would behave exactly like dropped. Endless games can't be finished, because that would record an ending that didn't happen.
- *Tab bar and Library menu (2026-12-31, P4a.2):* two tabs now, Home and Library, and only on those screens: on a writing screen tabs would take room from the note and invite a wrong tap. The cost is a strip of Home's height. A game's moves are in a menu that slides up, not the mockup's dropdown on each row: there is room for Endless and the pin as well, and it lists only the moves the rules allow. When Game Detail exists, a tap can open that instead (it does since P4a.5). Cole OK'd.
- *Game Detail replaces the Library menu (2027-01-01, P4a.5):* one place for a game's stage, Endless and pin instead of two. The cost: changing a stage from the Library takes one more tap. End date, tier and review are shown read-only ahead of P4a.10, because most of my games come from the old tracker and their page would be nearly empty without them. Cole OK'd.
- *Platform on the game too (2026-12-31, P4a.4):* it was only on the playthrough, and a game in the backlog has none, so "PS5" had nowhere to go and Start playing left it empty. The game now holds the plan and the playthrough the fact; changing the plan never rewrites a run. The Library shows the played one first. Ruled out: opening a playthrough at adding, which would say I'd started. Existing games have no plan filled in, because guessing it from old runs would store something I didn't enter. Cole OK'd.
- *Past games (2026-12-21, built 2027-01-01 as P4a.11):* saved as a normal Game plus one ended Playthrough, so Library, Rankings and playtime need no special case.
  - *Stored:* `startedAt` may be empty (not known), `endedOn` holds a rough end date, and `outcome` alone decides whether a run is over. Before, an empty end time meant "ongoing", which can't say "finished some time in 2019".
  - *Hours* are stored as one manual clock reading with no session, so total playtime follows the existing rule. It's dated when I typed it.
  - *Recognising one:* the run has no exact end, or ended before its record was created. The first design went by a missing start time, but the games from my tracker have one. No flag is stored.
  - *Ruled out:* made-up exact dates (no schema change, but stores things that aren't true), and a finished date on Game (breaks when the game is replayed).
  - Cole OK'd.
- *UX review (2026-12-22):* the built app felt clunky because it did what I had described, one form at a time. Sixteen agents reviewed it from different angles and I went through the result section by section. Approved: Approved UX changes (section 7) and the new finish flow. These replace parts of the P2.6 to P2.10 decisions above once built: Back dropping the draft, Save at the bottom, the clock prompt before Start, hold to quick start/end, and "Not sure" keeping the guessed end time.
  - *Save next to Clear:* Clear already takes the box's bottom row, so Save adds no height there and the row looks balanced. Top right was ruled out because the toast's Undo appears in the same place, so a double tap would delete the note.
  - *Stop screen kept:* I considered staying on Home after End, with the extras behind a strip, and chose the screen.
  - *Drafts (2026-12-23, P2.15):* kept in `localStorage`, not the database. Its writes finish before the next line of code runs, so iOS closing the app can't cut one off, and drafts need no schema or export change. The cost: a backup doesn't include an unfinished note. If the phone's storage is full or blocked, the form says so. Dating a note by its start keeps a late save out of the wrong session. After Save or Clear, the app closes the keyboard and waits 50 ms before reading the box, because dictation can deliver its last words after the tap.
  - *One-tap Start and End (2026-12-23, P2.16):* the tap saves, and Undo covers a slip, so nothing needs a hold or a confirmation. A second tap within 0.4 s is ignored, because End appears where Start was. The screens after them carry the session's id in their address (`#/start/<id>`, `#/stop/<id>`), so a reload stays on them. What's typed on the stop screen is a draft like a new note's, one per session. Undo after Done exists because a clock time can't be edited until P4a.6. Reopened later, the stop screen still goes by what was known when the session ended. Cole OK'd.
  - *Forgotten sessions can wait (2026-12-28, P2.17, provisional):* one end-state field replaces the auto-closed flag, because a yes/no flag can't hold four states, and more flags would allow combinations that make no sense (put off and untimed at once). A 0-minute session was ruled out: it stores something untrue. A guess adds no playtime even before I answer, so the total never jumps down when I tap Not sure. Schema and export version 3: an unchecked session still waits after the upgrade. After an answer, taps are ignored for 0.4 s, because the next question can come up in the same place. Cole OK'd.
- *Notes on Home (2026-12-28, P2.18):* replaces "Next time" and "Last entry" (P2.3). Done stores when, in its own field, rather than changing the note's type: it really was a next step, and that would be lost. Schema and export version 4. The same field could serve plan-note checkboxes (Open questions). Done hides older next steps too, because they are older still. Ages count calendar days, so last night is "yesterday". The cover keeps its size but fades under the title, so it takes about half the room (Cole's idea); the fade is strong enough to read the text on a white cover. Cole OK'd.
- *Settings screen (2026-12-29, P2.11):* the limit is a list, not − / + buttons, so stepping past a short limit can't close a running session. The share sheet replaces downloads on the phone because of WebKit bugs 290847 and 236943. Backing up is part of the replace button instead of a separate step, so it can't be forgotten. A download can't report whether it was kept, so on a computer it counts as saved. Cole OK'd.
- *Automatic backup (2026-12-30, P2.21):* Cole wanted backups solved, not a reminder, and only for himself. "Dev mode" is a switch in the code, on in the real app: a development-only build would never see the real journal. Dropbox, because it is the only one checked that keeps a web app signed in without a server: OneDrive asks to sign in again every 24 hours, Google Drive needs a tap to renew. A server function was the fallback; not needed. A pasted code instead of a redirect, because a redirect from a home-screen app could land in Safari, which has its own empty copy of Checkpoint. One file per day instead of one per change keeps the folder readable; the price is that a mistake and its fix on the same day share a file.
- *Clock times are checked (2026-12-28, P2.20):* typing 0:30 after 8:25 in the forgotten-session pop-up was saved and dropped the playtime to 30m. Each screen had its own version of the check, and none was enforced. Now one rule and one way in, like a C# property with a private setter. Not a clock class with a validating setter: the check needs the earlier clock times, and the database stores plain records. The confirmation isn't stored, because nothing reads it.
  - *Both logging styles:* some games suit a timer and some don't. No separate "sessions off", since "Only when I stop" never nags.
  - *Two ways to log, built (2026-12-29, P2.19):* a game stores `null` for "same as Settings", so changing the setting reaches it, like the other defaults. Copying the setting into each new game was the first idea, but it would leave the games I already have behind. Schema and export version 5. A made-up session for a clock time was ruled out: it stores a start nobody knows. The cost: such games have no session count, and their play will show as estimated untracked (P4a.5 should hide that for them). Whether a game has a clock isn't stored: it follows from having a clock time. Cole OK'd.
  - *Once a week (2027-01-01, P2.22):* Cole plays in scraps of about 7 minutes between the kids' needs, where starting and stopping a session isn't worth it; the week's total is as useful to him as each day's. A third choice, not a change to "Only when I stop": that one promises never to remind me, and logs one game at a time. Both older ways stay. The reminder is a row on Home, because a push needs a server. Clock times get their own source, `weekly`, so the week is counted from check-in to check-in even if I type a clock time in between. Schema and export version 8. The app can't tell a new game from an old save that was already at 30 hours, so it asks (added the same day, Cole's yes); 0:00 at the start is a true clock time, so nothing else needed to change. Cole OK'd.
  - *Not taken for now:* moving Add Game earlier, replacing the pin with a game switcher, and replacing Home's Achievements button. I'm only testing PRs so far, not using the app for real.
- *Sessions and clock times on the game's page (2027-01-01, P4a.6):* one list, not two, because a session and its clock times describe the same evening. A session opens its own page instead of having two things to tap in one row. Typed numbers aren't kept as a draft when I leave: it's one clock time, quickly typed again. Deleting a session was added at Cole's request, for one started by mistake. Editing its start and end isn't there: a wrong length matters only until the next clock time. Cole OK'd.
- *Log entry attaching (2026-12-16, P1.8):* an open session on another game is never attached (it would credit the note to the wrong game's session); a session past its auto-close deadline is treated as closed (it's about to end before the note's time). Cole approved.
- **Game database licensing:** confirm IGDB's current commercial-use terms (partnership, attribution) before relying on it.

## Future direction (not in v1)

Long-term goal: publish the app with a **free tier and a paid tier**, including **social features**. Nothing here gets built until the personal version has proven useful. It is recorded so early decisions don't block it.

**Already designed for**
- Record rules in the Data model (UUIDs, timestamps, soft deletes, one data-access layer) allow server sync and multiple users.
- App logic separate from UI allows a native app later if needed.

**Deferred until then**
- Accounts and sign-in, a server database and sync, payments, social features, moderation tools.
- **Discord, reading from it** (needs a server, so it comes with sync): a notes bot (`/note` slash command handled by a Cloudflare Worker, saved to an inbox the app pulls and imports on open), and auto-starting sessions from Discord's "Playing" status (needs a bot with the Presence intent holding an always-on gateway connection, plus sync or push to reach the phone; Discord sees PC games and linked PS4/PS5, not Switch).
- **Push notifications**, added together with sync (both need a server). First use: a real "Are you still playing?" notification when a session reaches the max, instead of the lazy check on app open.

**When this phase starts, research first:** App Store rules for wrapped web apps (Guideline 4.2), user-generated content and moderation (1.2), in-app account deletion (5.1.1(v)), privacy policy and payment rules; commercial licensing for game data and cover art; and per-user AI costs, which shape what is free vs. paid. The pre-revision spec in `archive/` has fuller notes.

## Development cycle

Each stage is a checkpoint before investing further.

1. **Spec** — this file. ✅
2. **Clickable prototype** — Home, Log Entry (incl. edit/delete) and sessions, with sample data. Repo, CI check and JSON export/import set up from the start.
3. **Iterate visually** — use it, react, adjust. New open questions get decided here; revisit the provisional current-game pin and the 4-hour session max.
4. **Add features one at a time**, in the order PLAN.md lists them (Library + Game Detail + Review comes before stage 3's polish; why: PLAN.md, Phase 4a):
   1. Library + Game Detail + Review
   2. Rubric Editor + scoring + tiers + Rankings
   3. Achievements + completion candidates + Release Tracker
5. **Make it real** — real storage hardening, AI summary, game database lookup, maybe trophy sync.

## Per-feature workflow

1. Plan first; approve the approach before code is written.
2. Build one slice, test first (see CLAUDE.md, Working rules).
3. Check: typecheck and tests pass locally; screenshot the result.
4. Fresh-eyes review of the diff.
5. Read the diff, commit, push; confirm the GitHub check is green. Clear context before the next unrelated task.

## Sample data

Current game: Final Fantasy VII (original). Others spread across stages: Nine Sols, Baldur's Gate 3, Slice & Dice, Factorio. Include sample sessions, clock readings (one with no session), log entries (one with no session), a rubric with 3–4 categories, and rubric scores for at least one finished game.

Built (P1.11) as `seedSampleData(db, { now })` in `src/data`: FF7 playing and current (open PS5 playthrough, 3 sessions, a manual clock reading and a note with no session, a next-session note); Nine Sols finished (one finished playthrough, review, tier A, scores in all 8 subcategories); Factorio dropped (one dropped playthrough); Baldur's Gate 3 up next #1 (a note with no playthrough); Slice & Dice in the backlog. Rubric: Story, Gameplay, Presentation, Sound, 2 subcategories each. Times count back from `now`. It seeds only a completely empty database (any record, deleted or settings, blocks it), in one transaction, and the app calls it on start only in dev and in PR preview builds (P2.2), never in the real app.

Variants (P2.4), so every Home state can be checked on the phone: in dev and PR previews, Settings has Sample data buttons **Full**, **No current game** (FF7 soft-deleted, so Baldur's Gate 3 is offered up next) and **Nothing queued** (BG3 soft-deleted too, so Home offers "Add a game"). Each wipes that preview's data and reseeds (`resetSampleData`). The real app's build drops the buttons and the function.
