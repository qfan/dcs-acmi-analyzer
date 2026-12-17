import { describe, expect, it } from "vitest";
import { BREVITY } from "../src/drills/content/brevity.ts";

// Brevity cards show four meanings (or four terms) side by side. A source or group named in one of
// them, like "(vTF-77 usage)", marks it out from the rest and gives the answer away.
const SOURCE_NAMES =
  /\b(v?TF-?77|AIC|MQT|NATO|USAF|USN|Navy|ATP|AFTTP|SOP|DCS)\b|\busage\b|\b(briefs?|deck|squadron)\b/i;

describe("brevity choices name no source or group", () => {
  it.each(BREVITY.map((b) => [b.term, b] as const))("%s", (_, b) => {
    expect(b.meaning).not.toMatch(SOURCE_NAMES);
    expect(b.term).not.toMatch(SOURCE_NAMES);
  });
});
