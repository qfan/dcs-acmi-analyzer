/** Per-drill difficulty and voice settings, saved per browser. */
import { settingsBlock } from "./store.ts";

/**
 * How the world moves around a call:
 * - frozen: stops at the controller's snapshot; only rounding error is left.
 * - freezeAfterCall: moves while the call plays (and during the controller's delay), then stops.
 * - realtime: keeps moving while you answer.
 * - traffic: real time, plus calls to other flights on the same frequency.
 */
export type TimeMode = "frozen" | "freezeAfterCall" | "realtime" | "traffic";
export const TIME_MODES: TimeMode[] = ["frozen", "freezeAfterCall", "realtime", "traffic"];

/**
 * Time to read the picture before the call:
 * - random: the call comes unannounced, LEAD_IN_RANDOM_S after the new item appears.
 * - ready: the call waits for the player's "Ready".
 * - none: the call starts at once.
 * The world holds still meanwhile, so the call still matches the picture; the radar keeps scanning.
 */
export type LeadIn = "random" | "ready" | "none";
export const LEAD_INS: LeadIn[] = ["random", "ready", "none"];
export const LEAD_IN_RANDOM_S: readonly [number, number] = [3, 8];

/** Radar and display switches shared by the cockpit drills. */
export interface CockpitDifficulty {
  timeMode: TimeMode;
  leadIn: LeadIn;
  /** World speed in the moving modes. */
  timeScale: 0.5 | 1;
  /** Off: every contact within azimuth and range shows; no antenna elevation work. */
  elevationCoverage: boolean;
  /** Off: the whole ±70° shows, whatever the scan width. */
  azimuthLimits: boolean;
  /** On: contacts paint every frame instead of when the B-sweep passes. */
  instantScan: boolean;
  /** On: the controller's and wingman's tracks show on the SA page and as off-board radar tracks. */
  datalink: boolean;
  /** Seconds the controller's picture is old when the call starts (moving modes only). */
  controllerDelayS: number;
  /** Extra hostile groups that are never called (0–2 in the menu). */
  distractors: number;
  /**
   * Calls on one picture before the next: ownship, bullseye and groups stay, and the controller
   * calls another group each time. 1 = a new picture every call.
   */
  callsPerPicture: 1 | 2 | 3 | 4;
}

export interface BullseyeDifficulty extends CockpitDifficulty {
  /** 1: training view (north-up, centred on bulls) … 4: heading-up SA page without the cursor readout. */
  level: 1 | 2 | 3 | 4;
  mode: "plot" | "reverse";
  askTrack: boolean;
  /** Grade a placed point against where the group was when called, or where it is now. */
  gradeAgainst: "call" | "now";
}

export interface BraaDifficulty extends CockpitDifficulty {
  mode: "braa" | "aspect";
}

/**
 * Mixed calls: each item is either a bullseye call (group outside threat range) or a THREAT BRAA
 * call (inside it), drawn at random. Telling which reference the call uses is part of the task.
 */
export interface MixedDifficulty extends CockpitDifficulty {
  /** Chance (percent, 0–100 in steps of 10) that an item is a bullseye call; the rest are BRAA threats. */
  bullseyePct: number;
  /** SA page view for the whole set: 2 north-up, 3 the real SA page, 4 without the cursor readout. */
  level: 2 | 3 | 4;
}

/** Drill 3, Picture: a Type 2 picture of 2–3 groups; place them, then answer one question. */
export interface PictureDifficulty {
  groups: "2" | "3" | "mixed";
  /** Place a marker for each group on the SA page. */
  place: boolean;
  /** Answer one question about the picture (closest, heavy, highest). At least one of the two is on. */
  question: boolean;
  /** SA page view: 2 north-up, 3 the real SA page, 4 without the cursor readout. */
  level: 2 | 3 | 4;
  /** On: the groups show as datalink tracks, and a marker snaps to the track it is put on. */
  datalink: boolean;
  leadIn: LeadIn;
}

/** Drill 5, Sort: a melded group on the radar; shoot your sort contract and make the right call. */
export interface SortDifficulty {
  role: "lead" | "wing" | "random";
  /** basic: azimuth, range and altitude sorts. all: also single contact, strength 3 and disagreements. */
  cases: "basic" | "all";
  /** Seconds to answer, or 0 for no limit. */
  timerS: 0 | 5 | 8;
  /** Show the sort rules before each item, contacts hidden, until Ready; the clock starts then. */
  briefing: boolean;
}

/** Drill 4, Labels: name the shape of a 2–4 group picture shown on the SA page, or build it from the call. */
export interface LabelsDifficulty {
  /** "4": wall, ladder or box of four. Mixed: any of them, four-group pictures included. */
  groups: "2" | "3" | "4" | "mixed";
  /** SA page view: 2 north-up, 3 the real heading-up SA page. */
  level: 2 | 3;
  /** Recognise: name the label. Build: place the groups the label call describes. Mixed: either. */
  mode: "recognise" | "build" | "mixed";
}

/** Drill 6, Correlate: does a radar contact match the controller's BRAA call, or are you clean? */
export interface CorrelateDifficulty {
  /** Show the radar cursor's bearing and range from ownship (off: read them off the scope). */
  readouts: boolean;
  /** After a correct designation, set the scan so the called group is in coverage (the meld). */
  meld: boolean;
}

/** Drill 8, Timeline: the order and meaning of the steps, time between steps at a closure, crank direction. */
export interface TimelineDifficulty {
  cards: "steps" | "closure" | "crank" | "mixed";
}

/** "Threat to me?": from a bullseye call and your own position, the group's BRAA, side or aspect. */
export interface ThreatDifficulty {
  ask: "braa" | "side" | "aspect" | "mixed";
}

export interface DrillDifficulty {
  bullseye: BullseyeDifficulty;
  braa: BraaDifficulty;
  mixed: MixedDifficulty;
  picture: PictureDifficulty;
  sort: SortDifficulty;
  labels: LabelsDifficulty;
  correlate: CorrelateDifficulty;
  timeline: TimelineDifficulty;
  threat: ThreatDifficulty;
  brevity: { tier: 1 | 2 | 3; direction: "termToMeaning" | "meaningToTerm" | "mixed"; speak: boolean };
}

const COCKPIT_DEFAULTS: CockpitDifficulty = {
  timeMode: "frozen",
  leadIn: "random",
  timeScale: 1,
  elevationCoverage: false,
  azimuthLimits: true,
  instantScan: false,
  datalink: false,
  controllerDelayS: 4,
  distractors: 1,
  callsPerPicture: 1,
};

export const DEFAULT_DIFFICULTY: DrillDifficulty = {
  bullseye: { ...COCKPIT_DEFAULTS, level: 1, mode: "plot", askTrack: false, gradeAgainst: "call" },
  braa: { ...COCKPIT_DEFAULTS, mode: "braa" },
  mixed: { ...COCKPIT_DEFAULTS, bullseyePct: 50, level: 3 },
  picture: { groups: "mixed", place: true, question: true, level: 3, datalink: false, leadIn: "random" },
  sort: { role: "random", cases: "all", timerS: 8, briefing: true },
  labels: { groups: "mixed", level: 3, mode: "recognise" },
  correlate: { readouts: true, meld: false },
  timeline: { cards: "mixed" },
  threat: { ask: "mixed" },
  brevity: { tier: 1, direction: "mixed", speak: false },
};

export const difficultyStore = settingsBlock<DrillDifficulty>("bvr-drills.difficulty.v1", DEFAULT_DIFFICULTY);

export interface VoiceSettings {
  provider: "browser-tts";
  /** SpeechSynthesisVoice.voiceURI, or "" for the first English voice. */
  voiceURI: string;
  rate: number;
  volume: number;
  radioFx: boolean;
  /** Off by default: hear the call, read it only after answering. */
  subtitles: boolean;
}

export const DEFAULT_VOICE: VoiceSettings = {
  provider: "browser-tts",
  voiceURI: "",
  rate: 1.1,
  volume: 1,
  radioFx: true,
  subtitles: false,
};

export const voiceStore = settingsBlock<VoiceSettings>("bvr-drills.voice.v1", DEFAULT_VOICE);
