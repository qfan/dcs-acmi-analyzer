/** Everything a running drill needs from the app's saved settings. */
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
}
