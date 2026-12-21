/**
 * RoomCounter: one Durable Object for the whole relay that counts open rooms, so the relay can cap
 * them (and `/healthz` can say "busy"), in all and per client address. Each room registers with its
 * latest possible end time, so a room that vanishes without saying goodbye stops counting by itself.
 * Addresses arrive hashed (see `addressTag` in worker.ts); no IP address is stored.
 */
import type { DurableObjectState, Env } from "./cf.ts";

const PREFIX = "r:";

/** A registered room: when it ends at the latest, and its opener's hashed address. */
type Entry = { until: number; addr: string };
/** Entries saved before per-address counting were just the end time. */
const entry = (v: Entry | number): Entry => (typeof v === "number" ? { until: v, addr: "" } : v);

export class RoomCounter {
  private readonly ctx: DurableObjectState;

  constructor(ctx: DurableObjectState, _env: Env) {
    this.ctx = ctx;
  }

  /** Rooms still open, dropping any whose time is up. */
  private async live(now: number): Promise<Entry[]> {
    const all = await this.ctx.storage.list<Entry | number>({ prefix: PREFIX });
    const open: Entry[] = [];
    for (const [key, v] of all) {
      const e = entry(v);
      if (e.until <= now) await this.ctx.storage.delete(key);
      else open.push(e);
    }
    return open;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const now = Date.now();
    const code = url.searchParams.get("code") ?? "";
    switch (url.pathname) {
      case "/count":
        return Response.json({ rooms: (await this.live(now)).length });
      case "/open": {
        const max = Number(url.searchParams.get("max") ?? "20");
        const until = Number(url.searchParams.get("until") ?? "0");
        const addr = url.searchParams.get("addr") ?? "";
        const perAddr = Number(url.searchParams.get("perAddr") ?? "0");
        if (!code || !(until > now)) return new Response("bad request", { status: 400 });
        const open = await this.live(now);
        if (open.length >= max) return Response.json({ ok: false, reason: "busy" });
        if (addr && perAddr > 0 && open.filter((e) => e.addr === addr).length >= perAddr)
          return Response.json({ ok: false, reason: "too-many-rooms" });
        await this.ctx.storage.put(PREFIX + code, { until, addr } satisfies Entry);
        return Response.json({ ok: true });
      }
      case "/close":
        if (code) await this.ctx.storage.delete(PREFIX + code);
        return Response.json({ ok: true });
      default:
        return new Response("not found", { status: 404 });
    }
  }
}
