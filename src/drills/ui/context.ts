/** Everything a running drill needs from the app's saved settings. */
import type { Focus } from "../focus.ts";
import type { DrillDifficulty, VoiceSettings } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import type { SopProfile } from "../settings/sop.ts";
import type { VoiceProvider } from "../voice/provider.ts";

export interface DrillContext {
  sop: SopProfile;
  names: Names;
  difficulty: DrillDifficulty;
  voiceSettings: VoiceSettings;
  voice: VoiceProvider;
  /** Focused practice on one weak spot, or null for a normal set. */
  focus: Focus | null;
  /** Starts a focused set on one sub-case (from the results screen). */
  practise: (f: Focus) => void;
}
