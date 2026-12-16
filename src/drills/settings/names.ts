/** Callsigns and control type used in generated calls. Defaults are neutral; players enter their own. */
import { settingsBlock } from "./store.ts";

export interface Names {
  /** Own flight, as addressed by the controller ("VIPER 1"). */
  flight: string;
  flightSpoken: string;
  /** The controller's callsign ("DARKSTAR"). */
  aic: string;
  aicSpoken: string;
  /** Bullseye name used in calls: "BULLSEYE" or a named point such as "ROCK". */
  bullseye: string;
  bullseyeSpoken: string;
  /** Other flights on the frequency, comma separated: the controller also talks to them. */
  otherFlights: string;
  controlType: 1 | 2 | 3;
}

export const DEFAULT_NAMES: Names = {
  flight: "VIPER 1",
  flightSpoken: "",
  aic: "DARKSTAR",
  aicSpoken: "",
  bullseye: "BULLSEYE",
  bullseyeSpoken: "",
  otherFlights: "DODGE 2, COLT 3",
  controlType: 1,
};

export const namesStore = settingsBlock<Names>("bvr-drills.names.v1", DEFAULT_NAMES);

export function otherFlights(n: Names): string[] {
  return n.otherFlights
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s.length > 0 && s !== n.flight.trim().toUpperCase());
}

export function sanitizeNames(n: Names): Names {
  const ct = n.controlType === 2 || n.controlType === 3 ? n.controlType : 1;
  return {
    ...n,
    flight: n.flight.trim().toUpperCase() || DEFAULT_NAMES.flight,
    aic: n.aic.trim().toUpperCase() || DEFAULT_NAMES.aic,
    bullseye: n.bullseye.trim().toUpperCase() || DEFAULT_NAMES.bullseye,
    controlType: ct,
  };
}
