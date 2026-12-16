/**
 * Saved drill settings: one versioned localStorage key per settings block. A saved block is merged
 * over the current defaults key by key, so fields added later get their defaults and a value of the
 * wrong type is ignored. localStorage survives hard refreshes; a blocked store (private window)
 * just means nothing persists.
 */

type Plain = Record<string, unknown>;

const isPlain = (v: unknown): v is Plain => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep-merges `saved` over `defaults`, keeping only keys the defaults know and values of the same type. */
export function mergeDefaults<T>(defaults: T, saved: unknown): T {
  if (!isPlain(defaults)) {
    if (Array.isArray(defaults)) return (Array.isArray(saved) ? saved : defaults) as T;
    return (
      typeof saved === typeof defaults && !(typeof saved === "number" && !Number.isFinite(saved))
        ? saved
        : defaults
    ) as T;
  }
  const out: Plain = {};
  const src = isPlain(saved) ? saved : {};
  for (const [k, dv] of Object.entries(defaults)) out[k] = k in src ? mergeDefaults(dv, src[k]) : clone(dv);
  return out as T;
}

export const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export function readKey(key: string): unknown {
  try {
    const s = localStorage.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export function writeKey(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: settings just don't persist.
  }
}

/** A settings block bound to a key: load (merged over defaults), save, reset. */
export function settingsBlock<T>(key: string, defaults: T) {
  return {
    key,
    defaults,
    load: (): T => mergeDefaults(defaults, readKey(key)),
    save: (v: T): void => writeKey(key, v),
    reset: (): T => {
      writeKey(key, null);
      return clone(defaults);
    },
  };
}
