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

/** Radar and display switches shared by the cockpit drills. */
export interface CockpitDifficulty {
  timeMode: TimeMode;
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
  /** Extra hostile groups that are not the called one. */
  distractors: 0 | 1 | 2;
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

export interface DrillDifficulty {
  bullseye: BullseyeDifficulty;
  braa: BraaDifficulty;
  brevity: { tier: 1 | 2 | 3; direction: "termToMeaning" | "meaningToTerm" | "mixed"; speak: boolean };
}

const COCKPIT_DEFAULTS: CockpitDifficulty = {
  timeMode: "frozen",
  timeScale: 1,
  elevationCoverage: false,
  azimuthLimits: true,
  instantScan: false,
  datalink: false,
  controllerDelayS: 4,
  distractors: 1,
};

export const DEFAULT_DIFFICULTY: DrillDifficulty = {
  bullseye: { ...COCKPIT_DEFAULTS, level: 1, mode: "plot", askTrack: false, gradeAgainst: "call" },
  braa: { ...COCKPIT_DEFAULTS, mode: "braa" },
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
