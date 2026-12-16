# Tacview ACMI Web Viewer

A browser-only viewer and analyser for Tacview `.acmi` recordings. Recordings are opened and analysed
entirely in the browser; nothing is uploaded anywhere.

It has four pages, with an app switcher at the top of each to move between them:

- **`index.html`: single-file viewer.** Open one recording to see a map, the kill log, shots and
  optional missile analytics for that recording. The last file you open is kept in your browser
  (IndexedDB), so refreshing the page reopens it; "Close & forget" removes it.
- **`analytics.html`: multi-file analytics.** Load many recordings (or a saved dataset bundle) for
  missile statistics, fitted missile flyout models and the BVR timeline validator.
- **`game.html`: BVR Trainer.** A top-down F/A-18C vs F/A-18C beyond-visual-range training game
  (see `GAME_PLAN.md`): 1v1 or 2v2 against an NPC at Easy, Normal or Hard, NPC vs NPC to watch,
  and two drills. Radar warning receiver, optional fog of war, onboard missile timers; every
  aircraft, missile and radar number is editable under Parameters. A fight can be exported as an
  `.acmi` file, opened straight in the viewer, or both. The numbers are simplified game values, not
  real-world or DCS data. The new-game dialog opens on arrival and can be closed (Esc or ×) to
  reach the rest of the page.
- **`drills.html`: BVR Drills.** Short, repeatable sets of quick items for single BVR skills
  (see `DRILLS_PLAN.md`), on F/A-18C-style displays: a radar attack page, an SA page and a status
  panel. Calls are spoken by the browser's text-to-speech, with optional subtitles.
  - **Bullseye:** hear a bullseye call and place the group on the SA page, or read one out.
  - **BRAA to radar:** hear a threat BRAA call, find the group on the radar, call its aspect.
  - **Mixed calls:** bullseye and BRAA calls at a ratio you set, several calls per picture.
  - **Picture:** hear a Type 2 picture of 2–3 groups, place each group, then answer a question
    about it (closest, heavy, highest). Either part can be turned off.
  - **Sort:** a melded group on the radar as lead or wingman; shoot your sort contract and make
    the right call, against an optional timer. An optional rules card comes before each item.
  - **Labels:** 2–4 groups on the SA page; name the Type 3 label (azimuth, range, wall, ladder,
    vic, champagne, box) and see the label call with its dimensions. In build mode it runs the other way:
    you get the label call ("3 GROUPS VIC 12 DEEP, 14 WIDE") and place the groups yourself.
  - **Correlate:** hear a BRAA call while your radar and SA page show several groups; click the
    group it describes, or answer CLEAN when nothing on your scope is within the SOP's correlation
    tolerance. A near-miss decoy sits just outside it. With Meld on, you then set the antenna,
    scan and cursor so the called group is in your radar's coverage.
  - **Timeline:** a range and a closure rate; say which timeline step is due (commit, tactical,
    meld, employ, crank, defend) from your own SOP ranges, how many seconds to a step, or which
    way to crank after the shot.
  - **Brevity:** brevity words and their meanings, as flash cards.

  Every drill has difficulty settings, adapts to what you miss, and keeps personal bests. A "weak
  spots" panel at the top of the menu lists what you missed most recently, with a button to
  practise each. Next to each best, a small line shows your last 12 set scores at those settings.
  Callsigns, SOP numbers (such as threat range) and the voice are set in dialogs. Settings and progress stay
  in your browser (`localStorage`). Right and wrong answers are marked with ✓/✗ and line styles,
  not colour alone. The procedures follow community AIC and BVR briefs, written in our own words;
  check them against your own squadron's SOP.

## Requirements

- [Node.js](https://nodejs.org/) 24 or newer
- [pnpm](https://pnpm.io/) 12 (`corepack enable` picks the version pinned in `package.json`)

## Development

```bash
pnpm install
```

```bash
pnpm dev
```

The dev server prints a local URL; the other pages are at `/analytics.html` (or run
`pnpm dev:analytics`), `/game.html` and `/drills.html`.

Checks:

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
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
   ```

   ```bash
   pnpm build
   ```

3. **Upload the contents of the `dist/` folder.** That folder is the whole website:

   ```text
   dist/
   ├── index.html        single-file viewer (the page visitors land on)
   ├── analytics.html    multi-file analytics
   ├── game.html         BVR Trainer game
   ├── drills.html       BVR Drills
   ├── assets/           scripts, workers and styles (file names carry a content hash)
   └── samples/          the sample recordings behind the "Load sample" buttons (copied from public/)
   ```

   Copy everything *inside* `dist/` to the folder on your web server where the viewer should live,
   for example `https://example.com/` or `https://example.com/tools/tacview/`.

   To check a build locally before uploading, run `pnpm preview`.

### Hosting notes

- **Any subfolder works.** All links and asset paths are relative (`base: "./"` in
  `vite.config.ts`), so the same `dist/` works at a site's root or at any depth of subfolder, with no
  rebuild or configuration.
- **Any static web server works.** There is no server-side code, and the site makes no requests to
  other sites. The server only needs to send `.js` files as JavaScript, which every common server does.
- **It must be served over HTTP(S).** Opening `dist/index.html` straight from disk (`file://`) does
  not work, because browsers block the module scripts and web workers it uses.
- **Replace the old files on each release.** Asset names change with every build, so delete the
  previous release's `assets/` folder when uploading (or upload into an empty folder) to avoid
  leaving stale files behind.
- **Removing the sample files.** `samples/` is about 9 MB. If you don't want to host it, delete
  `dist/samples/` before uploading; only the "Load sample" buttons stop working.

## License and disclaimer

Released under the [BSD Zero Clause License (0BSD)](LICENSE): use it for anything, no attribution
required. The bundled dependencies (React, three.js, fflate) keep their own MIT licenses; the built site
ships their texts in `third-party-licenses.txt` and links to it from the page footer.

This is an unofficial project. It is **not affiliated with, endorsed by, or sponsored by** Eagle
Dynamics (DCS World) or Raia Software (Tacview). DCS World and Tacview are trademarks of their
respective owners.

The BVR Trainer is a game, not a simulation: its aircraft, missile, radar and AI behaviour are
simplified estimates, not real-world or DCS World data. The BVR Drills' displays only resemble the
F/A-18C's, and their procedures are one reading of community briefs, not an official standard.

Most of the code was written by AI coding assistants (Claude Code and Google Antigravity) under human
direction. It is provided as-is, without warranty.
