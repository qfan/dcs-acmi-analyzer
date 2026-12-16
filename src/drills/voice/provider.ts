/**
 * Voice providers. Drills only ever call `play(script)` and wait for `ended`; which engine speaks is
 * a setting. Browser TTS is the only provider today. A clip bank (recorded words joined per
 * segment) or a cloud voice (through a proxy, cached by `cacheKey`) can be added as another
 * provider here: `spokenPhrases` already reduces every call to a small, closed vocabulary.
 */

import { type CallScript, estimateDurationS, spokenPhrases } from "../calls/script.ts";
import type { VoiceSettings } from "../settings/difficulty.ts";
import { RadioFx } from "./radioFx.ts";

export interface Playback {
  started: Promise<void>;
  ended: Promise<void>;
  stop(): void;
}

export interface PlayOptions {
  rate: number;
  volume: number;
  radioFx: boolean;
}

export interface VoiceProvider {
  id: string;
  /** False when this engine cannot speak here (no speechSynthesis); the app then forces subtitles. */
  available: boolean;
  ready(): Promise<void>;
  /** Fetch or render audio for the next set before it starts (no-op for browser TTS). */
  prepare?(scripts: CallScript[]): Promise<void>;
  play(script: CallScript, opts: PlayOptions): Playback;
  stopAll(): void;
}

const done = (): Promise<void> => Promise.resolve();

/** Waits as long as the call would take: used when no speech engine exists. */
export class SilentVoice implements VoiceProvider {
  id = "silent";
  available = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  ready = done;
  play(script: CallScript, opts: PlayOptions): Playback {
    let finish: () => void = () => {};
    const ended = new Promise<void>((res) => {
      finish = res;
    });
    const tm = setTimeout(
      () => {
        this.timers.delete(tm);
        finish();
      },
      (1000 * estimateDurationS(script)) / Math.max(0.5, opts.rate),
    );
    this.timers.add(tm);
    return {
      started: done(),
      ended,
      stop: () => {
        clearTimeout(tm);
        this.timers.delete(tm);
        finish();
      },
    };
  }
  stopAll(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }
}

/** The browser's speechSynthesis. Its audio can't go through Web Audio, so radio effects play alongside. */
export class BrowserTtsVoice implements VoiceProvider {
  id = "browser-tts";
  available = typeof window !== "undefined" && "speechSynthesis" in window;
  private voice: SpeechSynthesisVoice | null = null;
  private fx = new RadioFx();
  private active = new Set<() => void>();

  private voiceURI: string;

  constructor(voiceURI: string) {
    this.voiceURI = voiceURI;
  }

  async ready(): Promise<void> {
    if (!this.available) return;
    const pick = () => {
      const voices = speechSynthesis.getVoices();
      this.voice =
        voices.find((v) => v.voiceURI === this.voiceURI) ??
        voices.find((v) => v.lang === "en-US") ??
        voices.find((v) => v.lang.startsWith("en")) ??
        null;
      return voices.length > 0;
    };
    if (pick()) return;
    await new Promise<void>((res) => {
      const tm = setTimeout(res, 1500);
      speechSynthesis.addEventListener(
        "voiceschanged",
        () => {
          clearTimeout(tm);
          pick();
          res();
        },
        { once: true },
      );
    });
  }

  play(script: CallScript, opts: PlayOptions): Playback {
    let startRes: () => void = () => {};
    let endRes: () => void = () => {};
    const started = new Promise<void>((r) => {
      startRes = r;
    });
    const ended = new Promise<void>((r) => {
      endRes = r;
    });
    // Commas give the short pauses between parts of the call.
    const text = spokenPhrases(script)
      .map((p) => p.join(" "))
      .join(", ");
    const u = new SpeechSynthesisUtterance(text);
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice?.lang ?? "en-US";
    u.rate = opts.rate;
    u.volume = opts.volume;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.active.delete(finish);
      if (opts.radioFx) this.fx.stop(opts.volume);
      startRes();
      endRes();
    };
    this.active.add(finish);
    u.onstart = () => {
      if (opts.radioFx) this.fx.start(opts.volume);
      startRes();
    };
    u.onend = finish;
    u.onerror = finish;
    // Some engines never fire onend; never let a drill hang on the voice.
    setTimeout(finish, 1000 * (estimateDurationS(script) / Math.max(0.5, opts.rate) + 6));
    speechSynthesis.speak(u);
    return {
      started,
      ended,
      stop: () => {
        speechSynthesis.cancel();
        finish();
      },
    };
  }

  stopAll(): void {
    if (!this.available) return;
    speechSynthesis.cancel();
    for (const f of [...this.active]) f();
  }
}

/** The provider for the current settings; falls back to silent timing when TTS is missing. */
export function createVoice(s: VoiceSettings): VoiceProvider {
  const tts = new BrowserTtsVoice(s.voiceURI);
  return tts.available ? tts : new SilentVoice();
}

/** English voices the browser offers, for the voice picker. */
export function englishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
}
