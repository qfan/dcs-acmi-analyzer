# Tacview ACMI Web Viewer and BVR training tools

Browser tools for DCS World pilots who fly beyond-visual-range (BVR) air combat: a viewer and
analyser for Tacview `.acmi` recordings, a top-down BVR training game, and short drills for the
procedural skills of a BVR fight. Everything runs in the browser. Recordings are read locally and
never uploaded.

## The pages

### Viewer (`index.html`)

Open one recording to see a 2D map or 3D view with playback, the kill log, every shot and, optionally,
missile analytics for that recording. The last file you open is kept in the browser (IndexedDB), so a
refresh reopens it; "Close & forget" removes it. [PLAN.md](PLAN.md) describes how recordings are read
and how kills are inferred.

### Analytics (`analytics.html`)

Load many recordings, or a saved dataset bundle, for missile statistics across all of them, fitted
missile flyout models and a check of each engagement against a BVR timeline.

### BVR Trainer (`game.html`)

A top-down F/A-18C vs F/A-18C game that teaches the shape of a BVR fight: 1v1 or 2v2 against an NPC
at three skill levels, two NPCs to watch, or online against friends. It has a radar warning
receiver, optional fog of war and missile timers, and every aircraft, missile and radar number can be
edited. A fight can be exported as an `.acmi` file or opened straight in the viewer. Its numbers are
simplified game values, not real-world or DCS data. [GAME_PLAN.md](GAME_PLAN.md) describes the
design and [MULTIPLAYER_PLAN.md](MULTIPLAYER_PLAN.md) the online play.

### BVR Drills (`drills.html`)

Short sets of quick items, each training one skill that has to become automatic and that a player
meets only a few times in a real fight. The displays are F/A-18C-style: the radar attack format, the
SA page and a panel for answers. Calls are spoken by the browser's text-to-speech, with optional
subtitles. [DRILLS_PLAN.md](DRILLS_PLAN.md) describes the design.

| Drill | What it trains |
|---|---|
| **Bullseye** | Turning a bullseye call into a spot on the heading-up SA page, and reading a contact's bullseye position back. |
| **BRAA to radar** | Finding a threat BRAA call on the radar and naming the group's aspect. |
| **Mixed calls** | Telling bullseye and BRAA calls apart by ear, with several calls about one picture. |
| **Threat to me?** | Working out from a bullseye call, with no scope, where the group is from you: its BRAA, which side of your nose it is on, or its aspect to you. |
| **Picture** | Holding a Type 2 picture of several groups long enough to place them all, then answering a question about it. |
| **Sort** | The section's sort contract, as lead or wingman: which contact you shoot and what, if anything, you say. |
| **Labels** | Type 3 labels (azimuth, range, wall, ladder, vic, champagne, box): naming the shape of a picture, or building the picture from a label call. |
| **Correlate** | Deciding whether a contact on your scope is the group the controller called, or calling clean; then setting the antenna and scan to meld. |
| **Timeline** | The order of the BVR timeline's steps and what each one means, how little time a given closure leaves between two steps, and which way to crank after a shot. |
| **Brevity** | Brevity words and their meanings. |

Each drill has its own difficulty settings, gives more items on what you miss, and keeps personal
bests and a short history of recent scores. The end of each set lists what you missed, and most
drills let you retry those items straight away. The menu lists your current weak spots, and a map
of every case in each drill shows which ones are known, shaky or not yet seen. You can
practise one in a focused set, where most items are that case, or run a short session that takes the
top weak spot of up to three drills in turn. Focused sets don't count toward your bests. Callsigns,
the SOP numbers the drills grade against (threat range, correlation tolerance and so on) and the
voice can all be changed. Settings and progress are kept in the browser, and the Progress dialog
saves them to a backup file that another browser can load. The procedures follow community AIC and
BVR briefs, written in our own words; check them against your squadron's SOP.

The pages are available in English, French and Simplified Chinese.

## Running it locally

You need [Node.js](https://nodejs.org/) 24 or newer and [pnpm](https://pnpm.io/) 12
(`corepack enable` picks the version pinned in `package.json`).

```bash
pnpm install
pnpm dev
```

The dev server prints a local URL. The other pages are at `/analytics.html`, `/game.html` and
`/drills.html`.

Checks:

```bash
pnpm typecheck
pnpm test
pnpm lint
```

To tune the BVR Trainer's NPC, play headless NPC-vs-NPC batches (scenario `duel` or `2v2`, skills
`easy`, `normal` or `hard`) and compare the outcome rates:

```bash
node scripts/botmatch.ts --scenario duel --blue normal --red hard --alt 25000 --n 40
```

## Making a release

1. Start from a clean checkout of the commit you want to release and install exactly the locked
   dependencies:

   ```bash
   pnpm install --frozen-lockfile
   ```

2. Run the tests, then build. `pnpm build` type-checks first and stops if that fails.

   ```bash
   pnpm test
   pnpm build
   ```

3. Upload the contents of the `dist/` folder. That folder is the whole website:

   ```text
   dist/
   ├── index.html        viewer (the page visitors land on)
   ├── analytics.html    multi-file analytics
   ├── game.html         BVR Trainer
   ├── drills.html       BVR Drills
   ├── assets/           scripts, workers and styles (file names carry a content hash)
   └── samples/          the sample recordings behind the "Load sample" buttons
   ```

   Copy everything inside `dist/` to the folder on your web server where the site should live. To
   check a build before uploading, run `pnpm preview`.

### Hosting notes

- **Any folder works.** All links and asset paths are relative, so the same `dist/` works at a
  site's root or in any subfolder, with no rebuild.
- **Any static web server works.** There is no server-side code. The server only needs to send `.js`
  files as JavaScript. The only requests to other sites are the Trainer's connections to its
  relays, made when a player opens online play.
- **It must be served over HTTP(S).** Opening `dist/index.html` from disk (`file://`) does not work,
  because browsers block the module scripts and web workers it uses.
- **Replace the old files on each release.** Asset names change with every build, so upload into an
  empty folder, or delete the previous `assets/` folder first.
- **The samples are optional.** `samples/` is about 9 MB. Delete `dist/samples/` before uploading if
  you don't want to host it; only the "Load sample" buttons stop working.

The relay for online play is deployed separately; see [game/server/README.md](game/server/README.md).

## License and disclaimer

Released under the [BSD Zero Clause License (0BSD)](LICENSE): use it for anything, no attribution
required. The bundled dependencies (React, three.js, fflate, i18next) keep their own MIT licenses;
the built site ships their texts in `third-party-licenses.txt` and links to it from the page footer.

This is an unofficial project. It is not affiliated with, endorsed by, or sponsored by Eagle
Dynamics (DCS World) or Raia Software (Tacview). DCS World and Tacview are trademarks of their
respective owners.

The BVR Trainer is a game, not a simulation: its aircraft, missile, radar and AI behaviour are
simplified estimates. The BVR Drills' displays only resemble the F/A-18C's, and their procedures are
one reading of community briefs, not an official standard.

Most of the code was written by AI coding assistants under human direction. It is provided as-is,
without warranty.
