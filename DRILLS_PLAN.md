# BVR Drills: design

The BVR Drills train the small, procedural pieces of a BVR fight that have to become automatic, and
that a player gets only once or twice a week in a real DCS fight: turning a radio call into a spot
on the scope, sorting a group without talking, naming a picture, knowing what comes next on the
timeline. The BVR Trainer ([GAME_PLAN.md](GAME_PLAN.md)) teaches the shape of a whole fight; the
drills take one piece at a time.

Each drill is a set of quick items lasting a minute or two. There is no flight model and no
missiles: a generated situation on F/A-18C-style displays, one answer, instant feedback, repeat. The
value is the number of repetitions.

Rules from the source briefs are written in our own words; slides and figures are not copied.

---

## 1. Sources and the SOP profile

When the sources disagree, they are trusted in this order: (1) the vTF-77 AIC Type 1/2/3 briefs,
(2) the "Beyond Visual Range Combat" deck (F-14 timeline), (3) the MQT II BVR brief. A source that is
silent on an item doesn't count; the next one decides.

Every number the drills grade against is a field of the SOP profile (`settings/sop.ts`), editable in
a dialog, saved in `localStorage` under a versioned key (`bvr-drills.sop.v1`) and merged over the
defaults on load, so fields added later get their defaults. The dialog can reset to defaults and
export or import JSON, and shows which source each default came from.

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

**Callsigns** sit in the same saved settings: own flight callsign and number (e.g. a flight of
"VIPER 1"), the AIC callsign, the bullseye name (calls say "bullseye" by default; a named bullseye
such as "Rock" replaces it), the player's control type (Type 1/2/3, which sets threat-call ranges
and how much picture comes), and a short list of friendly flights for multi-flight calls. Each name
has an optional "spoken as" field, since TTS mangles some names and digit pairs ("1-1" → "one one").
Defaults are neutral; players enter their squadron's.

**Bearings** are magnetic everywhere: calls, headings, displays and bullseye readouts. No magnetic
variation is modelled, so the drills never convert between true and magnetic.

---

## 2. The skills

Grouped by how they show up in a fight. ★ marks the ones players name as hardest.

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
| D1 | **Timeline steps**: commit, targeted, tactical, meld, sort, employ/crank, decision, NLT defend; their order and the call for each. | BVR deck, AIC Type 2 (TAC/threat ranges), MQT |
| D2 | **Winning or losing → banzai, skate or abort**, including the range to the next group. | BVR deck, MQT |
| D3 | **Closure arithmetic**: at ~1,200 kt Vc you close 20 nm a minute (30 s per 10 nm), so "how long until meld?" | BVR deck |

Formations, notch/drag/reattack flying and missile kinematics are left to the BVR Trainer, since they
need a flight model.

---

## 3. Design principles

1. **Seconds per item, minutes per set.** One item takes 3–15 s; a set is about 10 items.
2. **Hear it, don't read it.** Calls are spoken; subtitles are off by default. "Say again" gives one
   free repeat, then costs points. The call's text always shows after the answer, next to the result.
3. **Answer by doing.** Slew the cursor and designate, set the radar's azimuth, bars and elevation,
   place markers, or pick from a few big buttons. Everything can be played from the keyboard.
4. **Score accuracy and time** against personal bests. The answer timer starts when the voice
   finishes. After each item the truth is drawn over the answer, with a one-line reason ("bearing is
   FROM bullseye, not from you").
5. **Adaptive repetition.** Every drill splits its items into sub-cases (south-west bearings, range
   sorts, champagne vs vic…). Each sub-case sits in a Leitner box (`progress.ts`), and the next
   items lean toward the boxes you miss. The results screen lists the cases missed in the set just
   finished, and the missed items can be run again at once (the seeded drills regenerate them from
   their seed and weights), as practice that touches neither the boxes nor bests. Bullseye, BRAA and
   Mixed offer this only at one call per picture, since a follow-up call depends on the picture
   before it. The menu lists current weak spots, and a collapsed map shows every sub-case of every
   drill coloured by its box, unseen ones dashed. Practising one runs a focused set
   (`focus.ts`): the weak case gets 1.5 times the weight of all the others together, so about three
   items in five are that case and the rest still keep you from guessing. Settings that would
   exclude the case are widened for that set only, and a focused set updates the boxes but not bests
   or history. A session (`sessionPlan` in `weakSpots.ts`) chains up to three focused sets, one per
   drill, on each drill's top weak spot. The menu also shows the last 12 set scores next to each
   personal best.
6. **Generated, seeded, checked.** Every situation comes from a seeded generator, so a set can be
   replayed by seed. The rules that grade (sort contract, label classifier, aspect, correlation) are
   unit-tested against hand-made cases, and each generator is checked against its own grader over
   hundreds of seeds, so no item is generated whose answer is ambiguous.
7. **Not by colour alone.** Right and wrong are marked with ✓/✗, "Answer" and "Your pick" tags and
   different line styles.

---

## 4. Displays

A stylised cockpit panel of three displays. Symbols, their positions and their behaviour reasonably
match DCS's F/A-18C, so what the eye learns here is what it looks for in the jet; the drawing is
clean vector graphics, not a copy of the sim's pixels.

- **Right DDI: radar attack format (B-scope).** Azimuth ±70°, range scales 10–160 nm; scan width,
  centre and bars, the elevation caret and the B-sweep; RWS bricks, TWS trackfiles with aspect vector
  and altitude, the L&S star and DT2 diamond, and off-board (datalink) tracks drawn differently. The
  cursor shows the upper and lower altitude coverage at its range, the Hornet's own aid for
  bracketing a called altitude.
- **AMPCD: SA page.** Ownship-centred and heading-up, with range rings, the bullseye, ownship's
  bullseye position, the radar's scan wedge, and datalink tracks when datalink is on. The cursor's
  bullseye readout can be turned on: that is how a bullseye call is found in the jet (slew until the
  readout matches), and the drills train both it and placing the call in your head.
- **Left DDI:** the drill's prompt, answers and results.

The readouts sit where player reports and the Hoggit wiki (F/A-18C §8.2 and §8.4) put them
(`cockpit/hornet/readouts.ts`): the cursor's bullseye top-left, ownship's bullseye bottom-centre, the
cursor's BRA from ownship bottom-left; on the SA page a hovered track's Mach and altitude sit either
side of the cursor, with a trackfile block bottom-right.

**Symbols drawn.** attack format: range scale and its
increase/decrease arrows, azimuth and bar readouts, elevation caret and scale, B-sweep, TDC cursor
and its altitude-coverage numbers, RWS bricks, TWS trackfiles (shape, aspect vector, altitude
numerals, ranking), L&S star, DT2 diamond, memory (MEM) tracks, off-board/datalink tracks and how
hostile, unknown and friendly differ. SA page: ownship symbol, compass rose, range rings and scale,
bullseye symbol, ownship bullseye readout, cursor and its bullseye readout, radar scan coverage lines,
MIDS/PPLI symbols by declaration, L&S/DT2 marks. Kept out: anything that doesn't change what the
drill asks (weapon cues, steering, HUD, menus).

Details not confirmed against the sim are marked `DCS-check` in the code: the SA rose's radius and
labels, exact readout offsets and the trackfile block's text, and hostile vs unknown colours and
HAFU shapes on the SA page.

---

## 5. Radar model

Only the parts that decide whether the called group is on your scope; no detection probability,
PRF, jamming, notch or track quality.

- **Azimuth:** a contact can be painted only when the B-sweep passes it within the scan width.
- **Elevation:** the bars stack the beam in elevation around the caret. A contact is in coverage if
  its elevation angle from ownship, `atan((alt − ownAlt) / range)` with a flat-earth correction left
  out, falls inside the stacked bars. The cursor's altitude-coverage numbers come from the same sum.
- **Range:** one detection range per profile (e.g. 80 nm for a fighter-sized target); no probability.
- **Timing:** frame time = bars × azimuth width / scan rate, so a wide 6-bar scan updates slowly,
  which is exactly the trade the meld procedure teaches.
- **Track memory:** TWS keeps a track for a few frames after the last paint, then drops it.
- **Datalink:** when on, tracks from the wingman and AWACS show on the SA page and as off-board
  tracks on the radar, whatever your scan covers.

Difficulty switches act on this model: **elevation coverage off** shows every contact in azimuth and
range (no antenna work), **azimuth limits off** shows the whole ±70°, **instant scan** skips the
sweep timing.

---

## 6. Time and motion

The drills run on their own light world (`world/world.ts`), not the Trainer's engine, whose
missiles, RWR, NPC doctrine and worker no drill needs. Jets still fly the Trainer's point-mass model
(`stepJet`), so turns and climbs look the same. Each group follows a short script from the generator
("hold 090 for 40 s, then turn to 060 and climb to 30k"); ownship flies heading and altitude hold.

**Where the errors come from, as in DCS:**

- **The call is a snapshot.** The controller's picture is taken at T0 (optionally aged by an AWACS
  sweep delay, e.g. 0–10 s), then rounded: bearing to the degree, range to the mile, altitude to the
  thousand. A 10-second picture call at 1,200 kt of closure is 3 nm of movement before it ends.
- **The radar is late too.** Tracks update only when the scan paints them (§5).
- **Voice length is real.** The time mode decides whether the world moves while the call is spoken.

**Time modes (difficulty):**

| Mode | World while the call plays | While answering | Use |
|---|---|---|---|
| **Frozen** | frozen at the snapshot | frozen | Entry level: only rounding error; learn the mapping. |
| **Freeze after call** | moves | frozen when the call ends | Learn that the group has moved by the time the call is done. |
| **Real time** | moves | moves | The real skill: you find a moving group, under time pressure. |
| **Real time + traffic** | moves | moves; follow-on calls, a wingman call or a pop-up group can arrive mid-answer | Advanced: hold the picture under radio load. |

The moving modes can run at half speed, to bridge frozen and real time.

**Grading in moving modes:**

- *Designate a contact* (radar, SA track): discrete, right or wrong; motion only makes it harder.
- *Place a point* (no track to click, e.g. datalink off and outside the radar): graded against the
  group's position at the **snapshot**, with a tolerance that covers the call's rounding. A "where is
  it now" variant grades against the current position instead, so the player learns to lead it.
- Time to answer always counts; in real time a slow answer is also a worse geometry.

---

## 7. The drills

### Bullseye (A1, A3)

Hear a bullseye call; slew the SA cursor to the group and designate it, then optionally name its
track. Graded on miss distance, split into bearing and range error, and time.

- Display levels: (1) north-up, centred on the bullseye; (2) ownship-centred, north-up; (3) the real
  SA page, heading-up, bullseye off to one side, cursor readout on; (4) the same with the readout off.
- Reverse mode: a contact is shown and you give its bullseye position.
- The radar is silent in this drill, so the skill is placing the call, not matching a radar track.

### BRAA to radar (A2, A3, C2)

Hear a threat BRAA call; find the group on the radar (or the SA page) and designate it, then call its
aspect (hot, flank, beam, drag). An aspect-only mode skips the finding. Groups come at 12–55 nm with
the radar starting on the 40 nm scale, so some items need the range scale changed. Easier settings
turn off elevation coverage or scan timing, or turn on datalink so the track is already on the SA
page.

### Mixed calls

Each item is a bullseye call or a threat BRAA call, at a share you set. Geometry follows the
controller's rule: threat calls inside threat range, bullseye calls outside it. The prompt is the same
for both, so you tell the call type from the call. 1–4 calls can come about one picture before it
changes, each about a group not called yet; this applies to all the cockpit drills.

### Threat to me? (A1, A3)

A card drill with no scope. You are given your own bullseye position and heading and hear a bullseye
call for one group, with its text shown only when subtitles are on; the question is what that call
means for you. Say again works as in the cockpit drills. One of three asks:

- *BRAA:* the group's bearing and range from you. The wrong options are the usual slips: the
  reciprocal, a bearing 90° off, and a range 20 nm out.
- *Side:* on the nose (within 30°), left, right, or behind (beyond 120°).
- *Aspect:* hot, flank, beam or drag to you, from the group's track and the SOP aspect bands.

The group is always outside threat range (by the same 3 nm margin as Mixed calls), since inside it the
controller would make a THREAT BRAA call instead. Positions near a boundary (within 6° of a side
limit, 8° of an aspect band) are not used, so each card has one clear answer. After the answer a
north-up sketch shows the bullseye, you and the group, and the explanation gives the BRAA, the angle
off the nose and the target aspect.

### Picture (A4, A6)

Hear a Type 2 picture of 2–3 groups in bullseye format, leading edge first, with groups named the
brief's way (LEAD / MIDDLE / TRAIL along the threat axis, cardinal names across it, combined as in
"NORTH TRAIL GROUP"). Place a numbered marker for every group, then answer one question: which is
closest, heavy or highest. Either part can be turned off. Scored 70% placement and 30% question; with
datalink on, markers snap to tracks and the skill becomes naming the tracks. Questions are generated
with one clear answer (altitudes 4,000 ft apart, one heavy group, a 3 nm margin for closest).

### Sort (C1)

One melded group on the radar, your role (lead or wingman) and sometimes the other fighter's call.
Click the contacts you shoot (or hold fire), then pick the call. Shots count 60 points and the call
40; an answer over the time limit (off, 8 s or 5 s) scores nothing.

- Cases: azimuth, range and altitude sorts; a single contact; strength 3; you see two but the other
  fighter calls single (he who sees two shoots two); you see one and he sees two. The rules are in
  `solveSort` (`gen/sort.ts`), tested case by case.
- An optional rules card shows the sort contract before each item, with the scopes empty until you
  are ready.
- The other fighter flies 1–2 nm abeam on either side. Left and right in the contract mean the
  contacts' order on the scope, so the side never changes the answer.
- Where the briefs give no wording, the drill uses its own: "sort altitude" / "sorted low", "same" to
  agree with a strength call, "strength 2" to disagree with "single only". Azimuth-sortable is taken
  as at least 3° apart; generated pairs are 4.5° or more, or under 1°.

### Labels (A5)

Type 3 labels: azimuth and range for two groups; wall, ladder, vic and champagne for three; wall,
ladder and box for four.

- *Recognise:* the groups are shown as datalink tracks on the SA page; pick the label. The feedback
  gives the full label call with its dimensions ("3 GROUPS VIC 10 DEEP, 12 WIDE").
- *Build:* the label call is shown and the SA page is empty; click each group into place. The groups
  you place are read back with the same classifier: the right label is worth 60 points, and the
  dimensions the call gives share the other 40, each passing within 3 nm or a quarter of the called
  value. Then the picture the call came from is shown.
- `classifyLabel` grades both. The threat axis runs from the picture's centre to ownship, so one
  layout can be a vic from one side and a champagne from the other. A box is two pairs, one behind
  the other: the middle gap along the axis is the widest and each pair is spread across it.
- Generated layouts keep clear margins between labels, and a test checks the classifier agrees with
  the generator over hundreds of seeds.

### Correlate (B2, C2)

A BRAA call plays while the radar and SA page show 1–4 groups. Click the group the call describes, or
press CLEAN.

- Cases: a match (one group within the SOP correlation tolerance, ±5° and ±5 nm by default); a near
  miss (a decoy just outside the tolerance, plus the match); and clean (the called group isn't there;
  the nearest contact is often the decoy). Generated items keep the called group well inside the
  tolerance and the decoy well outside it.
- The feedback compares the called bearing and range with the picked contact's.
- *Meld* (optional): after a correct pick, the radar switches to real elevation coverage and azimuth
  limits, set wrong, and the tracks drop. Move the antenna, scan width, bars and centre, park the
  cursor 1–2 nm short of the called range, and press Set scan. Graded 70 for the whole group in
  coverage and 30 for the cursor position; the item scores half for the correlation and half for the
  meld.

### Timeline (C3, D1, D3)

Quick cards against one hot group. The SOP ranges are one example for one set of conditions (altitude,
speed, the threat's missile), so no card asks the player to recall them.

- *Steps:* the order of the steps (commit, tactical range, meld, employ, crank and support, defend)
  and what each one means: "you have just reached meld: what comes next?", "what comes just before
  crank?", "which step is this: find the called group on your own radar?", or the reverse. Order
  cards always offer the step on the wrong side as a choice.
- *Closure:* two steps, both with their SOP ranges shown, and a closure: "1,800 kt, meld at 40 nm,
  employ at 35 nm: how long between them?" (10 s). The point is how little time a high closure leaves
  between steps. The wrong options are the usual slips (time to the merge, the rule of thumb times
  three, the answer doubled or halved).
- *Crank:* after a shot at one group, which way and to what heading to crank: away from the other
  groups when they sit on one side of the target, otherwise the short way, to the SOP crank angle. A
  small scope shows the picture and, after the answer, the right heading.

### Brevity (A7)

Term-to-meaning and meaning-to-term cards in three tiers by control type, with optional spoken terms.
Terms whose meaning isn't confirmed (STIFF ARM, AVALANCHE, METALLICA) are left out.

---

## 8. Code layout

```
drills.html             page entry
src/drills/
  ui/                   menu, one component per drill, results screen, dialogs, weak spots, trend line
  settings/             SOP profile, callsigns, difficulty and voice settings, versioned storage
  world/                geo.ts (flat-earth nm maths, bullseye ⇄ xy ⇄ BRAA, aspect), world.ts (drill
                        world on the Trainer's stepJet), controller.ts (the AIC snapshot), radar.ts
                        (scan, coverage, paint timing, track memory, datalink), groups.ts
  calls/                CallScript and the call formats
  voice/                voice providers and the radio effect
  cockpit/              Hornet radar attack format, SA page and readouts
  gen/                  one seeded generator per drill, with its grading rules
  content/brevity.ts    brevity terms
  progress.ts           personal bests, set history, Leitner boxes
  weakSpots.ts          the weak-spots list
  focus.ts              focused sets on one weak spot
  backup.ts             progress and settings to and from one JSON file
tests/drills*.test.ts
```

- **Drills don't know about pixels or voices.** A drill gets a generated situation, asks the cockpit
  for an answer in world terms ("a designated track", "a point", "scan settings") and asks the voice
  to play a CallScript. That boundary is what keeps voices and aircraft swappable.
- **Reused from the Trainer:** `stepJet`, the atmosphere and vector maths and the seeded RNG from
  `src/game/sim/`; i18n from `src/i18n/`. The UI is translated; brevity calls stay in English.
- **No dependencies of its own.** Speech synthesis, Web Audio and canvas are built into the browser.

---

## 9. Voice

A call is data, not a string. `calls/format.ts` builds a **CallScript** (`calls/script.ts`): a
speaker and a list of typed segments (a name or callsign with an optional "spoken as" form, brevity
words, a bearing, a range, an altitude, a count, a separator). From one script come the subtitle, the
spoken words (bearings digit by digit, ranges as one number, altitudes in thousands), a cache key and
an estimate of how long the call takes to say.

The voice is behind a provider interface (`voice/provider.ts`): a drill only calls `play(script)` and
waits for `ended` to start the answer timer. Browser text-to-speech is the only provider. Its audio
can't be routed through Web Audio, so the radio effect is a squelch click and hiss played alongside
(`radioFx.ts`) rather than a filter.

Two other providers fit the same interface: a bank of recorded words (the vocabulary is small and
closed, since every call reduces to numbers, brevity words and callsigns), and a cloud voice behind a
small proxy, cached by the script's hash. A cloud voice would send call text to that service, and the
settings would have to say so.

---

## 10. Other aircraft

The radar skills (bars, elevation, cursor altitude coverage, TWS tracks, sort mechanics) are close
enough across the F/A-18C, F-16C and F-15C/E that the Hornet attack format trains them for all three.
What differs most is the map page (Hornet SA, Viper HSD, Eagle TSD) and the wording of procedures.
So a new aircraft would bring two things: a cockpit profile (which displays exist and how they draw
the shared world state) and SOP rule variants (for example how strength 3 or the sort steps are
performed). An F-14 profile would draw a TID and a DDD, perhaps with a pilot/RIO split. Drills ask for
capabilities ("can designate a track", "has a bullseye cursor readout"), never for a specific
display. Only the Hornet exists today.

---

## 11. Not built yet

- **Picture:** moving time modes, a later call that updates the picture, and targeting priority
  beyond "closest".
- **Sort:** "locked NN thousand", late breakouts, the lead's DT2, the other fighter's designation over
  datalink, and elevation coverage producing the "sees one" case.
- **Labels:** five and six groups, lead-trail, opening/closing and weighted, the full Type 3 call with
  the anchor group's bullseye, leading edge and waves.
- **Correlate:** a meld call without a correlation first, and grading speed.
- **Timeline:** the *decide* card (banzai, skate or abort), waiting until its rules are agreed.
- **Make the call (B1):** build a call from chips or type it, with a checker for order, missing parts
  and number grouping; later, spoken answers through speech recognition, off unless the player turns
  it on, since in Chrome it sends audio to Google.
- Clip-bank or cloud voice; other aircraft; shareable seeds and leaderboards.

## 12. Open questions

- Which details on the displays don't match DCS (the `DCS-check` marks in §4).
- How fast the difficulty ladders should move a player from frozen to real time: to be set by feel
  after real use.
- Browser voices differ: numbers and callsigns should be checked on a few of them.
- The drill's own wording for the sort cases the briefs don't cover (§7, Sort) should be checked
  against a squadron's SOP.
