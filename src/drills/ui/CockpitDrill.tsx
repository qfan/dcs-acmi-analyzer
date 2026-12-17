/**
 * Runs a set of cockpit drill items (Drill 1 "Bullseye", Drill 2 "BRAA to radar", or both mixed): plays the calls,
 * moves the world as the time mode allows, takes the answer on the SA page or the radar, grades it
 * and shows where the group really was.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { V3 } from "../../game/sim/vec.ts";
import { subtitle } from "../calls/script.ts";
import { Ddi, type Osb } from "../cockpit/Ddi.tsx";
import { bScopeLayout, drawRadarAttack, pickTrack, screenToBScope } from "../cockpit/hornet/radarAttack.ts";
import {
  drawSaPage,
  pickSaTrack,
  SA_SCALES_NM,
  type SaMarker,
  type SaViewOpts,
  saCamera,
  saToWorld,
} from "../cockpit/hornet/saPage.ts";
import { type DisplayTrack, displayTracks } from "../cockpit/tracks.ts";
import { type BraaItem, makeBraaItem } from "../gen/braa.ts";
import { type BullseyeItem, makeBullseyeItem } from "../gen/bullseye.ts";
import { extraGroupsFor, nextCallInPicture } from "../gen/followUp.ts";
import { type MixedItem, makeMixedItem } from "../gen/mixed.ts";
import { type Graded, gradeBraa, gradeBullseyePlot, gradeBullseyeReverse } from "../grade.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import {
  type BraaDifficulty,
  type BullseyeDifficulty,
  type CockpitDifficulty,
  LEAD_IN_RANDOM_S,
  type MixedDifficulty,
} from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { ASPECTS, type Aspect, bearingText, CARDINALS, type Cardinal, polarOf } from "../world/geo.ts";
import {
  lineOfSight,
  makeRadar,
  type RadarOptions,
  type RadarState,
  setScan,
  stepRadar,
} from "../world/radar.ts";
import { stepWorld, takeSnapshot, WORLD_DT } from "../world/world.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { newSeed } from "./seed.ts";
import { type Replay, useRetry } from "./useRetry.ts";

/** Calls in a set: 10, or 12 with 3–4 calls per picture so pictures come out whole. */
export const itemsPerSet = (callsPerPicture: number): number => (callsPerPicture >= 3 ? 12 : 10);
const ANSWER_TIMEOUT_S = 60;

export type CockpitKind = "bullseye" | "braa" | "mixed";
/** What one item asks for: a mixed set has both. */
type ItemKind = "bullseye" | "braa";

/** lead: the new picture is up and the call hasn't started (see LeadIn). */
type Phase = "lead" | "call" | "answer" | "feedback" | "done";
/** What the left DDI is asking for right now. */
type Step = "place" | "track" | "reverse" | "designate" | "find" | "aspect" | "none";

interface Run {
  index: number;
  /** How to draw this item again: its seed and sub-case weights (bullseye 8, then BRAA 4). */
  replay: Replay;
  /** Which call this is on the current picture (0 = a new picture), and the groups called so far. */
  picture: number;
  called: string[];
  kind: ItemKind;
  item: BullseyeItem | BraaItem;
  radar: RadarState;
  saCursor: { x: number; y: number } | null;
  radCursor: { azDeg: number; rangeNm: number };
  tdc: "sa" | "radar";
  saScale: number;
  acc: number;
  lastFrame: number;
  ownCallEndedAt: number | null;
  answerStartedAt: number;
  repeats: number;
  placed: { point: V3; trackId: string | null } | null;
  designated: string | null;
  markers: SaMarker[];
  truthIds: string[];
  answerId: string | null;
  token: number;
}

const isBullseye = (it: BullseyeItem | BraaItem): it is BullseyeItem => "octant" in it;

function radarOpts(d: CockpitDifficulty, aspectMode: boolean): RadarOptions {
  if (aspectMode) return { elevationCoverage: false, azimuthLimits: false, instantScan: true };
  return {
    elevationCoverage: d.elevationCoverage,
    azimuthLimits: d.azimuthLimits,
    instantScan: d.instantScan,
  };
}

function saView(kind: CockpitKind, d: CockpitDifficulty, scale: number): SaViewOpts {
  if (kind === "bullseye" || kind === "mixed") {
    const lvl = (d as BullseyeDifficulty | MixedDifficulty).level;
    return {
      center: lvl === 1 ? "bulls" : "own",
      orientation: lvl <= 2 ? "north" : "heading",
      scaleNm: scale,
      bullsRings: lvl === 1,
      cursorReadout: lvl <= 3,
    };
  }
  return { center: "own", orientation: "heading", scaleNm: scale, bullsRings: false, cursorReadout: true };
}

function tracksFor(run: Run, datalink: boolean, reverse: boolean): DisplayTrack[] {
  const tracks = displayTracks(run.item.world, run.radar, datalink);
  if (reverse) {
    // The group to read out is always shown, as if the controller had pointed it out.
    for (const id of groupMembers(run.item.world, run.item.targetGid)) {
      const c = run.item.world.contacts.find((k) => k.id === id);
      if (c && !tracks.some((x) => x.id === id))
        tracks.push({
          id,
          pos: { ...c.jet.pos },
          hdgDeg: (c.jet.hdg * 180) / Math.PI,
          source: "datalink",
          hostile: true,
          friendly: false,
        });
    }
  }
  return tracks;
}
/** Personal-best key: one per drill and the settings that change how hard it is. */
function baseSetKey(kind: CockpitKind, dd: DrillContext["difficulty"]): string {
  if (kind === "bullseye")
    return `bullseye:${dd.bullseye.mode}:L${dd.bullseye.level}:${dd.bullseye.timeMode}`;
  if (kind === "braa")
    return `braa:${dd.braa.mode}:${dd.braa.elevationCoverage ? "elev" : "flat"}:${dd.braa.timeMode}`;
  const m = dd.mixed;
  return `mixed:${m.bullseyePct}:L${m.level}:${m.elevationCoverage ? "elev" : "flat"}:${m.timeMode}`;
}

/** Personal-best key, with the calls per picture when more than one. */
export function setKey(kind: CockpitKind, dd: DrillContext["difficulty"]): string {
  const n = dd[kind].callsPerPicture;
  const aspectOnly = kind === "braa" && dd.braa.mode === "aspect";
  return n > 1 && !aspectOnly ? `${baseSetKey(kind, dd)}:x${n}` : baseSetKey(kind, dd);
}

export function CockpitDrill({
  kind,
  ctx: dc,
  progress,
  onExit,
}: {
  kind: CockpitKind;
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const d: BullseyeDifficulty | BraaDifficulty | MixedDifficulty =
    kind === "bullseye" ? dc.difficulty.bullseye : kind === "braa" ? dc.difficulty.braa : dc.difficulty.mixed;
  const mixed = kind === "mixed";
  // Bullseye grading settings; a mixed set grades bullseye items as plain placement against the call.
  const bd: Pick<BullseyeDifficulty, "askTrack" | "gradeAgainst"> | null =
    kind === "bullseye" ? dc.difficulty.bullseye : mixed ? { askTrack: false, gradeAgainst: "call" } : null;
  const aspectMode = kind === "braa" && dc.difficulty.braa.mode === "aspect";
  const reverseMode = kind === "bullseye" && dc.difficulty.bullseye.mode === "reverse";
  const ropts = useMemo(() => radarOpts(d, aspectMode), [d, aspectMode]);
  // Aspect-only items have no call, so each is its own picture.
  const perPicture = aspectMode ? 1 : d.callsPerPicture;
  const ITEMS_PER_SET = itemsPerSet(perPicture);
  // Misses can be retried only when each call has a picture of its own: a follow-up call depends
  // on the picture before it.
  const canRetry = perPicture === 1;
  const retry = useRetry<Replay>();
  const total = retry.queue?.length ?? ITEMS_PER_SET;
  // Each set draws from a new seed, so Again doesn't repeat the set just played.
  const baseSeed = useRef(newSeed());

  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const tokenRef = useRef(0);

  const [phase, setPhase] = useState<Phase>("call");
  const [step, setStep] = useState<Step>("none");
  const [results, setResults] = useState<ItemResult[]>([]);
  const resultsRef = useRef<ItemResult[]>([]);
  resultsRef.current = results;
  const [graded, setGraded] = useState<Graded | null>(null);
  const [subs, setSubs] = useState<string[]>([]);
  const [revInput, setRevInput] = useState({ b: "", r: "" });
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [, setTick] = useState(0);
  const phaseRef = useRef<Phase>("call");
  phaseRef.current = phase;
  /** Starts the call when the player says Ready (lead-in "ready"). */
  const beginRef = useRef<(() => void) | null>(null);

  const showSubsLive = dc.voiceSettings.subtitles || !dc.voice.available;

  // ----- items -----
  const startItem = useCallback(
    (index: number, replay?: Replay) => {
      const token = ++tokenRef.current;
      dc.voice.stopAll();
      const seed = replay?.seed ?? baseSeed.current + index * 7919;
      const bw = replay ? replay.weights.slice(0, 8) : subCaseWeights(progress, "bullseye", 8, dc.focus);
      const rw = replay ? replay.weights.slice(8) : subCaseWeights(progress, "braa", 4, dc.focus);
      const prev = runRef.current;
      // Another call on the same picture, while it has calls left and an uncalled group suits. A set
      // always opens on a new picture.
      const follow =
        !replay && prev && index > 0 && prev.picture + 1 < perPicture
          ? nextCallInPicture(
              { kind: prev.kind, item: prev.item } as MixedItem,
              prev.called,
              kind,
              seed,
              d,
              dc.names,
              dc.sop,
              dc.difficulty.mixed.bullseyePct,
            )
          : null;
      // A new picture holds a group for each of its calls, plus the uncalled ones.
      const gd = { ...d, distractors: extraGroupsFor({ ...d, callsPerPicture: perPicture as 1 }) };
      const made: { kind: ItemKind; item: BullseyeItem | BraaItem } = follow
        ? follow
        : kind === "bullseye"
          ? {
              kind,
              item: makeBullseyeItem(
                seed,
                { ...dc.difficulty.bullseye, distractors: gd.distractors },
                dc.names,
                dc.sop,
                bw,
              ),
            }
          : kind === "braa"
            ? {
                kind,
                item: makeBraaItem(
                  seed,
                  { ...dc.difficulty.braa, distractors: gd.distractors },
                  dc.names,
                  dc.sop,
                  rw,
                ),
              }
            : makeMixedItem(seed, { ...dc.difficulty.mixed, distractors: gd.distractors }, dc.names, dc.sop, {
                bullseye: bw,
                braa: rw,
              });
      const item = made.item;
      const radar = prev?.radar ?? makeRadar();
      // Same picture: the radar keeps what it has built up.
      if (!follow) radar.tracks.clear();
      radar.lsId = null;
      if (!prev && kind === "bullseye") setScan(radar, { azWidthDeg: 140, bars: 4 });
      if (!prev && mixed) setScan(radar, { azWidthDeg: 80, bars: 4 });
      if (!prev) radar.rangeScaleNm = kind === "braa" ? 40 : 80;
      const run: Run = {
        index,
        replay: { seed, weights: [...bw, ...rw] },
        picture: follow && prev ? prev.picture + 1 : 0,
        called: follow && prev ? [...prev.called, item.targetGid] : [item.targetGid],
        kind: made.kind,
        item,
        radar,
        saCursor: null,
        radCursor: prev?.radCursor ?? { azDeg: 0, rangeNm: radar.rangeScaleNm / 2 },
        tdc: kind === "braa" ? "radar" : "sa",
        saScale: prev?.saScale ?? (kind === "braa" ? 40 : 80),
        acc: 0,
        lastFrame: performance.now(),
        ownCallEndedAt: null,
        answerStartedAt: performance.now(),
        repeats: 0,
        placed: null,
        designated: null,
        markers: [],
        truthIds: [],
        answerId: null,
        token,
      };
      if (aspectMode) {
        const first = groupMembers(item.world, item.targetGid)[0] ?? null;
        stepRadar(radar, item.world, 0.01, ropts);
        radar.lsId = first;
        run.designated = first;
      }
      runRef.current = run;
      // A mixed set doesn't say which kind of call is coming: the player finds out from the call.
      const firstStep: Step = mixed ? "find" : kind === "bullseye" ? "place" : "designate";
      setGraded(null);
      setRevInput({ b: "", r: "" });
      // Reverse mode reads out a shown group: no call, which would speak the answer.
      setSubs(showSubsLive && !reverseMode ? item.calls.map(subtitle) : []);
      if (item.calls.length === 0 || reverseMode) {
        run.ownCallEndedAt = performance.now();
        setPhase("answer");
        setStep(reverseMode ? "reverse" : aspectMode ? "aspect" : firstStep);
        return;
      }
      setStep(firstStep);
      const begin = () => {
        if (tokenRef.current !== token || phaseRef.current !== "lead") return;
        beginRef.current = null;
        phaseRef.current = "call";
        setPhase("call");
        void playCalls();
      };
      const playCalls = async () => {
        await dc.voice.ready();
        for (const call of item.calls) {
          if (tokenRef.current !== token) return;
          const pb = dc.voice.play(call, {
            rate: dc.voiceSettings.rate,
            volume: dc.voiceSettings.volume,
            radioFx: dc.voiceSettings.radioFx,
          });
          await pb.ended;
          if (tokenRef.current !== token) return;
          if (call.forOwnFlight && run.ownCallEndedAt === null) run.ownCallEndedAt = performance.now();
        }
        if (tokenRef.current === token && phaseRef.current === "call") setPhase("answer");
      };
      phaseRef.current = "lead";
      setPhase("lead");
      beginRef.current = null;
      if (d.leadIn === "none") begin();
      else if (d.leadIn === "ready") beginRef.current = begin;
      else {
        const [lo, hi] = LEAD_IN_RANDOM_S;
        window.setTimeout(begin, (lo + Math.random() * (hi - lo)) * 1000);
      }
    },
    [kind, mixed, d, perPicture, dc, progress, ropts, aspectMode, reverseMode, showSubsLive],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per mounted set
  useEffect(() => {
    startItem(0);
    return () => {
      tokenRef.current++;
      dc.voice.stopAll();
    };
  }, []);

  // ----- answering -----
  const finish = useCallback(
    (g: Graded, extraMarkers: SaMarker[] = []) => {
      const run = runRef.current;
      if (!run || phaseRef.current === "feedback" || phaseRef.current === "done") return;
      tokenRef.current++;
      dc.voice.stopAll();
      const now = performance.now();
      const timeS = run.ownCallEndedAt === null ? 0 : Math.max(0, (now - run.ownCallEndedAt) / 1000);
      const subCase = "octant" in run.item ? run.item.octant : run.item.subCase;
      const r: ItemResult = { score: g.score, timeS, subCase, correct: g.correct, drill: run.kind };
      if (canRetry && !g.correct) retry.miss(run.replay);
      if (!retry.queue) recordItem(progress, run.kind, r);
      run.truthIds = g.truthIds;
      run.markers = [
        ...(g.truthCall ? [{ pos: g.truthCall, kind: "truth" as const }] : []),
        ...(g.truthNow && (d.timeMode !== "frozen" || !g.truthCall)
          ? [{ pos: g.truthNow, kind: "truthNow" as const }]
          : []),
        ...extraMarkers,
      ];
      setGraded(g);
      if (!reverseMode) setSubs(run.item.calls.map(subtitle));
      setResults((rs) => [...rs, r]);
      setPhase("feedback");
      setStep("none");
    },
    [dc, progress, d.timeMode, reverseMode, retry.queue, retry.miss, canRetry],
  );

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= total) {
      {
        const s = summarize(resultsRef.current);
        const key = setKey(kind, dc.difficulty);
        const best = !retry.queue && !dc.focus && recordSet(progress, key, s);
        saveProgress(progress);
        setSummary({ s, best });
      }
      setPhase("done");
      return;
    }
    startItem(run.index + 1, retry.queue?.[run.index + 1]);
  }, [kind, dc, progress, startItem, total, retry.queue]);

  const placeAnswer = useCallback(
    (point: V3, trackId: string | null) => {
      const run = runRef.current;
      if (!run || !isBullseye(run.item) || !bd) return;
      run.placed = { point, trackId };
      run.answerId = trackId;
      if (bd.askTrack) {
        setStep("track");
        setTick((x) => x + 1);
        return;
      }
      const g = gradeBullseyePlot(
        run.item,
        { point, trackId, track: null },
        {
          gradeAgainst: bd.gradeAgainst,
          askTrack: false,
          repeats: run.repeats,
        },
      );
      finish(g, [{ pos: point, kind: "answer" }]);
    },
    [bd, finish],
  );

  const chooseTrack = useCallback(
    (c: Cardinal) => {
      const run = runRef.current;
      if (!run?.placed || !isBullseye(run.item) || !bd) return;
      const g = gradeBullseyePlot(
        run.item,
        { ...run.placed, track: c },
        {
          gradeAgainst: bd.gradeAgainst,
          askTrack: true,
          repeats: run.repeats,
        },
      );
      finish(g, [{ pos: run.placed.point, kind: "answer" }]);
    },
    [bd, finish],
  );

  const submitReverse = useCallback(() => {
    const run = runRef.current;
    if (!run || !isBullseye(run.item)) return;
    const b = Number.parseInt(revInput.b, 10);
    const r = Number.parseInt(revInput.r, 10);
    if (!Number.isFinite(b) || !Number.isFinite(r)) return;
    finish(gradeBullseyeReverse(run.item, b % 360, r));
  }, [revInput, finish]);

  const designate = useCallback(
    (id: string) => {
      const run = runRef.current;
      if (run?.kind !== "braa" || aspectMode) return;
      run.designated = id;
      run.answerId = id;
      if (run.radar.tracks.has(id)) run.radar.lsId = id;
      setStep("aspect");
      setTick((x) => x + 1);
    },
    [aspectMode],
  );

  const chooseAspect = useCallback(
    (a: Aspect) => {
      const run = runRef.current;
      if (!run || isBullseye(run.item)) return;
      finish(gradeBraa(run.item, { trackId: run.designated, aspect: a }, dc.sop, run.repeats));
    },
    [dc.sop, finish],
  );

  /**
   * Mixed sets: the player clicked the group they think was called. A bullseye item takes it as a
   * placement; a BRAA item needs a track (then asks the aspect), and an empty spot is a miss.
   */
  const found = useCallback(
    (point: V3, trackId: string | null) => {
      const run = runRef.current;
      if (!run) return;
      if (isBullseye(run.item)) return placeAnswer(point, trackId);
      if (trackId) return designate(trackId);
      run.answerId = null;
      finish(gradeBraa(run.item, { trackId: null, aspect: null }, dc.sop, run.repeats), [
        { pos: point, kind: "answer" },
      ]);
    },
    [placeAnswer, designate, finish, dc.sop],
  );

  const skip = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    const ids = groupMembers(run.item.world, run.item.targetGid);
    finish({
      score: 0,
      correct: false,
      truthIds: ids,
      truthNow: takeSnapshot(run.item.world).pos.get(ids[0] ?? ""),
    });
  }, [finish]);

  const sayAgain = useCallback(() => {
    const run = runRef.current;
    // Reverse mode has no call: a repeat would speak the answer.
    if (!run || reverseMode || phaseRef.current !== "answer") return;
    const own = run.item.ownCall;
    if (!own) return;
    run.repeats++;
    setTick((x) => x + 1);
    dc.voice.stopAll();
    dc.voice.play(own, {
      rate: dc.voiceSettings.rate,
      volume: dc.voiceSettings.volume,
      radioFx: dc.voiceSettings.radioFx,
    });
  }, [dc, reverseMode]);

  const answering = phase === "call" || phase === "answer";

  const datalinkOn = d.datalink && !aspectMode;
  // In the Bullseye drill the radar is silent: the skill is placing the call, not matching a radar track.
  const radarSilent = kind === "bullseye";
  // A mixed set reads the same cockpit for both kinds of call: radar on, SA view by level.
  const currentTracks = useCallback(
    (run: Run) => tracksFor(run, datalinkOn, reverseMode),
    [datalinkOn, reverseMode],
  );

  // ----- per-frame loop: world, radar, drawing -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - run.lastFrame) / 1000);
      run.lastFrame = now;
      const ph = phaseRef.current;
      const mode = d.timeMode;
      const moving =
        !aspectMode &&
        (ph === "call" || ph === "answer") &&
        (mode === "realtime" ||
          mode === "traffic" ||
          (mode === "freezeAfterCall" && run.ownCallEndedAt === null));
      if (moving) {
        run.acc += dt * d.timeScale;
        const n = Math.floor(run.acc / WORLD_DT);
        if (n > 0) {
          stepWorld(run.item.world, n * WORLD_DT);
          run.acc -= n * WORLD_DT;
        }
      }
      if (ph !== "done" && !radarSilent) stepRadar(run.radar, run.item.world, dt, ropts);
      if (aspectMode && run.designated) run.radar.lsId = run.designated;
      if (
        ph === "answer" &&
        run.ownCallEndedAt !== null &&
        (now - run.ownCallEndedAt) / 1000 > ANSWER_TIMEOUT_S
      )
        skip();

      const tracks = currentTracks(run);
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world: run.item.world,
            radar: run.radar,
            radarOpts: ropts,
            radarSilent,
            tracks,
            view: saView(kind, d, run.saScale),
            cursor: run.saCursor,
            tdc: run.tdc === "sa",
            markers: ph === "feedback" ? run.markers : [],
            highlightIds:
              ph === "feedback"
                ? run.truthIds
                : reverseMode
                  ? groupMembers(run.item.world, run.item.targetGid)
                  : [],
            answerId: run.answerId,
          });
      }
      if (radRef.current) {
        const [c, w, h] = fitCanvas(radRef.current);
        if (c)
          drawRadarAttack(c, w, h, {
            world: run.item.world,
            radar: run.radar,
            opts: ropts,
            tracks,
            cursor: run.radCursor,
            tdc: run.tdc === "radar",
            silent: radarSilent,
            readouts: saView(kind, d, run.saScale).cursorReadout,
            truthIds: ph === "feedback" ? run.truthIds : undefined,
            answerId: run.answerId,
          });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [d, kind, ropts, aspectMode, reverseMode, skip, currentTracks, radarSilent]);

  // ----- pointer input -----
  const onSaMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.world, saView(kind, d, run.saScale));
    run.saCursor = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
    run.tdc = "sa";
  };
  const onSaClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run || !answering) return;
    const r = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const cam = saCamera(r.width, r.height, run.item.world, saView(kind, d, run.saScale));
    const id = pickSaTrack(cam, currentTracks(run), sx, sy);
    if (kind === "braa") {
      if (id && step === "designate") designate(id);
      return;
    }
    if (step !== "place" && step !== "find") return;
    const p = saToWorld(cam, sx, sy);
    const tr = id ? currentTracks(run).find((x) => x.id === id) : undefined;
    (step === "find" ? found : placeAnswer)(tr ? { ...tr.pos } : { x: p.x, y: p.y, z: 0 }, id);
  };
  const onRadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height);
    const p = screenToBScope(L, run.radar, e.clientX - r.left, e.clientY - r.top);
    run.radCursor = {
      azDeg: Math.max(-70, Math.min(70, p.azDeg)),
      rangeNm: Math.max(0, Math.min(run.radar.rangeScaleNm, p.rangeNm)),
    };
    run.tdc = "radar";
  };
  const onRadClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height);
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const id = pickTrack(L, run.item.world, run.radar, currentTracks(run), sx, sy);
    if (id && answering && kind === "braa" && step === "designate") {
      designate(id);
      return;
    }
    if (id && answering && step === "find") {
      const tr = currentTracks(run).find((x) => x.id === id);
      if (tr) found({ ...tr.pos }, id);
      return;
    }
    if (id && run.radar.tracks.has(id)) {
      run.radar.lsId = id;
      return;
    }
    // Empty space: slew the scan centre to the cursor.
    setScan(run.radar, { azCenterDeg: screenToBScope(L, run.radar, sx, sy).azDeg });
  };

  // ----- radar and SA pushbuttons -----
  const radar = runRef.current?.radar;
  const bump = (fn: (r: RadarState) => void) => {
    const run = runRef.current;
    if (!run) return;
    fn(run.radar);
    setTick((x) => x + 1);
  };
  const cycle = <T,>(xs: readonly T[], v: T, dir = 1): T =>
    xs[(xs.indexOf(v) + dir + xs.length) % xs.length] as T;
  const elevStep = (deg: number) =>
    bump((r) => setScan(r, { elevDeg: Math.round((r.elevDeg + deg) * 2) / 2 }));
  const rangeStep = (dir: 1 | -1) =>
    bump((r) => {
      const i = r.spec.rangeScalesNm.indexOf(r.rangeScaleNm) + dir;
      const v = r.spec.rangeScalesNm[Math.max(0, Math.min(r.spec.rangeScalesNm.length - 1, i))];
      if (v) r.rangeScaleNm = v;
    });
  const saStep = (dir: 1 | -1) => {
    const run = runRef.current;
    if (!run) return;
    const i = SA_SCALES_NM.indexOf(run.saScale as (typeof SA_SCALES_NM)[number]) + dir;
    run.saScale = SA_SCALES_NM[Math.max(0, Math.min(SA_SCALES_NM.length - 1, i))] ?? run.saScale;
    setTick((x) => x + 1);
  };

  // ----- keyboard -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const run = runRef.current;
      if (!run) return;
      if (e.target instanceof HTMLInputElement) {
        if (e.key === "Enter") submitReverse();
        return;
      }
      const ph = phaseRef.current;
      if (e.key === "Escape") return onExit();
      if (ph === "lead" && (e.key === "Enter" || e.key === " ") && beginRef.current) {
        e.preventDefault();
        return beginRef.current();
      }
      if (ph === "feedback" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      if (ph !== "call" && ph !== "answer") return;
      if (e.key === "r" || e.key === "R") return sayAgain();
      if (e.key === "Tab") {
        e.preventDefault();
        run.tdc = run.tdc === "sa" ? "radar" : "sa";
        return;
      }
      const fine = e.shiftKey ? 2 : 0.5;
      if (e.key === "w" || e.key === "W" || e.key === "PageUp") return elevStep(fine);
      if (e.key === "s" || e.key === "S" || e.key === "PageDown") return elevStep(-fine);
      const digit = Number.parseInt(e.key, 10);
      if (step === "aspect" && digit >= 1 && digit <= 4) return chooseAspect(ASPECTS[digit - 1] as Aspect);
      if (step === "track" && digit >= 1 && digit <= 8) return chooseTrack(CARDINALS[digit - 1] as Cardinal);
      if (e.key.startsWith("Arrow") && run.tdc === "radar") {
        e.preventDefault();
        const dAz = e.key === "ArrowLeft" ? -2 : e.key === "ArrowRight" ? 2 : 0;
        const dR =
          e.key === "ArrowUp"
            ? run.radar.rangeScaleNm / 40
            : e.key === "ArrowDown"
              ? -run.radar.rangeScaleNm / 40
              : 0;
        run.radCursor = {
          azDeg: Math.max(-70, Math.min(70, run.radCursor.azDeg + dAz)),
          rangeNm: Math.max(0, Math.min(run.radar.rangeScaleNm, run.radCursor.rangeNm + dR)),
        };
      }
      if (
        e.key === "Enter" &&
        run.tdc === "radar" &&
        ((kind === "braa" && step === "designate") || step === "find")
      ) {
        // Designate the track nearest the cursor.
        let best: string | null = null;
        let bd2 = Number.POSITIVE_INFINITY;
        for (const tr of currentTracks(run)) {
          const los = lineOfSight(run.item.world, tr.pos);
          const dd = Math.hypot((los.azDeg - run.radCursor.azDeg) / 5, los.rangeNm - run.radCursor.rangeNm);
          if (dd < bd2) {
            bd2 = dd;
            best = tr.id;
          }
        }
        const tr = currentTracks(run).find((x) => x.id === best);
        if (tr && bd2 < 4) step === "find" ? found({ ...tr.pos }, tr.id) : designate(tr.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ----- left DDI content -----
  const run = runRef.current;
  const prompt =
    step === "place"
      ? t("drills.cockpit.promptPlace")
      : step === "track"
        ? t("drills.cockpit.promptTrack")
        : step === "reverse"
          ? t("drills.cockpit.promptReverse")
          : step === "designate"
            ? t("drills.cockpit.promptDesignate")
            : step === "find"
              ? t("drills.cockpit.promptFind")
              : step === "aspect"
                ? t("drills.cockpit.promptAspect")
                : "";

  let feedback: string[] = [];
  if (phase === "feedback" && graded && run) {
    const w = run.item.world;
    const ownBe = polarOf(w.bulls, w.own.jet.pos);
    feedback = [
      graded.correct
        ? t("drills.cockpit.correct", { score: graded.score })
        : t("drills.cockpit.wrong", { score: graded.score }),
    ];
    if (mixed)
      feedback.push(t(run.kind === "bullseye" ? "drills.cockpit.wasBullseye" : "drills.cockpit.wasThreat"));
    if (graded.errNm !== undefined)
      feedback.push(t("drills.cockpit.missBy", { nm: graded.errNm.toFixed(1) }));
    const truth = graded.truthCall ?? graded.truthNow;
    if (truth) {
      const be = polarOf(w.bulls, truth);
      const fromOwn = polarOf(w.own.jet.pos, truth);
      feedback.push(
        t("drills.cockpit.groupWas", {
          be: `${bearingText(be.bearingDeg)}/${Math.round(be.rangeNm)}`,
          braa: `${bearingText(fromOwn.bearingDeg)}/${Math.round(fromOwn.rangeNm)}`,
        }),
      );
      feedback.push(
        t("drills.cockpit.ownWas", { be: `${bearingText(ownBe.bearingDeg)}/${Math.round(ownBe.rangeNm)}` }),
      );
    }
    if (graded.truthTrack && bd?.askTrack)
      feedback.push(t("drills.cockpit.trackWas", { track: graded.truthTrack }));
    if (graded.truthAspect) feedback.push(t("drills.cockpit.aspectWas", { aspect: graded.truthAspect }));
    // The displays mark answers by shape as well as colour; say which shape is which.
    feedback.push(t("drills.cockpit.legend"));
  }

  const radarOsbs: {
    top: (Osb | null)[];
    bottom: (Osb | null)[];
    left: (Osb | null)[];
    right: (Osb | null)[];
  } = {
    top: [null, null, { label: radarSilent ? "SIL" : "TWS", active: true }, null, null],
    bottom: [
      radar
        ? {
            label: `AZ ${radar.azWidthDeg}`,
            title: t("drills.cockpit.osbAz"),
            onClick: () => bump((r) => setScan(r, { azWidthDeg: cycle(r.spec.azWidthsDeg, r.azWidthDeg) })),
          }
        : null,
      radar
        ? {
            label: `${radar.bars}B`,
            title: t("drills.cockpit.osbBars"),
            onClick: () => bump((r) => setScan(r, { bars: cycle(r.spec.barOptions, r.bars) })),
          }
        : null,
      {
        label: "CTR",
        title: t("drills.cockpit.osbCenter"),
        onClick: () => bump((r) => setScan(r, { azCenterDeg: 0 })),
      },
      null,
      null,
    ],
    left: [
      { label: "▲", title: t("drills.cockpit.osbRangeUp"), onClick: () => rangeStep(1) },
      { label: "▼", title: t("drills.cockpit.osbRangeDown"), onClick: () => rangeStep(-1) },
      null,
      {
        label: "EL▲",
        title: t("drills.cockpit.osbElevUp"),
        onClick: () => elevStep(0.5),
        disabled: !ropts.elevationCoverage,
      },
      {
        label: "EL▼",
        title: t("drills.cockpit.osbElevDown"),
        onClick: () => elevStep(-0.5),
        disabled: !ropts.elevationCoverage,
      },
    ],
    right: [],
  };

  if (phase === "done" && summary) {
    return (
      <SetResults
        drill={kind}
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          baseSeed.current = newSeed();
          setResults([]);
          setSummary(null);
          runRef.current = null;
          retry.stop();
          startItem(0);
        }}
        retry={
          canRetry
            ? {
                active: retry.queue !== null,
                missed: retry.missed(),
                start: () => {
                  const q = retry.start();
                  if (!q[0]) return;
                  setResults([]);
                  setSummary(null);
                  runRef.current = null;
                  startItem(0, q[0]);
                },
              }
            : undefined
        }
        onExit={onExit}
        ctx={dc}
      />
    );
  }

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t(`drills.menu.${kind}.title`)}</span>
            <SetCounter index={run?.index ?? 0} of={total} scores={results.map((r) => r.score)} />
          </div>
          {perPicture > 1 && run && (
            <p className="dr-status">
              {t(run.picture === 0 ? "drills.cockpit.newPicture" : "drills.cockpit.samePicture", {
                k: run.picture + 1,
                n: perPicture,
              })}
            </p>
          )}
          {phase === "lead" && (
            <p className="dr-status">
              {t(d.leadIn === "ready" ? "drills.cockpit.standByReady" : "drills.cockpit.standBy")}
            </p>
          )}
          {phase === "call" && <p className="dr-status">{t("drills.cockpit.listening")}</p>}
          {subs.length > 0 && (
            <div className="dr-subs">
              {subs.map((s, i) => (
                <p
                  // biome-ignore lint/suspicious/noArrayIndexKey: calls in play order
                  key={i}
                  className={run?.item.calls[i]?.forOwnFlight ? "own" : "other"}
                >
                  {s}
                </p>
              ))}
            </div>
          )}
          {answering && <p className="dr-prompt">{prompt}</p>}
          {answering && step === "track" && (
            <div className="dr-chips">
              {CARDINALS.map((c, i) => (
                <button type="button" key={c} onClick={() => chooseTrack(c)}>
                  <kbd>{i + 1}</kbd> {c}
                </button>
              ))}
            </div>
          )}
          {answering && step === "aspect" && (
            <div className="dr-chips">
              {ASPECTS.map((a, i) => (
                <button type="button" key={a} onClick={() => chooseAspect(a)}>
                  <kbd>{i + 1}</kbd> {a}
                </button>
              ))}
            </div>
          )}
          {answering && step === "reverse" && (
            <div className="dr-reverse">
              <label>
                {t("drills.cockpit.bearing")}
                <input
                  inputMode="numeric"
                  maxLength={3}
                  value={revInput.b}
                  onChange={(e) => setRevInput((v) => ({ ...v, b: e.target.value.replace(/\D/g, "") }))}
                  // biome-ignore lint/a11y/noAutofocus: the answer field is the whole task
                  autoFocus
                />
              </label>
              <label>
                {t("drills.cockpit.range")}
                <input
                  inputMode="numeric"
                  maxLength={3}
                  value={revInput.r}
                  onChange={(e) => setRevInput((v) => ({ ...v, r: e.target.value.replace(/\D/g, "") }))}
                />
              </label>
              <button type="button" className="dr-primary" onClick={submitReverse}>
                {t("drills.cockpit.submit")}
              </button>
            </div>
          )}
          {phase === "feedback" && (
            <div className="dr-feedback">
              {feedback.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          )}
          <div className="dr-panel-foot">
            {answering && !reverseMode && run?.item.ownCall && (
              <button
                type="button"
                onClick={sayAgain}
                disabled={phase !== "answer"}
                title={t("drills.cockpit.sayAgainHint")}
              >
                {t("drills.cockpit.sayAgain")}
                {run.repeats > 0 && ` (${run.repeats})`}
              </button>
            )}
            {phase === "lead" && d.leadIn === "ready" && (
              <button type="button" className="dr-primary" onClick={() => beginRef.current?.()}>
                {t("drills.cockpit.ready")}
              </button>
            )}
            {answering && (
              <button type="button" onClick={skip}>
                {t("drills.cockpit.skip")}
              </button>
            )}
            {phase === "feedback" && (
              <button type="button" className="dr-primary" onClick={next}>
                {run && run.index + 1 >= total ? t("drills.cockpit.finish") : t("drills.cockpit.next")}
              </button>
            )}
            <button type="button" onClick={onExit}>
              {t("drills.cockpit.quit")}
            </button>
          </div>
        </div>
      </Ddi>
      <Ddi name={t("drills.cockpit.rightDdi")} className="dr-right" {...radarOsbs}>
        <canvas ref={radRef} className="dr-canvas" onPointerMove={onRadMove} onPointerDown={onRadClick} />
      </Ddi>
      <Ddi
        name={t("drills.cockpit.ampcd")}
        className="dr-ampcd"
        left={[
          { label: "▲", title: t("drills.cockpit.osbScaleUp"), onClick: () => saStep(1) },
          { label: "▼", title: t("drills.cockpit.osbScaleDown"), onClick: () => saStep(-1) },
        ]}
      >
        <canvas ref={saRef} className="dr-canvas" onPointerMove={onSaMove} onPointerDown={onSaClick} />
      </Ddi>
    </div>
  );
}
