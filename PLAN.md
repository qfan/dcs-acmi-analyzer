# Viewer and analytics: design notes

How the viewer reads Tacview `.acmi` recordings, where real files differ from the published format,
and how it works out who shot and who killed whom when the files don't say.

The code is a clean-room implementation, built from the public ACMI 2.2 specification and from
inspecting real recordings. The Tacview program itself is not reverse-engineered.

---

## 1. What real recordings look like

The parser was built against a collection of 7,231 recordings made over several years: 7,160 from
DCS, the rest from X-Plane, MSFS and FSX. They range from 3 KB to 87 MB zipped.

- Nearly all are `*.zip.acmi` (a zip holding one `*.txt.acmi` entry). A few are plain `*.txt.acmi`,
  and some are empty.
- Every file is `FileVersion=2.2`, written by DCS2ACMI 1.8–1.9, XPL2ACMI, FSX2ACMI or Tacview itself.
- None contains `Event=` or `Parent=`, which the specification defines. So shots and kills have to be
  inferred from movement and timing (§3).
- Plain-text files left behind when the game exited end mid-line, at sizes such as 16,384 or 65,536
  bytes.
- One recording comes with the event log that Tacview exports (fired, hit and destroyed events).
  It is the ground truth that kill inference is scored against.

## 2. Format notes: official spec vs. real files

Reference: https://raia-software-inc.gitbook.io/tacview/technical-documentation/acmi-telemetry-file-format

Real files follow the specification on these points: UTF-8 with BOM; the `FileType`/`FileVersion`
header; `#<seconds>` frames relative to `ReferenceTime`; object IDs are 64-bit hexadecimal
(`3000a01`, `40000001`), so they are stored as strings, never as JS numbers; `-<id>` removes an
object; properties persist until changed; `\,` escapes a comma; `T=` has 3, 5, 6 or 9 components,
and an empty component means "unchanged"; longitude and latitude are offsets from
`ReferenceLongitude`/`ReferenceLatitude`; `Type` is a `+`-joined tag list.

Where the files go beyond the specification or contradict it, and what the parser does:

| # | Observation | Spec says | Handling |
|---|---|---|---|
| 1 | Text values continue onto the next line when a line ends with `\` (multi-paragraph `Comments=`). | Not mentioned | Joined into one value. |
| 2 | DCS2ACMI mixes `T=` forms on one object: a 9-component aircraft sometimes gets 5-component updates (`lon\|lat\|alt\|u\|v`). | "Keep the same notation for an object's lifetime" | Missing components keep their last value, so rotation survives. |
| 3 | `0,AuthenticationKey=…` appears several times mid-file; `PlaybackKey`, `PlaybackDelay` and `AOAUnits` also appear. | Not listed | Unknown properties are kept as raw values. |
| 4 | `Name=` holds DCS internal type names (`FA-18C_hornet`, `AIM_120C`, `weapons.shells.M61_20_PGU28`). | "ICAO/NATO designator" | Shown as written; display names need a mapping table. |
| 5 | No `Event`/`Parent`, so shooters and kills must be inferred. | Defines them | Used when present, inferred otherwise (§3). |
| 6 | Truncated files end mid-line. | Not covered | The cut-off last line is dropped with a warning. |
| 7 | The specification allows 7z containers; none were found. | Allowed | Detected, with a "not supported" message. |
| 8 | The specification doesn't say how a literal backslash is escaped, or whether frames can go backwards. | Data may be out of order | Frames are sorted at the end. |
| 9 | Non-ASCII text (for example Chinese mission names) is common. | UTF-8 | Decoded with a streaming `TextDecoder`. |
| 10 | Unfinished zips: the local header says size 0 and the central directory is missing, but the deflate data is there. Entry names are UTF-8 without the UTF-8 flag. | Not covered | The first entry is inflated directly and the recording flagged incomplete. |
| 11 | DCS2ACMI sometimes removes an aircraft and re-adds it under the same ID 0.02–1 s later, at the same spot with the same name and pilot. | Not covered | The two lives are linked (`previousUid`, `reappearGap`) and never count as a loss. |
| 12 | IDs are recycled for unrelated new objects after longer gaps, mostly bullets and debris in large server recordings. | Not covered | Treated as separate objects. |
| 13 | `LockedTarget` appears in some DCS files, `Registration` in a few. | Defined | Used as extra evidence for kill attribution. |
| 14 | Ships leave altitude empty (`T=lon\|lat\|\|…`), so it is never set. | Not covered | A never-set altitude counts as 0 m. |
| 15 | An aircraft's `Pilot` changes mid-recording when a player changes seats or slots. | Allowed | Credit goes to the pilot at the time of the event. |
| 16 | Protected multiplayer recordings (`PlaybackKey`/`PlaybackDelay` in the header) scramble horizontal positions, while altitude and attitude stay smooth. | Not covered | Not decoded. Scrambled objects are detected, left out of geometry, and a notice says so. |
| 17 | In multiplayer client recordings, objects appear and disappear as they enter and leave the client's view, weapons can first appear mid-flight, and the mission ends with everything removed. | Not covered | A removal needs evidence to count as a loss (§3). |

## 3. Inferring kills

The rules live in `src/analysis/`, with their constants in `RULES` in `src/analysis/analyze.ts`.
A typical case: an AIM-9X appears next to an F-16; three seconds later the missile and a MiG-29
vanish in the same frame, and shrapnel and an ejection seat appear.

1. **Shooter:** `Parent=` if present; otherwise the nearest aircraft, vehicle or ship to the weapon
   when it first appears (within 1.5 km, same coalition preferred; launchers sit 2–70 m away in
   practice). Sub-munitions inherit from a nearby parent weapon. The pilot is the one in the seat at
   launch.
2. **Hit:** when a weapon vanishes, its path is extended to the moment it vanished, and the closest
   approach to each object is computed (targets are extended too if they stopped being sampled).
   Within 60 m counts for missiles, bombs and rockets, 20 m for bullets. A weapon never hits its own
   launcher.
3. **Kill:** a victim disappears (after merging the remove/re-add glitch) and was hit within the
   previous 180 s. The last hit's shooter gets the kill; other shooters are listed as also hitting
   it. Friendly fire is flagged.
4. **Losses without a weapon need evidence:** a collision (two moving aircraft vanish within 1 s and
   100 m) or a crash (sinking at 20 m/s or more, at 20 m MSL or lower while moving, or with an
   ejection). Anything else that vanishes (players leaving, despawns, units leaving a client's view,
   everything removed in the last second, batches of 10 or more at once) is not a loss; it is counted
   in a footnote.
5. **Gun bursts:** rounds from one shooter less than 1 s apart form one burst.

**Against Tacview's own event log** (`tests/fixtures/ground-truth/`, SAMs against TALD decoys):

- Fired: all 122 shots match, with the same shooter and pilot.
- Hits: 40 of Tacview's 44 match. The other 4 differ on purpose: three are SAMs bursting 114–133 m
  from their own launcher ship, and one is a near miss that Tacview's roughly 150 m radius counts,
  though the decoy flew on for 5 s.
- The viewer finds 26 more hits (SAM/decoy interceptions at 3–19 m closest approach) that Tacview
  logs only as "destroyed", because it judges from last-sampled positions up to 250 m apart.

Over the whole collection, analysis adds about 10% to parse time.

## 4. Parser

The pipeline runs in a Web Worker, so a large file never blocks the page: unzip (fflate) →
streaming `TextDecoder` → line splitter (continuation lines, truncation, CRLF, BOM) → parser →
`Recording`.

- IDs are normalised hex strings. An ID that reappears after its removal becomes a new object
  (`life` 1, 2, …).
- `T=` is stored as full state per sample, with empty components meaning unchanged. Longitude and
  latitude are float64 relative to the reference point; altitude, angles, u/v and heading are
  float32. Two updates in one frame keep the last.
- Text properties are stored only when they change. Known numeric properties go into float32 tracks.
  Unknown properties are stored as numbers if they parse, otherwise as text, so nothing is dropped.
- `Event=` is parsed per the specification; `Destroyed` sets `destroyedAt`.
- Lines before the first `#` count as time 0.

The `Recording` model holds the header and global properties, the objects (id, type tags, names,
coalition, spawn and removal times), per-object time series of transforms and numeric properties,
events, and warnings with line numbers.

`pnpm corpus <folder> [--every K] [--jobs N] [--out dir]` parses every recording under a folder and
reports failures, warnings and timings. The largest file in the collection (87 MB zipped, 249 MB of
text) parses in about 14 s.

## 5. Views

- **2D map** (`src/map/`, `src/ui/MapView.tsx`): a canvas map drawn by the viewer itself, with no
  map tiles, so it makes no network requests. The worker projects tracks to flat metres around the
  action (equirectangular; about 0.08% distance error), thins them to at most 4 samples a second,
  and hands them over as typed arrays without copying.
- **3D view** (`src/scene/frame.ts`, `src/ui/Scene3D.tsx`): three.js, loaded only when the view is
  first opened. Like DCS itself it uses a flat earth (X east, Y altitude, Z south), so it suits
  engagements within about 100 km; the 2D map stays for overviews and for devices without WebGL 2.
  Symbols keep a constant size on screen, one instanced draw call per kind, and the scene renders
  only when something changes.
- **Engagement geometry** (`src/map/engagement.ts`, `src/ui/SelectionPanel.tsx`): pick a primary
  object (click or Ctrl+left) and a secondary (Ctrl+right, or "Pick secondary…" on touch) for range,
  closure and time to merge, clock position, ATA, aspect angle, angle off tail and target ATA. The
  camera can follow either object or both. "Show on map" from a kill selects the killer and the
  victim.
- **Settings** (`src/settings/`): units, labels, map options and time format, with built-in unit
  profiles (NATO, Russian, mixed), user profiles and JSON export. They are saved under one
  `localStorage` key per format version (`acmi-viewer.settings.v1`, …). Loading reads the newest key
  the app understands, migrates it forward step by step (`MIGRATIONS` in `schema.ts`) and checks
  every field, so a bad value falls back to its default and a newer version's key is never
  overwritten. To change the format, bump `SETTINGS_VERSION`, add a migration step, and update
  `Settings`, `DEFAULT_SETTINGS` and `sanitize`.

## 6. Tools and dependencies

| Need | Choice | Why |
|---|---|---|
| Package manager | pnpm | `pnpm-workspace.yaml` refuses package versions younger than 24 hours (`minimumReleaseAge`) and blocks install scripts outside an allow-list, which narrows supply-chain risk. |
| Scripts | Node 24+ | Runs `.ts` scripts directly, so no `tsx` or `ts-node`. |
| Build and dev server | Vite | Fast reloads, Web Worker bundling, and static output that can be hosted anywhere. |
| Language | TypeScript, strict | The parser carries many subtle invariants; types catch mistakes early. |
| UI | React | Well understood, good for tables and filters. |
| Unzip | fflate | Small, no dependencies, streams in a worker, handles zip data descriptors. |
| 3D | three.js | Light, and enough for a flat-earth scene. |
| Tests | Vitest | Tokenizer and `T=` edge cases, fixture snapshots, and scoring against Tacview's event log. |
| Lint and format | Biome | One tool instead of ESLint, Prettier and their plugins. |

## 7. Code layout

```
src/
  acmi/        no DOM: container detection (zip, plain, 7z), streaming decode, tokenizer, parser
  analysis/    shooter attribution, hit and kill inference, per-pilot statistics
  worker/      Web Worker entry: file → progress messages → result
  map/         2D map, projection, engagement geometry
  scene/       3D view
  settings/    view settings, profiles, migrations
  ui/          viewer pages and panels
  analytics/   multi-file analytics page
scripts/       corpus runner, dataset builder, headless NPC matches
tests/         unit tests and fixtures
```

Test fixtures in `tests/fixtures/`: a 3 KB recording from the oldest DCS recorder, a truncated
plain-text recording, an unfinished zip, and the ground-truth recording with Tacview's event log.
The large recordings are used only for corpus runs and are not committed.

## 8. Not built yet

- Optional map tiles for the 2D map, and terrain or imagery for the 3D view.
- A table of display names for DCS type names.
- 7z containers.
