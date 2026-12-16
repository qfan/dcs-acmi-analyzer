# BVR Drills (working title): a series of short skill trainers

A companion to the BVR Trainer ([GAME_PLAN.md](GAME_PLAN.md)). The Trainer teaches the *shape* of a
BVR fight in one long, simulated engagement. The Drills teach the small, procedural pieces that have to
become automatic, and that a player gets only once or twice a week in a real DCS fight: turning a
radio call into a spot on the scope, sorting a group without talking, naming a picture, knowing what
comes next on the timeline.

Each drill is a 1–3 minute set of quick items. No flight model, no missiles: a generated situation,
F/A-18C-style displays, one answer, instant feedback, repeat. The value is the number of repetitions.

Written 2026-12-15 on branch `game`; revised the same day with the decisions in §0. In the app, rules
from the source briefs are written in our own words; slides and figures are not copied in.

---

## 0. Decisions (2026-12-15)

| Topic | Decision |
|---|---|
| **Sources** | When they disagree, trust them in this order: (1) vTF-77 AIC Type 1/2/3 briefs, (2) the "Beyond Visual Range Combat" deck (F-14 timeline), (3) the MQT II BVR brief (PDF). A source that is silent on an item doesn't count; take the next one. Defaults in §2.3. |
| **SOP numbers** | All adjustable in a settings dialog, saved in `localStorage` (survives hard refresh), with reset-to-default and JSON export/import. |
| **Bearings** | Everything is magnetic: calls, headings, displays, the bullseye readouts. No magnetic variation is modelled; the drills never convert between true and magnetic. |
| **Displays** | F/A-18C layout. **Right DDI: radar attack format (B-scope). AMPCD (bottom centre): SA page.** Left DDI: drill status and answer buttons. Symbols reasonably match DCS's F/A-18C (§2.2). The radar skills carry over to the F-16 and F-15, whose radar logic is similar; their map pages differ and can come later as cockpit profiles (§6). |
| **Time and motion** | The drills run on their own light world, not the Trainer's engine, but fly jets with the Trainer's point-mass model (`stepJet`). Time mode is a difficulty setting, from **frozen** (entry level) to **full real time** (§2.5). |
| **Callsigns** | Own flight, AIC and bullseye name are player settings, read by the browser TTS, with a "spoken as" field for awkward names. Defaults are neutral. |
| **Radar** | Simulate the azimuth scan, the bar pattern and the elevation coverage (the parts that decide whether the called group is on your scope). Nothing else: no detection probability, PRF, jamming, notch or track quality. |
| **Difficulty** | Selectable per drill: elevation coverage on/off (off: every contact in azimuth and range shows), datalink on/off (on: wingman/AWACS tracks show on the SA page, and on the radar as off-board tracks, even where your own radar isn't looking), subtitles, timers, SA-page cursor bullseye readout, and the drill's own ladder. |
| **Subtitles** | Off by default. New players can turn them on. |
| **Voice** | Browser TTS for now, behind a voice-provider interface designed so pre-recorded clips or a cloud speech API can replace it without touching the drills (§5). |
| **Aircraft** | F/A-18C only at first. Displays and SOP live behind interfaces so an F-14 version (TID, DDD, RIO sort procedures) can be added later (§6). |

---

## 1. The mini skills

Grouped by how they show up in a fight. ★ marks the ones named as hardest; they come first.

### A. Hearing the controller ("where is that on my scope?")

| # | Skill | What makes it hard in DCS | Source |
|---|---|---|---|
| A1 ★ | **Bullseye call → spot on the SA page.** "Bullseye 210, 26, 30 thousand, track north." | Bullseye is not where you are; the SA page is ownship-centred and heading-up, so the bulls is off to one side and the call has to be rotated and offset in your head, or found by slewing the cursor until its bullseye readout matches. | AIC Type 1/2 |
| A2 ★ | **BRAA call → spot on the radar.** "BRAA 177, 28, 22 thousand, hot." | Bearing is from you, but the B-scope shows azimuth off your nose, so you subtract your heading. And the group is only on the scope if your scan covers its azimuth *and altitude*. | AIC Type 1, BVR deck |
| A3 | **Aspect and track.** Hot / flank / beam / drag from a BRAA call; track direction (8 points) in a picture; target aspect from the radar's aspect vector. | The same group is "hot" to one flight and "flank" to another; picture calls use track, not aspect. | AIC Type 1/2, BVR deck |
| A4 ★ | **Picture parsing (Type 2).** "3 groups. Lead group bullseye …, trail group …, south group …, heavy, 4 contacts, fast." | Several groups arrive in one breath; you must hold count, names, altitudes and fill-ins long enough to place them. | AIC Type 2 |
| A5 | **Traditional labels (Type 3).** Wall, ladder, vic, champagne, box, lead-trail, azimuth/range echelon; wide/deep/separation; anchored group; opening/closing, weighted; leading edge and waves. | Only one group gets full bullseye data; the rest are implied by the shape and its dimensions. | AIC Type 3 |
| A6 | **Targeting priority.** From a picture, which group do *we* target: closest, hottest, highest, known threat. | Has to be decided before the next call starts. | BVR deck |
| A7 | **Brevity vocabulary** per control type (Type 1 list, Type 2 additions, Type 3 recap). | Many words, rarely heard; some are directive, some informative. | AIC Type 1/2/3, MQT |

### B. Talking to the controller and the flight

| # | Skill | Source |
|---|---|---|
| B1 | **Making correct calls**: check-in ("bullseye 280, 64, angels 28, CAP, type 1"), "contact BRAA … declare", meld, spiked, clean, bogey dope, targeted, fox/crank, timeout, state. Number grouping (bearing digit by digit, range as one number, altitude + "thousand"). | AIC Type 1/3, BVR deck, MQT |
| B2 | **Correlation**: the controller's call vs what your radar shows. Is the contact the called group (within tolerance), a different group, or are you clean? | BVR deck, MQT |

### C. Section mechanics on the radar

| # | Skill | Source |
|---|---|---|
| C1 ★ | **Default sort contract.** Lead takes left / lead / high, wing takes right / trail / low, azimuth first, no comms if the assumptions hold. Range sort when contacts are not azimuth-sortable (lead is directive), altitude when neither works. Single contact ("single only": wing shoots, lead holds), strength 3 (employment tree), strength disagreement ("he who sees 2 shoots 2"). | BVR deck, MQT |
| C2 | **Meld scan volume**: from a meld BRAA and your own altitude, put the cursor at the called range and set the elevation so the called altitude is bracketed. | MQT (Hornet mechanics), BVR deck |
| C3 | **Crank direction**: away from untargeted groups, then shortest direction, to ~50° ATA without gimballing. | BVR deck, MQT |

### D. Timeline and decisions

| # | Skill | Source |
|---|---|---|
| D1 | **Timeline ladder**: commit, targeted, tactical, meld, sort, employ/crank, decision, NLT defend; the call for each. | BVR deck, AIC Type 2 (TAC/threat ranges), MQT |
| D2 | **Winning or losing → banzai, skate or abort**, including the range to the next group. | BVR deck, MQT |
| D3 | **Closure arithmetic**: at ~1,200 kt Vc you close 20 nm a minute (30 s per 10 nm), so "how long until meld?" | BVR deck |

**Left out on purpose:** formations, notch/drag/reattack flying, missile kinematics. The BVR Trainer
already covers these, or they need a flight model.

---

## 2. Design principles

### 2.1 How a drill feels

1. **Seconds per item, minutes per set.** One item takes 3–15 s; a set is 10 items or 90 s. A
   "daily five" mixes the weakest skills.
2. **Hear it, don't read it.** Calls are spoken; subtitles are off by default. "Say again" is one free
   repeat, then costs points. The call's text always shows *after* the answer, next to the result.
3. **Answer by doing.** Slew the cursor and designate (click or keys), set the radar's azimuth, bars
   and elevation, pick from 2–4 big buttons, or build a call from chips. Typing only where it is the
   skill (B1). Full keyboard play, with HOTAS-like keys for the cursor and antenna elevation.
4. **Score accuracy *and* time,** and show both against personal bests. The answer timer starts when
   the voice finishes. After each item, overlay the truth on your answer (the "miss vector") with a
   one-line reason ("bearing is FROM bullseye, not from you").
5. **Adaptive repetition.** Track errors per skill and per sub-case (SW-quadrant bearings, range
   sorts, champagne vs vic…) and weight the next items toward them (a Leitner box in `localStorage`).
6. **Generated, seeded, checked.** Every situation comes from a seeded generator (reuse
   `src/game/sim/rng.ts`), so a set can be replayed or shared by seed. The rule functions that *grade*
   (sort contract, label classifier, aspect) are unit-tested against hand-made cases.

### 2.2 Displays (F/A-18C)

The screen is a stylised cockpit panel: three displays, no instrument panel art. Symbols, their
positions and their behaviour should reasonably match DCS's F/A-18C, so that what the eye learns here
is what it looks for in the jet; the drawing is clean vector graphics, not a pixel copy. Phase 0
starts with a symbol checklist (below) checked against DCS screenshots and the DCS Hornet manual,
and anything we can't confirm is marked as a guess until it is.

- **Right DDI: radar attack format (B-scope).**
  - Azimuth ±70° across, range down the side; range scale 10/20/40/80/160 nm.
  - Scan: azimuth width (±10/20/30/60°) and centre, bars (1/2/4/6), elevation caret on the left; the
    B-sweep line moves across the scan so the player sees when a contact can next be painted.
  - Contacts: raw hits (bricks) in RWS; TWS trackfiles with aspect vector and altitude numerals; L&S
    star and DT2 diamond; off-board (datalink) tracks drawn differently from own-radar tracks.
  - Cursor (TDC) with the **upper and lower altitude coverage at the cursor's range**, the Hornet's
    own aid for bracketing a called altitude.
- **AMPCD: SA page.**
  - Ownship-centred, heading-up, range rings; bullseye symbol; ownship's bullseye bearing/range in
    the corner.
  - Radar scan wedge drawn on the map, so where the radar is looking is visible.
  - Datalink tracks, when datalink is on.
  - **Cursor with its bullseye bearing/range readout** (toggle). This is the practical way to find a
    bullseye call in the jet: slew until the readout matches. The drill trains both that and the
    mental shortcut, and times them.
- **Left DDI:** drill prompt, answer chips and results. (Later, an F-14 profile swaps all three; §6.)

**Symbol checklist to confirm against DCS in Phase 0:** attack format: range scale and its
increase/decrease arrows, azimuth and bar readouts, elevation caret and scale, B-sweep, TDC cursor
and its altitude-coverage numbers, RWS bricks, TWS trackfiles (shape, aspect vector, altitude
numerals, ranking), L&S star, DT2 diamond, memory (MEM) tracks, off-board/datalink tracks and how
hostile, unknown and friendly differ. SA page: ownship symbol, compass rose, range rings and scale,
bullseye symbol, ownship bullseye readout, cursor and its bullseye readout, radar scan coverage lines,
MIDS/PPLI symbols by declaration, L&S/DT2 marks. Kept out: anything that doesn't change what the
drill asks (weapon cues, steering, HUD, menus).

### 2.3 Radar model (only what the drills need)

- **Azimuth:** a contact can be painted only when the B-sweep passes it within the scan width.
- **Elevation:** the bars stack the beam in elevation around the caret. A contact is in coverage if
  its elevation angle from ownship, `atan((alt − ownAlt) / range)` with a flat-earth correction left
  out, falls inside the stacked bars. The cursor's altitude-coverage numbers come from the same sum.
- **Range:** one detection range per profile (e.g. 80 nm for a fighter-sized target); no probability.
- **Timing:** frame time = bars × azimuth width / scan rate, so a wide 6-bar scan updates slowly,
  which is exactly the trade the meld procedure teaches.
- **Track memory:** TWS keeps a track for a few frames after the last paint, then drops it.
- **Datalink:** when on, tracks from the wingman and AWACS show on the SA page and as off-board
  tracks on the radar, whatever your scan covers. The wingman's own designation is shown, which is
  what makes the "he who sees 2" sort cases readable.

Difficulty switches act on this model: **elevation coverage off** shows every contact in azimuth and
range (no antenna work), **azimuth limits off** shows the whole ±70°, **instant scan** skips the
sweep timing.

### 2.5 Time and motion

**Decision: a light drill world, not the BVR Trainer's engine.** The Trainer's `World` carries
missiles, RWR, NPC doctrine, end-of-fight rules and a worker, none of which a drill needs, and its
NPCs fly to *win*, while a drill needs groups that fly what the item needs (hold track, turn to a
new track, climb, split, crank, drag). So the drills get their own small world, but reuse:

- `src/game/sim/aircraft.ts` `stepJet` (point mass, turn rates, climbs; it depends only on
  `atmosphere.ts`, `params.ts` and `vec.ts`), so turns and climbs look like the Trainer's and DCS's;
- `atmosphere.ts`, `vec.ts`, `rng.ts`.

Each group gets a short **script** from the generator ("hold 090 for 40 s, then turn to 060 and
climb to 30k"); ownship flies an autopilot (heading and altitude hold, or a crank/drag heading in
drills that ask for one). Steps are 10 Hz; at that rate dozens of jets cost nothing.

**Where the errors come from, as in DCS:**

- **The call is a snapshot.** The controller's picture is taken at T0 (optionally aged by an AWACS
  sweep delay, e.g. 0–10 s), then rounded: bearing to the degree, range to the mile, altitude to the
  thousand. A 10-second picture call at 1,200 kt of closure is 3 nm of movement before it ends.
- **The radar is late too.** Tracks update only when the scan paints them (§2.3).
- **Voice length is real.** The time mode decides whether the world moves while the call is spoken.

**Time modes (difficulty):**

| Mode | World while the call plays | While answering | Use |
|---|---|---|---|
| **Frozen** | frozen at the snapshot | frozen | Entry level: only rounding error; learn the mapping. |
| **Freeze after call** | moves | frozen when the call ends | Learn that the group has moved by the time the call is done. |
| **Real time** | moves | moves | The real skill: you find a moving group, under time pressure. |
| **Real time + traffic** | moves | moves; follow-on calls, a wingman call or a pop-up group can arrive mid-answer | Advanced: hold the picture under radio load. |

Speed control for the moving modes (0.5×, 1×) can bridge frozen and real time.

**Grading in moving modes:**

- *Designate a contact* (radar, SA track): discrete, right or wrong; motion only makes it harder.
- *Place a point* (no track to click, e.g. datalink off and outside the radar): graded against the
  group's position at the **snapshot**, with a tolerance that covers the call's rounding. A "where is
  it now" variant grades against the current position instead, so the player learns to lead it.
- Time to answer always counts; in real time a slow answer is also a worse geometry.

### 2.4 SOP profile and source precedence

Every number below is an editable field of the SOP profile, saved under a versioned key
(`bvr-drills.sop.v1`) and merged over the defaults on load, like the Trainer's `storage.ts` does with
its parameters, so new fields added later get their defaults. Reset and export/import JSON.

| Item | AIC briefs | BVR deck | MQT | **Default** |
|---|---|---|---|---|
| Group = contacts within | 3 nm (Type 2) | 5 nm, 5,000 ft | — | **3 nm, 5,000 ft** (altitude filled from the deck) |
| Heavy | 3+ contacts | — | — | **3+** |
| Fill-ins: high / fast / very fast | > 40k ft; M1.0–1.5; > M1.5 | — | — | **as AIC** |
| Threat call range | Type 1: 45 nm; Type 2: 35 nm | — | — | **by control type** |
| Tactical (TAC) range call | 45 nm (Type 2) | 45 nm | 50 nm | **45 nm** |
| Commit | — | TA ≤ 60°, NLT 50 nm | 60 nm | **50 nm, TA ≤ 60°** |
| Correlation tolerance | — | 5°, 5 nm | 3°, 3 nm | **5°, 5 nm** |
| Meld | — | NET 40 nm | (after tactical) | **40 nm** |
| Employ and crank | — | 35–30 nm, crank to 50° ATA | ≥ 50° ATA | **35–30 nm, 50°** |
| Sort priorities | — | lead L/lead/high, wing R/trail/low | same | **same** |
| Azimuth-sortable | — | a B-sweep fits between the contacts | — | **B-sweep width at range** |
| Strength 3 | — | lead: left + centre from TWS; wing: right from STT | — | **as deck** |
| Defend | — | NLT 8 nm when spiked | — | **8 nm** |
| Banzai vs skate (2vX) | — | banzai only if winning and the next group is ≥ 30 nm away | (factor range: definition only) | **30 nm** |
| Closure rule of thumb | — | 1,200 kt Vc ≈ 20 nm/min | — | **20 nm/min** |

The profile also records which source each default came from, shown as a hint in the editor.

**Callsigns** sit in the same saved settings: own flight callsign and number (e.g. a flight of
"VIPER 1"), the AIC callsign, the bullseye name (calls say "bullseye" by default; a named bullseye
such as "Rock" replaces it), the player's control type (Type 1/2/3, which sets threat-call ranges
and how much picture comes), and a short list of friendly flights for multi-flight calls. Each name
has an optional "spoken as" field, since TTS mangles some names and digit pairs ("1-1" → "one one").
Defaults are neutral; players enter their squadron's.

---

## 3. The drills

Each card: what you see, what you do, how it gets harder.

### Drill 1 ★ "Bullseye" (A1, A3)

- **Hear:** a bullseye call (single group to start). **See:** the SA page.
- **Do:** slew the SA cursor to where the group is and designate. Then (optional) pick its track.
- **Grade:** miss distance in nm, split into bearing and range error; time from end of call.
- **Ladder:** (1) training view: north-up, centred on bulls, rings → (2) ownship-centred north-up →
  (3) **real SA page**: heading-up, bullseye off to the side, cursor readout on → (4) cursor readout
  off (mental placement only) → (5) add "threat to me?": left/right, near/far, rough BRAA. Each step
  first frozen, then in real time (ownship turning makes the heading-up page rotate under you).
- **Reverse mode:** a contact is shown; *you* say its bullseye (needed for check-ins and B1).
- **Hint (toggle):** the line from bulls, and the "you're at 200/30, group at 210/26 → about 6 nm
  off your 4 o'clock" shortcut.

### Drill 2 ★ "BRAA to radar" (A2, A3, C2)

- **Hear:** a BRAA call. **See:** both displays; the radar starts wherever the last item left it.
- **Do:** get the group on the radar (centre the scan on the bearing, set the cursor near the range,
  set elevation so the altitude is bracketed), then designate it and pick its aspect.
- **Easy settings:** elevation coverage off (just find and designate); instant scan; datalink on
  (the track is already on the SA page, so you only have to match it).
- **Variants:** several contacts already on the scope: designate the called one; aspect from the
  radar's aspect vector (hot / flank / beam / drag, then TA in 10° steps).

### Drill 3 ★ "Picture" (A4, A6)

- **Hear:** a full Type 2 picture: count, each group's name, bullseye, altitude, track, declaration,
  fill-ins (heavy/contacts, type, high, fast, targeted/untargeted).
- **Do:** place numbered markers for every group on the SA page, set each altitude band, then answer
  one question: "which group do you target?" / "which is heavy?" / "which is a threat to you?".
- **Grade:** each group's position and attributes; the target answer against the SOP priority rule.
- **Ladder:** 1 → 2 → 3 groups; no "say again"; a later call updates the picture ("north group now
  track west") and you move the marker. With datalink on, markers snap to tracks and the skill becomes
  *naming* the tracks.

### Drill 4 "Labels" (A5)

- *Recognise:* a radar/SA picture of 3–6 groups → pick the label (wall, ladder, vic, champagne, box,
  lead-trail, azimuth, range, plus opening/closing and weighted).
- *Reconstruct:* hear a Type 3 call ("3 group vic, 10 deep, 10 wide, lead group bullseye …, north
  trail group 25 thousand …") → place all groups from the anchor plus the dimensions.
- Later: leading edge with a second wave and its distance.
- Grading core: `classifyLabel(groups, threatAxis)`. The generator builds a label from random
  dimensions; the classifier must agree, which tests both.

### Drill 5 ★ "Sort" (C1)

- **See:** the radar with one group already melded, your role (LEAD or WING) and the formation;
  1–3 contacts with altitudes; sometimes a second group or a late breakout.
- **Do, under a short timer (start ~4 s, shrinks with streak):** designate *your* sort contact (L&S;
  as lead also the DT2). Then, when the case needs it, pick the comm: *none* / "sort range" (lead) /
  "sorted trail man" / "single only, NN thousand" / "same" / "strength 3" / "locked NN thousand";
  with strength 3, which contacts you shoot.
- **Cases generated:** azimuth-sortable pair (most common); not azimuth-sortable → range; same azimuth
  and range → altitude; single contact; strength 3; you see 2 but the wingman calls single (he who
  sees 2 shoots 2); you see 1 and he sees 2 (shoot none).
- **Radar settings matter:** with elevation coverage on, one contact can be outside your bars, which
  is how "I see 1, he sees 2" happens; datalink on shows the wingman's picture and designation.
- **Stretch:** lead's and wing's scopes side by side (5 nm sensor spread) to show why the contract is
  written in azimuth, range and altitude rather than "the one I'm locked on".

### Drill 6 "Correlate and meld" (B2, C2)

- **Hear:** "Nightmare 11, single group BRAA 191, 31, 25 thousand, hot, hostile" while your radar shows
  1–3 contacts.
- **Do:** designate the correlated contact, or answer "clean"; then, for a meld call, set the scan:
  cursor 1–2 nm in front of the called range, elevation so the cursor's altitude-coverage numbers
  bracket the called altitude, azimuth centred on the bearing. Graded on the result: is the group
  in coverage, and how fast.

### Drill 7 "Make the call" (B1)

- **See:** a situation (on station, contact on scope, spiked from 045, clean on north group…).
- **Do:** build the call from chips in order (callsign, AIC callsign, keyword, numbers, altitude…),
  or type it. The checker parses it and flags order, missing parts and number grouping
  ("two-one-zero" vs "two ten").
- **Later, opt-in:** say it aloud with browser speech recognition. In Chrome this sends audio to
  Google's servers, so it stays off unless the player turns it on, and the setting says so.

### Drill 8 "Timeline and decide" (D1–D3)

- **Quick cards:** a range and a state → "what's next and what's the call?" (50 nm → commit; 45 →
  tactical; 40 → meld; 35–30 → fox-3 and crank; spiked at 8 nm → defend). Ranges from the SOP profile.
- **Decide:** a summary (sorted? shots on time? spiked? TA? next group's range?) → winning or losing
  → banzai / skate / abort, plus crank direction on a mini SA page (C3).
- **Closure:** "group 62 nm hot, 1,200 kt Vc: seconds to meld?"

### Drill 9 "Brevity" (A7)

- Term ↔ meaning flash cards, tiered by control type, spaced repetition; also "which call fits this
  situation". Cheap to build, so it can land early as filler.

---

## 4. Architecture (in this repo, a fourth page)

```
drills.html                    new Vite entry, next to index / analytics / game
src/drills/
  main.tsx, DrillsApp.tsx      menu, set runner, results, settings dialogs
  settings/
    sop.ts                     SOP profile type, defaults with source notes, merge/validate
    difficulty.ts              per-drill difficulty switches (§0)
    storage.ts                 versioned localStorage keys: SOP, difficulty, voice, progress
  world/
    geo.ts                     flat-earth nm math, all magnetic: bullseye ⇄ xy ⇄ BRAA, aspect/TA,
                               cardinal tracks
    world.ts                   drill world: ownship, groups, clock, time mode; steps jets with the
                               Trainer's stepJet at 10 Hz
    scripts.ts                 group and ownship scripts (hold, turn, climb, split, crank, drag)
    controller.ts              AIC snapshot: sweep delay, rounding, when calls go out
    radar.ts                   scan pattern, coverage, paint timing, track memory, datalink tracks
    groups.ts                  contacts → groups (SOP group definition), strength, heavy
  calls/
    script.ts                  CallScript: a call as typed segments (§5)
    format.ts                  situation → CallScript, in brevity order
    parse.ts                   chips/text → structure (Drill 7)
  voice/                       VoiceProvider interface + providers (§5)
  rules/
    sort.ts                    sort contract and strength-3 tree
    labels.ts                  label generator + classifyLabel
    priority.ts                targeting priority, winning/losing, crank direction
  gen/*.ts                     one seeded generator per drill
  cockpit/                     display profiles (§6)
    types.ts                   CockpitProfile, Display, input mapping
    hornet/RadarAttack.ts, hornet/SaPage.ts, hornet/layout.ts
  progress.ts                  scores, personal bests, Leitner boxes
tests/drills*.test.ts          geo round-trips, radar coverage, group building, call scripts and
                               spoken forms, sort cases, label classifier, generators, storage merge
```

- **Drills don't know about pixels or voices.** A drill gets a generated situation, asks the cockpit
  for an answer in world terms ("a designated track", "a point at x,y", "scan settings"), and asks the
  voice for "play this CallScript". That boundary is what makes §5 and §6 swappable.
- **Reuse:** `stepJet`, atmosphere and vector maths and the seeded RNG from `src/game/sim/`;
  camera transforms and colours from `src/game/ui/`; i18n from `src/i18n/`. UI text is translated;
  brevity calls stay English. Not reused: the Trainer's `World`, engine, worker and NPC doctrine.
- **No new dependencies** for the TTS version. Speech synthesis, Web Audio and canvas are built in.
- **Linked from the Trainer's start dialog** ("Drills"), and back. The Trainer itself is not changed.

---

## 5. Voice: swappable providers

### 5.1 The call is data, not a string

`format.ts` produces a **CallScript**, not text:

```ts
type Segment =
  | { kind: "callsign"; value: string }          // "NIGHTMARE 1-1", "KINGPIN"
  | { kind: "word"; value: BrevityWord }         // "BULLSEYE", "HOT", "HOSTILE", "HEAVY"…
  | { kind: "bearing"; deg: number }             // spoken digit by digit: "two-one-zero"
  | { kind: "range"; nm: number }                // grouped: "twenty-six"
  | { kind: "altitude"; ft: number }             // "thirty thousand"
  | { kind: "count"; n: number }                 // "three groups", "two contacts"
  | { kind: "pause"; ms: number };               // the comma between parts
interface CallScript { id: string; speaker: "aic" | "lead" | "wing"; segments: Segment[] }
```

From one script we get: the subtitle text, the spoken word sequence (`speak.ts` applies the number
rules once, for every provider), a cache key (hash of speaker + words), and per-segment timing for
highlighting the subtitle as it is spoken.

### 5.2 The provider interface

```ts
interface VoiceProvider {
  id: string;                                   // "browser-tts" | "clips" | "cloud-…"
  ready(): Promise<void>;                       // load voices / clip bank / check endpoint
  prepare?(scripts: CallScript[]): Promise<void>; // prefetch the next set's audio
  play(script: CallScript, opts: { rate: number; radioFx: boolean }): Playback;
}
interface Playback { started: Promise<void>; ended: Promise<void>; stop(): void;
                     onSegment?(i: number): void }
```

The drill runner only awaits `ended` to start the answer timer, and calls `stop()` on skip. Providers:

| Provider | How | Notes |
|---|---|---|
| **browser-tts** (now) | `speechSynthesis` utterance per call; rate and voice from settings | Free, offline, quality varies by OS. Its audio cannot be routed through Web Audio, so the radio effect for it is a squelch click and hiss played alongside, not a filter. |
| **clips** (later) | A bank of recorded words: 0–9, numbers to ~200, "thousand", the brevity words, a set of callsigns. Concatenated per segment through Web Audio. | The vocabulary is small and closed, because `speak.ts` already reduces every call to words. Full radio filter (band-pass + noise) applies. Static files, works offline. |
| **cloud** (later) | Send the spoken text (or SSML) to a speech API through a small proxy on our existing Cloudflare worker, so no key ships in the page. Cache results in the Cache API / IndexedDB by the script's hash. | `prepare()` fetches the whole set before it starts, so a slow call never delays an item. The settings page must say that call text goes to that service. A variant: use the cloud API *offline* to generate the clip bank once, and ship it as the clips provider. |

All providers decode to the same Web Audio graph where they can, so the radio filter, volume and
"two voices at once" (AIC and wingman) are handled in one place.

---

## 6. Aircraft profiles (F/A-18C now; F-16, F-15, F-14 later)

The radar skills (bars, elevation, cursor altitude coverage, TWS tracks, sort mechanics) are close
enough across the F/A-18C, F-16C and F-15C/E that the Hornet attack format trains them for all three.
What differs most is the map page (Hornet SA, Viper HSD, Eagle TSD where it has one) and the button
names in calls and procedures, so those are what a new profile changes.

Two separate, swappable parts:

- **CockpitProfile** (`cockpit/`): which displays exist, where they sit, how they draw the shared
  world state, and how input maps to answers. The Hornet profile is the right-DDI radar, the AMPCD SA
  page and the left-DDI answer panel. An F-14 profile would draw a TID (bullseye/ownship-centred
  tactical display) and a DDD, and could have a pilot/RIO split. Both read the same `radar.ts` state;
  a profile can declare which radar modes and switches it has.
- **SOP profile** (`settings/sop.ts`): numbers and rules (§2.4). A profile can carry rule variants,
  e.g. how the strength-3 tree or the sort steps are worded and performed (Hornet: L&S/DT2 and STT;
  F-14: the RIO's TWS/STT steps), and the call templates that go with them.

Drills ask for capabilities ("can designate a track", "has a bullseye cursor readout"), never for a
specific display, so most drills run unchanged under a new profile. Phase 0 builds only the Hornet
profile, but with this split in place from the start.

---

## 7. Phases

| Phase | Content | Size |
|---|---|---|
| 0 | Page shell, set runner, scoring/progress; SOP profile, callsigns, difficulty + persistence and their dialogs; `geo.ts`, `groups.ts`, `radar.ts`; drill world with `stepJet`, scripts, controller snapshot and the four time modes; CallScript, spoken-form rules, VoiceProvider + browser-tts; cockpit profile interface + Hornet radar and SA page, checked against the symbol checklist | 5–7 days |
| 1 | Drill 1 (bullseye) and Drill 2 (BRAA to radar) with the full ladder, frozen through real time, and the difficulty switches; Drill 9 (brevity) as filler | 2–3 days |
| 2 | Drill 5 (sort), all cases incl. strength 3 and disagreements (built) | 2 days |
| 3 | Drill 3 (Type 2 picture) + targeting priority (built) | 2–3 days |
| 4 | Drill 4 (Type 3 labels, then leading edge/waves); recognise part built | 2–3 days |
| 5 | Drill 6 (correlate/meld) and Drill 7 (make the call, chips first); correlate and meld built | 2–3 days |
| 6 | Drill 8 (timeline/decide), "daily five" mixer, adaptive weighting tuned on real use; timeline, closure and crank cards built | 1–2 days |
| Later | Clip-bank or cloud voice; opt-in voice answers; F-14 profile; shareable seeds and leaderboards over the existing relay | — |

Phase 0+1 alone tackles the "I heard numbers and couldn't find it" problem; play it for a week before
building the rest.

### Status (2026-12-16)

Phases 0–3 are built: `drills.html` and `src/drills/`, with tests in `tests/drills.test.ts` and
`tests/drills-picture-sort.test.ts`. Parts of Drills 4 and 8 are built too, with tests in
`tests/drills-labels.test.ts` and `tests/drills-timeline.test.ts`.

- **Drill 1, Bullseye:**
  - Call → SA page, display levels 1–4, optional track follow-up, and reverse mode.
  - The radar is silent ("SIL") in this drill, so the skill is placing the call, not matching a
    radar track.
- **Drill 2, BRAA to radar:**
  - Designate on the radar or the SA page, then call the aspect; there is also an aspect-only mode.
  - Groups come at 12–55 nm and the radar starts on the 40 nm scale, so some items need the range
    bumped up.
- **Mixed calls (Drills 1 + 2):**
  - Each item is a bullseye call or a THREAT BRAA call, drawn at a player-set share (0–100% bullseye,
    in steps of 10).
  - Geometry follows the controller's rule: threat calls inside threat range, minus a 3 nm margin;
    bullseye calls outside it.
  - One neutral prompt ("find the called group"), so the player tells the call type from the call.
  - Clicking empty space on a threat item counts as a miss.
- **Calls per picture (all cockpit drills):** 1–4 calls on one picture before a new one.
  - Ownship, bullseye and groups stay; each call is about a group not called yet.
  - Sets grow to 12 calls at 3–4 per picture so pictures come out whole.
  - In Mixed, each follow-up draws its kind by the ratio and picks a group whose range fits it.
- **Drill 3, Picture** (`gen/picture.ts`, `ui/PictureDrill.tsx`):
  - A Type 2 picture of 2–3 groups in bullseye format, in the brief's order ("PICTURE, 3 GROUPS,
    LEAD GROUP BULLSEYE …"), leading edge first.
  - Shapes: azimuth, range, wall, ladder, vic, champagne; each is a sub-case for adaptive weighting.
  - Group names follow the AIC Type 2 brief: LEAD / MIDDLE / TRAIL along the threat axis (from
    the picture to ownship), cardinal names across it, combined names ("NORTH TRAIL GROUP").
  - Two parts, each switchable (one always stays on): place a numbered marker per group on the SA
    page, then one question: closest to you, heavy, or highest. Questions are generated with one
    clear answer (altitudes 4,000 ft apart, one heavy group, a 3 nm margin for closest).
  - Scored 70% placement, 30% question; with datalink on, markers snap to tracks.
  - Frozen only, 8 pictures a set. Not built yet: moving time modes, the "later call updates the
    picture" ladder step, and a "which group do you target?" rule beyond "closest".
- **Drill 5, Sort** (`gen/sort.ts`, `ui/SortDrill.tsx`):
  - One melded group on the radar in an expanded (EXP) window, your role (lead / wing / either)
    and sometimes the other fighter's call (spoken and shown).
  - "Rules first" (on by default): the sort contract shows before each item with the scopes empty;
    Ready shows the contacts and plays the other fighter's call; the clock starts when that call
    ends (at once when there is none). The card has a "How to play" part, then the contract.
  - The other fighter flies 1–2 nm abeam on a random side, shown on the SA page and in the role
    line. Left and right in the contract are the contacts' order on the scope, so the side never
    changes the answer.
  - Answer: click the contacts you shoot (or Hold), then pick the call. Shots 60, call 40; over the
    time limit (off / 8 s / 5 s) scores nothing. 12 items a set.
  - Cases: azimuth, range, altitude (basic); single contact, strength 3, "sees 2" and "sees 1"
    (all). The rules live in `solveSort`, tested case by case.
  - Our wording where the briefs give none: "sort altitude" / "sorted low" for the elevation sort,
    "same" to agree with a strength call, "strength 2" to disagree with "single only". Azimuth-
    sortable is taken as at least 3° apart; generated pairs are 4.5°+ or under 1°. Check these.
  - The situation ("You are VIPER 1-2, the wingman. Your flight lead, VIPER 1-1, flies …") sits in
    a boxed panel in plain type; radio lines are italic quotes with a bar and a "Radio · callsign"
    label, so the two never read alike.
  - Not built yet: "locked NN thousand", late breakouts, the lead's DT2, datalink showing the other
    fighter's designation, elevation coverage making the "sees 1" case.
- **Drill 4, Labels** (`gen/labels.ts`, `ui/LabelsDrill.tsx`), the *recognise* part:
  - 2 or 3 groups on the SA page (level 2 north up, or 3 heading up), datalink tracks, radar silent.
    Pick the label: azimuth or range; wall, ladder, vic or champagne. 10 pictures a set.
  - `classifyLabel(points, threatAxis)` grades it. The threat axis runs from the picture's centre
    to ownship, so one layout can be a vic from one side and a champagne from the other. Ownship
    sits within 5 nm of the axis. Generated layouts keep clear margins (2 groups: depth and width
    differ by more than 5 nm; wall/ladder ratio under 0.25; vic/champagne over 0.5), and a test
    checks the classifier agrees with the generator over 300 seeds.
  - The feedback gives the label call with its dimensions ("3 GROUPS VIC 10 DEEP, 12 WIDE").
  - *Build* mode (menu: Recognise / Build / Mixed), a first step toward *reconstruct*: the label
    call is shown as text with no tracks, and the player clicks each group onto the SA page
    (Backspace or Undo takes one back, Enter or Check grades). `gradeBuild` reads the placed
    groups with `classifyLabel`, the threat axis running from their centre to ownship: the right
    label is 60 points, and the dimensions the call gives (`labelDimsUsed`: wide for azimuth and
    wall, deep for range and ladder, both for vic and champagne) share the other 40, each passing
    within 3 nm or a quarter of the called value. Then the tracks of the picture the call came from
    show. Mixed sets build about half their items (`isBuildItem`). Build and recognise share the
    Leitner boxes per label, and the recognise set key is unchanged.
  - Four groups (menu: groups 4, and part of Mixed): a WALL or LADDER of four (named left, left
    middle, right middle, right; or lead, second, third, trail) or a BOX (two pairs, one behind the
    other: "4 GROUPS BOX 15 WIDE, 12 DEEP"). `classifyLabel` reads four points as a wall or ladder
    by the same ratios, and as a box when the middle gap along the axis is the widest and each pair
    is spread across it; anything else is no label. BOX is sub-case 6, added on the end so the
    Leitner keys of the other labels stay put. The Picture drill is unchanged: it never builds
    four-group pictures and makes no extra random draw for them.
  - Not built yet: 5–6 groups, lead-trail, opening/closing and weighted, the full
    *reconstruct* part (hear a whole Type 3 call with the anchor group's bullseye and place the
    groups where they are), leading edge and waves.
- **Drill 6, Correlate** (`gen/correlate.ts`, `ui/CorrelateDrill.tsx`), the *correlate* part:
  - A BRAA call (THREAT when inside threat range) plays while the radar and SA page show 1–4
    groups in front. Click the group the call describes, or press CLEAN. 10 items a set.
  - Cases: match (one group within the SOP correlation tolerance, ±5° and ±5 nm by default), near
    miss (a decoy 2.5–6 beyond the tolerance in bearing or range, plus the match), and clean (the
    called group is gone; the nearest contact is often the decoy).
  - Generated items keep clear margins: called-group members within 0.8 of the tolerance, the
    decoy at least 1.5 outside it, other groups 5 outside and 6 nm apart. A test checks this over
    300 seeds.
  - The feedback gives the called bearing and range, the picked contact's, and the signed
    differences. Readouts (cursor bearing and range) can be turned off.
  - *Meld* (setting "Then meld", off by default): after a correct designation the radar switches
    to real elevation coverage and azimuth limits, set wrong (antenna too high or low, the scan
    looking to one side, or both), and the tracks drop. Move the antenna (W/S, EL▲▼), the scan
    width, bars and centre (click the scope), park the cursor 1–2 nm in front of the called range,
    and press Set scan. Graded 70 for the whole group in coverage, 30 for the cursor 0–3 nm short
    of the called range; the item scores half for the correlation and half for the meld. The
    feedback gives the scan's altitude band at the called range against the called altitude, and
    its azimuth limits against the group's azimuth.
  - Not built yet: a meld call with no correlation first (the controller's "meld" brevity), and
    grading speed.
- **Drill 8, Timeline** (`gen/timeline.ts`, `ui/TimelineDrill.tsx`), quick cards and closure:
  - Ladder cards: "group at 38 nm, hot: what is due now?" The answer is the nearest step already
    reached (commit, tactical, meld, employ, crank, defend), taken from the player's SOP ranges,
    so edited ranges change the answers. Defend always comes with a spike; crank sometimes does.
  - Closure cards: "52 nm, 1,200 kt (20 nm/min): seconds to meld?" Whole seconds; wrong options
    are the usual slips (time to merge, ×3 rule of thumb, rate doubled or halved).
  - Crank cards (C3): "you just shot the hot group at bearing 015, 27 nm, heading 000; other
    group bearing 350". Pick the crank: away from other groups when they sit on one side of the
    target, else the short way, to the SOP crank angle off the nose. Wrong options are the mirror
    crank, a beam turn and too shallow a crank. A small nose-up scope shows the picture and, after
    the answer, the right heading. When other groups sit on both sides the rule doesn't settle it,
    so those pictures are not generated.
  - Ladder, closure, crank or mixed (about 1 closure and 1 crank card in 5). 10 cards a set.
  - Not built yet: the *decide* part (banzai / skate / abort). It waits until the rules for it are
    agreed.
- **Drill 9, Brevity:** three tiers and two directions, with optional spoken terms.
- **Shared:**
  - All four time modes; difficulty switches for elevation coverage, azimuth limits, instant scan,
    datalink and other groups.
  - Say again, where the first repeat is free.
  - Leitner weighting by sub-case and personal bests per settings.
  - A "weak spots" panel on the menu (`weakSpots.ts`, `ui/WeakSpots.tsx`) lists up to 8
    sub-cases in Leitner box 1 (missed last time) or 2 (right once since), named in the player's
    words ("Sort: strength 3", "Bullseye: target NE of the bullseye"), each with a Practise button
    that starts its drill. It hides when there is nothing to show.
  - Set history: `progress.ts` keeps the last 12 set scores per settings key (`history`), and
    the menu draws them as a small line next to each best (`ui/Trend.tsx`), with the scores in
    its hover title. It shows from the second set on; older saves load with an empty history.
  - SOP, callsign and voice dialogs, saved in `localStorage` (`bvr-drills.*.v1`).
  - SOP export and import as JSON.
  - English, French and Simplified Chinese UI.
  - Answers are marked without relying on colour: ✓/✗, "Answer" / "Your pick" tags, double vs
    dashed borders; the cockpit drills' results carry a legend.
  - The panel head's counter reads "7/12 · avg 64" (item of the set, average score so far out of
    100), spelled out in its hover title.
  - An app switcher at the top of every page links the viewer, analytics, the Trainer and the
    Drills.

Deferred or open:

- **Bullseye level 5** ("threat to me" follow-up): not built.
- **Readout placement:** follows player reports and the Hoggit wiki (F/A-18C §8.2 and §8.4), in
  `cockpit/hornet/readouts.ts`.
  - Cursor's bullseye: top-left.
  - Ownship's bullseye: bottom-centre.
  - Cursor's BRA from ownship: bottom-left.
  - On the SA page, a hovered track's Mach and altitude sit either side of the cursor, with a
    trackfile block bottom-right.
- **Hornet symbols marked `DCS-check`:**
  - The SA rose radius and labels.
  - Exact readout offsets and the trackfile block's text format.
  - Hostile vs unknown colours and HAFU shapes on the SA page.

  Confirm these against the sim.
- **Brevity terms left out** until their meanings are confirmed: STIFF ARM, AVALANCHE, METALLICA.
- **Spoken-form checks:** browser TTS voices differ. Check numbers and callsigns on a few voices.

---

## 8. Still open

1. **Symbol details we can't confirm** from screenshots or the manual: decide case by case in
   Phase 0, marked in code until confirmed.
2. **Default time mode per drill step** (how fast the ladder moves a player from frozen to real
   time): set by feel after the first week of play.
3. **Clip recording, if chosen later:** a squadron controller's voice, or generated once from a cloud
   voice. The interface supports both.
