/**
 * A radio call as typed segments, not a string. From one CallScript the app derives the subtitle,
 * the spoken word sequence (one set of number rules for every voice provider) and a cache key, so a
 * clip bank or a cloud voice can replace browser TTS later without touching the drills.
 */
import { bearingText } from "../world/geo.ts";

export type Speaker = "aic" | "lead" | "wing";

export type Segment =
  /** A callsign or name: `text` is shown, `spoken` (if set) is what the voice says. */
  | { kind: "name"; text: string; spoken?: string }
  /** Brevity words or plain words, spoken as written. */
  | { kind: "word"; text: string }
  /** Bearing: three digits, spoken one by one ("two one zero"). */
  | { kind: "bearing"; deg: number }
  /** Range in nm, spoken as one number ("twenty six"). */
  | { kind: "range"; nm: number }
  /** Altitude in thousands of feet ("thirty thousand"). */
  | { kind: "altitude"; k: number }
  /** A count with its noun ("two contacts"). */
  | { kind: "count"; n: number; noun: string }
  /** A pause between parts of the call: a comma in the subtitle. */
  | { kind: "sep" };

export interface CallScript {
  id: string;
  speaker: Speaker;
  /** Who the call is for: own flight, or another flight on the frequency (traffic). */
  forOwnFlight: boolean;
  segments: Segment[];
}

const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0..999 as words ("one hundred twenty six"). */
export function numberWords(n: number): string[] {
  const v = Math.max(0, Math.min(999, Math.round(n)));
  const out: string[] = [];
  const h = Math.floor(v / 100);
  const r = v % 100;
  if (h > 0) out.push(ONES[h] as string, "hundred");
  if (r === 0 && h > 0) return out;
  if (r < 20) out.push(ONES[r] as string);
  else {
    out.push(TENS[Math.floor(r / 10)] as string);
    if (r % 10) out.push(ONES[r % 10] as string);
  }
  return out;
}

/** Digits one by one. */
export const digitWords = (s: string): string[] =>
  [...s].filter((c) => c >= "0" && c <= "9").map((c) => ONES[+c] as string);

/**
 * A name as spoken: an explicit "spoken as" wins; otherwise digits are read one by one, so
 * "VIPER 1-1" becomes "viper one one".
 */
export function nameWords(text: string, spoken?: string): string[] {
  const src = spoken?.trim() ? spoken : text;
  const out: string[] = [];
  for (const tok of src.toLowerCase().split(/[\s\-/]+/)) {
    if (!tok) continue;
    if (/^\d+$/.test(tok)) out.push(...digitWords(tok));
    else out.push(tok);
  }
  return out;
}

/** Word groups: one per part between pauses. Providers join them with short pauses. */
export function spokenPhrases(s: CallScript): string[][] {
  const phrases: string[][] = [[]];
  const cur = () => phrases[phrases.length - 1] as string[];
  for (const seg of s.segments) {
    switch (seg.kind) {
      case "sep":
        if (cur().length) phrases.push([]);
        break;
      case "name":
        cur().push(...nameWords(seg.text, seg.spoken));
        break;
      case "word":
        cur().push(...seg.text.toLowerCase().split(/\s+/).filter(Boolean));
        break;
      case "bearing":
        cur().push(...digitWords(bearingText(seg.deg)));
        break;
      case "range":
        cur().push(...numberWords(seg.nm));
        break;
      case "altitude":
        cur().push(...numberWords(seg.k), "thousand");
        break;
      case "count":
        cur().push(...numberWords(seg.n), seg.noun.toLowerCase());
        break;
    }
  }
  return phrases.filter((p) => p.length > 0);
}

export const spokenWords = (s: CallScript): string[] => spokenPhrases(s).flat();

/** Subtitle text ("VIPER 1, DARKSTAR, SINGLE GROUP BULLSEYE 210, 26, 30 THOUSAND, …"). */
export function subtitle(s: CallScript): string {
  const parts: string[][] = [[]];
  const cur = () => parts[parts.length - 1] as string[];
  for (const seg of s.segments) {
    switch (seg.kind) {
      case "sep":
        if (cur().length) parts.push([]);
        break;
      case "name":
      case "word":
        cur().push(seg.text.toUpperCase());
        break;
      case "bearing":
        cur().push(bearingText(seg.deg));
        break;
      case "range":
        cur().push(String(Math.round(seg.nm)));
        break;
      case "altitude":
        cur().push(`${Math.round(seg.k)} THOUSAND`);
        break;
      case "count":
        cur().push(`${Math.round(seg.n)} ${seg.noun.toUpperCase()}`);
        break;
    }
  }
  return parts
    .filter((p) => p.length)
    .map((p) => p.join(" "))
    .join(", ");
}

/** Stable key for caching generated audio: speaker plus the exact words. */
export function cacheKey(s: CallScript): string {
  const text = `${s.speaker}|${spokenPhrases(s)
    .map((p) => p.join(" "))
    .join(",")}`;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${s.speaker}-${(h >>> 0).toString(16)}`;
}

/** Rough spoken length (s) at rate 1, for providers that cannot report it. */
export const estimateDurationS = (s: CallScript): number =>
  0.36 * spokenWords(s).length + 0.25 * spokenPhrases(s).length;
