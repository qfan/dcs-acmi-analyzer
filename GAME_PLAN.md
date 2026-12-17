# BVR Trainer: design

A browser game for practising DCS-style beyond-visual-range (BVR) fights from a top-down view. Both
sides fly the F/A-18C with the AIM-120C, so only tactics differ. The models are point masses tuned
toward measurements from real DCS recordings; there is no cockpit and no detailed flight model. The
goal is to make the few decisions that matter in a BVR fight (when to shoot, when to crank, when to
go cold, when to defend) easy to see and to practise.

---

## 1. How it plays

- **Scenarios:** a head-on duel, 2v1, 2v2, 4v2 and 6v6, a 6v6 demo to watch, and two short drills
  (defend a long shot; support your own shot). Each can be flown against the NPC at Easy, Normal or
  Hard, or left to two NPCs. Most can also be played online (see
  [MULTIPLAYER_PLAN.md](MULTIPLAYER_PLAN.md)).
- **Orders, not stick and throttle:** select a jet and click or drag a heading, RTS-style. Throttle
  (idle, MIL, AB) and turn effort are separate choices, so energy management is visible. Named
  manoeuvres (crank, notch, pump, hot) are flown relative to a chosen threat. An altitude order and
  a side view handle the vertical.
- **Time:** real time with pause and 1–16× compression. Auto-pause can stop the fight on the events
  that call for a decision: an enemy launch, a pitbull, a seeker lock on your RWR, a lost datalink,
  a radar contact gained or lost, a missile ending. An optional "pause every N seconds" gives a
  turn-based feel.
- **What you see:** your radar picture, an RWR ring on each of your jets, and onboard estimates of
  your missiles' time to pitbull and to impact. Fog of war is optional; with it on you see only what
  your side's sensors show, and missiles never show on radar.
- **After the fight:** export it as an `.acmi` file, open it straight in the viewer, or both, so it
  can be debriefed with the same tools as a DCS recording.

Every aircraft, missile, radar and countermeasure number is editable in the Parameters dialog and
saved in the browser.

## 2. The simulation

The sim (`src/game/sim/`) is plain TypeScript with no DOM. It runs in a Web Worker in the browser,
in Node for tests and NPC batches, and on the host's browser in online play.

- **Deterministic.** The world is a function of its starting state, the commands it receives, the
  step count and a seed. Replays, auto-pause, turn mode and the NPC's look-ahead depend on this.
  Fixed step of 0.02 s.
- **Flat local metres** (east, north, altitude), like DCS's flat map. The `.acmi` writer converts to
  longitude and latitude around a reference point.
- **Jets** (`aircraft.ts`): a 3-DOF point mass. Lift is split between turning and climbing within
  the g available; turn rate is g·√(n²−1)/V, and induced drag grows with n², so a hard turn bleeds
  energy. An altitude-hold autopilot flies to the ordered altitude, with the climb angle set by the
  turn mode. Low-speed protection stops a zoom before the minimum speed. Hard deck 1,000 ft, ceiling
  50,000 ft; reaching the ground loses the jet.
- **Atmosphere** (`atmosphere.ts`): ISA density, and true, calibrated and Mach conversions
  (compressible pitot formula, Rayleigh above Mach 1). The panel shows Mach with KCAS and KTAS.
- **Missile** (`missile.ts`): a 3D point mass with motor thrust, drag cd(M)·ρ·v² and induced drag.
  It flies these phases:
  - *datalink:* the shooter's radar holds the target, so the missile gets its true position;
  - *inertial:* no datalink, so it flies to the extrapolated last-known position;
  - *search:* its own estimate of range to target falls to the pitbull range (10 nm), and the seeker
    looks in a cone around where it expects the target;
  - *tracking:* terminal proportional navigation; the shooter is no longer needed;
  - *lost:* the seeker never found the target, or lost it.

  Midcourse guidance is biased proportional navigation by default, with predicted-intercept and pure
  pursuit as options, plus a range-scaled loft for long shots. The motor burns out and the missile
  is spent at 120 s or below 200 kt true airspeed. These mechanics are what make "go cold and drop
  the lock" and "beat the pitbull" work without special cases.
- **Radar and RWR** (`knowledge.ts`): 80 nm detection inside a ±60° gimbal, and a 70 nm TWS lock,
  the only lock in the game, needed to shoot and for the datalink. The scan is stabilised to the
  horizon. The RWR shows radar scans and active seekers; there is no launch warning.
- **Launch zone** (`wez.ts`): Rmax and Rne come from fast-forwarding the same missile model, and
  count only arrivals at Mach 0.9 or faster.
- **Notch and chaff** (`countermeasures.ts`): a target beaming a radar that looks down at it can
  break the track, with an effect that grows as its radial speed falls below 100 kt. Chaff and flares
  are drawn but have no effect by default.
- **End of fight:** waits while any missile can still kill, then calls the result after a few
  seconds.

## 3. The NPC

`src/game/ai/doctrine.ts` flies BVR doctrine from its own side's radar picture, RWR and missile
timers, never from the true state: commit, shoot at a fraction of Rmax, crank, pump, defend,
re-commit. Skill levels differ in reaction time, shot discipline and how cleanly they defend.

Altitude tactics (a Hold Spd climb while committing, a dive when defending) are built but off by
default. In NPC-vs-NPC batches they made things worse: climbing cost the NPC, and any defensive dive
made almost every missile miss, because the NPC's shot ranges assume the target holds course and
altitude.

`node scripts/botmatch.ts` runs headless NPC-vs-NPC batches for tuning and comparing skills.

## 4. Calibration data

The models were tuned against measurements from real DCS recordings, made with the analytics page's
tools.

### 4.1 AIM-120C

`fitMissileModels()` on `public/samples/bvr-sample-pack.json` (214 shots, 52 kills):

- Motor: a 7.0 s boost at about 146 m/s² (about 15 g along the flight path), no sustain; peak about
  Mach 3.6.
- Drag per Mach band (1/m, `a = cd·ρ·v²`): below M0.9 6.3e-5; 0.9–1.2 8.7e-5; 1.2–1.6 9.4e-5;
  1.6–2.2 8.2e-5; 2.2–3.0 6.8e-5; above 3.0 5.8e-5. Induced drag factor 499, lift limit 9.5e-4
  (capped at 40 g).
- Loft (median apex gain over launch altitude): 2,800 ft for 10–20 nm shots, 9,600 ft for 20–30 nm,
  15,400 ft for 30–40 nm.
- Kills arrive at a median Mach 1.34; the slowest 10% arrive near Mach 0.9, which is where "still
  lethal" is set.
- Replaying the fit against the recorded flights gives a median error of 0.025 Mach at the end of
  the coast, but a 90th-percentile error of 0.57 Mach: typical flyouts are right, unusual ones less so.

Reach (co-altitude, both at Mach 0.9, arriving at Mach 0.9 or faster):

| Altitude | Head-on, direct | Head-on, lofted | Target turns cold at launch |
|---:|---:|---:|---:|
| 5,000 ft | 15.9 nm | 20.4 nm | 5.1 nm |
| 15,000 ft | 21.6 nm | 41.4 nm | 7.2 nm |
| 25,000 ft | 29.8 nm | 54.7 nm | 11.5 nm |
| 35,000 ft | 41.6 nm | 61.9 nm | 23.8 nm |
| 45,000 ft | 58.5 nm | 67.9 nm | 33.2 nm |

The long-range loft bins have few shots; refitting on a larger collection of recordings
(`pnpm analytics:dataset`) would firm them up.

### 4.2 F/A-18C

From 49 recordings (131 F/A-18C objects, about 6.6 hours of flight in half-second samples). These
are percentiles of what pilots actually flew, a target for tuning rather than the true edges of the
envelope.

| Altitude | Max g (p99) | Best instantaneous turn (p99) | Sustained turn (rough) | Energy loss at ≥4 g (median Ps) | Level acceleration (p90 Ps) |
|---|---|---|---|---|---|
| 0–10k ft | ≈8.1 g at M0.6–1.0 | 24–28°/s at M0.4–0.5; 15°/s at M0.9 | ≈10–15°/s | −100 to −215 m/s | +110 to +140 m/s at M0.7–0.9 |
| 10–20k ft | ≈7.0–7.6 g | 20–24°/s at M0.5–0.7; 12–13°/s at M0.9–1.1 | ≈7–10°/s | −75 to −235 m/s | +90 to +135 m/s |
| 20–30k ft | ≈5–6 g (lift-limited) | 14–23°/s at M0.5–0.7; 10°/s at M0.9+ | ≈4–8°/s | −125 to −365 m/s | +100 to +125 m/s |
| 30k+ ft | ≈4–4.7 g | 8–10°/s | ≈3°/s | −375 to −465 m/s | +110 m/s |

The highest speed actually reached (p99.5) is Mach 1.07–1.15 depending on altitude.

## 5. Code layout

```
src/game/
  sim/        deterministic world, jets, missiles, sensors, launch zone, countermeasures, scenarios
  ai/         the NPC
  engine/     runs the sim in a worker; sessions, time control, auto-pause, snapshots
  net/        online play: relay client, relay list, message batching
  ui/         page, map, controls, lobby, parameters dialog
  acmi.ts     fight → .acmi
scripts/botmatch.ts   headless NPC-vs-NPC batches
```

## 6. Known gaps

- The NPC's shot ranges assume a non-manoeuvring target, so its altitude tactics stay off until
  they allow for dives.
- In NPC batches Hard does not reliably beat Normal; the skill levels need rebalancing.
- Jets in level afterburner keep accelerating past Mach 1.4 at altitude, while the recordings top out
  near Mach 1.1–1.15; supersonic drag needs work.
- No look-down clutter beyond the notch rule ("notch low" is not modelled), and chaff has no effect.
- No end-of-fight debrief inside the game; the `.acmi` export and the viewer fill that role.

The game is a trainer for decisions, not a DCS replica: notch, chaff and seeker behaviour in DCS are
opaque and change between patches, so they are kept simple and tunable here.
