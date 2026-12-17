/**
 * Brevity terms for Drill 9, tiered like the vTF-77 control contracts: tier 1 is the Type 1 list,
 * tier 2 adds the Type 2 words, tier 3 adds section words from the BVR briefs. Meanings are short
 * paraphrases in our own words; brevity is English on the radio, so this list is not translated.
 * Words from the briefs whose exact meaning we could not confirm are left out until checked.
 */
export interface BrevityTerm {
  term: string;
  tier: 1 | 2 | 3;
  meaning: string;
}

export const BREVITY: BrevityTerm[] = [
  // Tier 1: Type 1 control.
  {
    term: "ALPHA CHECK",
    tier: 1,
    meaning:
      "Request or confirmation of bearing and range to a point (usually bullseye), to check navigation.",
  },
  { term: "ANGELS", tier: 1, meaning: "Altitude of a friendly aircraft, in thousands of feet." },
  { term: "BOGEY", tier: 1, meaning: "A contact whose identity is not known." },
  { term: "BANDIT", tier: 1, meaning: "An aircraft identified as enemy; not by itself clearance to fire." },
  {
    term: "HOSTILE",
    tier: 1,
    meaning: "A contact identified as enemy that may be engaged under the rules in force.",
  },
  {
    term: "BOGEY DOPE",
    tier: 1,
    meaning: "Request for the position of the nearest or a named group, usually answered in BRAA.",
  },
  { term: "FOX THREE", tier: 1, meaning: "Launch of an active radar-guided missile." },
  { term: "FOX TWO", tier: 1, meaning: "Launch of an infrared-guided missile." },
  { term: "FOX ONE", tier: 1, meaning: "Launch of a semi-active radar-guided missile." },
  { term: "HOT", tier: 1, meaning: "Heading toward you or the stated point (small target aspect)." },
  { term: "COLD", tier: 1, meaning: "Heading away from you or the stated point." },
  {
    term: "MERGED",
    tier: 1,
    meaning: "Friendly and enemy aircraft have come together in the same visual arena.",
  },
  { term: "BUDDY SPIKE", tier: 1, meaning: "My RWR shows a friendly aircraft's radar locked on me." },
  {
    term: "RAYGUN",
    tier: 1,
    meaning:
      "I have a radar lock on an unknown aircraft at this position; friendlies say BUDDY SPIKE if it is them.",
  },
  { term: "BITTERSWEET", tier: 1, meaning: "Warning of a possible blue-on-blue situation." },
  { term: "FURBALL", tier: 1, meaning: "A turning fight with friendly and enemy aircraft mixed together." },
  { term: "REMINGTON", tier: 1, meaning: "No ordnance left except the gun." },
  { term: "WINCHESTER", tier: 1, meaning: "No ordnance left at all." },
  {
    term: "TUMBLEWEED",
    tier: 1,
    meaning: "I have little or no situation awareness; asking for help with the picture.",
  },
  {
    term: "COMMIT",
    tier: 1,
    meaning: "Leaving the CAP or route to intercept a group; the controller keeps feeding information.",
  },
  {
    term: "TARGETED",
    tier: 1,
    meaning: "My flight has taken responsibility for the stated group (TARGET: a directive to take it).",
  },
  { term: "FADED", tier: 1, meaning: "Radar contact lost; it may come back." },
  {
    term: "VANISHED",
    tier: 1,
    meaning: "Contact lost and not expected back (for example shot down or below coverage).",
  },
  {
    term: "SCRAM",
    tier: 1,
    meaning: "Directive to leave the area now, away from the stated threat, for safety.",
  },
  { term: "SKOSH", tier: 1, meaning: "Out of, or unable to use, active radar missiles." },
  { term: "TALLY", tier: 1, meaning: "I can see the enemy aircraft or target." },
  { term: "NO JOY", tier: 1, meaning: "I cannot see the enemy aircraft or target." },
  { term: "TRESPASS", tier: 1, meaning: "You are inside the threat ring of a known surface-to-air site." },
  { term: "WEAPONS HOLD", tier: 1, meaning: "Fire only in self-defence or when ordered." },
  { term: "WEAPONS TIGHT", tier: 1, meaning: "Fire only at targets identified as hostile." },
  { term: "WEAPONS FREE", tier: 1, meaning: "Fire at any target not positively identified as friendly." },
  { term: "HOLSTER", tier: 1, meaning: "Directive to set master arm safe." },
  { term: "NO FACTOR", tier: 1, meaning: "Not a threat." },
  { term: "POSIT", tier: 1, meaning: "Request for a position, usually answered from bullseye." },
  { term: "PUSH", tier: 1, meaning: "Switch to the stated frequency or channel." },
  {
    term: "PICTURE",
    tier: 1,
    meaning: "Request for, or report of, the tactical air picture, in bullseye format.",
  },
  { term: "SKIP IT", tier: 1, meaning: "Cancel that request or directive." },
  { term: "JOKER", tier: 1, meaning: "Fuel state at which the briefed exit from the fight should begin." },
  { term: "BINGO", tier: 1, meaning: "Fuel state needed to get home with the required reserve." },
  // BUSTER, GATE and FLOW follow the vTF-77 AIC briefs' usage. Meanings never name a source or
  // group: among four choices, such a tag would give the answer away.
  { term: "BUSTER", tier: 1, meaning: "Fly at maximum speed without afterburner." },
  { term: "GATE", tier: 1, meaning: "Fly at maximum power, afterburner." },
  { term: "SAUNTER", tier: 1, meaning: "Set speed and altitude for maximum endurance." },
  { term: "LINER", tier: 1, meaning: "Set speed and altitude for maximum range." },
  {
    term: "FLOW",
    tier: 1,
    meaning: "Fly the stated heading or direction; speed at the flight's discretion.",
  },
  // Tier 2: Type 2 control additions.
  { term: "MUSIC", tier: 2, meaning: "Own electronic jamming is on." },
  { term: "NAILS", tier: 2, meaning: "RWR shows an air-to-air radar in search." },
  { term: "SPIKE", tier: 2, meaning: "RWR shows an air-to-air radar tracking me (call it with a bearing)." },
  { term: "SINGER", tier: 2, meaning: "RWR shows a surface-to-air missile launch." },
  { term: "STROBE", tier: 2, meaning: "Radar shows noise jamming along a bearing." },
  { term: "TIMEOUT", tier: 2, meaning: "My missile has reached its expected target time; not a kill call." },
  { term: "TRASHED", tier: 2, meaning: "My missile has been defeated." },
  { term: "HEAVY", tier: 2, meaning: "A group of three or more contacts." },
  { term: "PIGEONS", tier: 2, meaning: "Bearing and range to base or a stated point." },
  { term: "PITBULL", tier: 2, meaning: "My active missile is now guiding on its own seeker." },
  {
    term: "ANYFACE",
    tier: 2,
    meaning: "Call to any controller on the frequency, when you don't know their callsign.",
  },
  {
    term: "BANZAI",
    tier: 2,
    meaning: "Launch-and-defend tactics: support missiles to timeout, then fight to the merge.",
  },
  {
    term: "BLOW THROUGH",
    tier: 2,
    meaning: "Continue straight through the merge without turning to engage.",
  },
  { term: "BUGOUT", tier: 2, meaning: "Leave this engagement with no intent to come back to it." },
  { term: "CLEAN", tier: 2, meaning: "No radar contact on the stated group or bearing." },
  {
    term: "DECLARE",
    tier: 2,
    meaning: "Request for the identity of a contact (answered hostile, bandit, bogey, friendly or furball).",
  },
  { term: "DROPPING", tier: 2, meaning: "No longer responsible for the stated group." },
  // Tier 3: section and BVR timeline words.
  { term: "MELD", tier: 3, meaning: "Bring every fighter's radar onto the targeted group, for the sort." },
  { term: "SORT", tier: 3, meaning: "Assign who targets which contact inside a group." },
  {
    term: "CRANK",
    tier: 3,
    meaning:
      "Turn to put the target near your radar's gimbal limit, to slow closure while supporting your missile.",
  },
  {
    term: "GIMBAL",
    tier: 3,
    meaning: "The radar target is near the edge of its azimuth or elevation limits.",
  },
  { term: "NOTCH", tier: 3, meaning: "Put the threat on your beam (90°) to defeat its radar." },
  { term: "PUMP", tier: 3, meaning: "Briefed turn away to stop closure, intending to re-engage." },
  {
    term: "SKATE",
    tier: 3,
    meaning: "Launch and leave: support missiles to timeout, then go out instead of merging.",
  },
  { term: "SPLASH", tier: 3, meaning: "Air target destroyed (or weapons impact)." },
  {
    term: "JUDY",
    tier: 3,
    meaning:
      "I have the target on my own sensors and am running the intercept; controller keeps transmissions minimal.",
  },
  { term: "ABORT", tier: 3, meaning: "Directive to stop the attack and get away from the targeted group." },
  { term: "DEFENSIVE", tier: 3, meaning: "I am manoeuvring against a threat and can't keep mutual support." },
];

export const termsForTier = (tier: 1 | 2 | 3): BrevityTerm[] => BREVITY.filter((b) => b.tier <= tier);
