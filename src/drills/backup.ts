/**
 * A backup of everything the drills keep in the browser (progress and all settings) as one JSON
 * file, so practice can move to another browser or computer.
 */
import { type Progress, sanitizeProgress } from "./progress.ts";
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_VOICE,
  type DrillDifficulty,
  type VoiceSettings,
} from "./settings/difficulty.ts";
import { DEFAULT_NAMES, type Names } from "./settings/names.ts";
import { DEFAULT_SOP, type SopProfile } from "./settings/sop.ts";
import { mergeDefaults } from "./settings/store.ts";

const APP = "bvr-drills";
const VERSION = 1;

export interface Backup {
  progress: Progress;
  sop: SopProfile;
  names: Names;
  difficulty: DrillDifficulty;
  voice: VoiceSettings;
}

export function makeBackup(b: Backup, now = new Date()): string {
  return JSON.stringify({ app: APP, version: VERSION, savedAt: now.toISOString(), ...b }, null, 2);
}

/**
 * Reads a backup file. Each part is merged over today's defaults, so a backup from an older version
 * still loads; the caller applies its usual sanitizers. Returns null for anything that isn't a
 * drills backup.
 */
export function parseBackup(text: string): Backup | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.app !== APP || typeof o.version !== "number" || o.version > VERSION) return null;
  return {
    progress: sanitizeProgress(o.progress),
    sop: mergeDefaults(DEFAULT_SOP, o.sop),
    names: mergeDefaults(DEFAULT_NAMES, o.names),
    difficulty: mergeDefaults(DEFAULT_DIFFICULTY, o.difficulty),
    voice: mergeDefaults(DEFAULT_VOICE, o.voice),
  };
}
