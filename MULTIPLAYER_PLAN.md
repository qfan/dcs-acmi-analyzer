# BVR Trainer: online play

How two to twelve players share one BVR Trainer fight, what it costs in bandwidth, and where the
relay that connects them can run. The relay's code is in [`game/server/`](game/server/).

In short: one player's browser (the host) runs the fight, and a small relay forwards messages
between the browsers. The relay runs no game logic, never opens connections of its own, and never
shows anyone's IP address to other players. It can run free on Cloudflare's Workers Free plan, or as
a dependency-free Node.js program for self-hosting, a LAN or a small VM.

---

## 1. How a match works

- **Host-authoritative.** The host's browser runs the authoritative world and all the NPCs, in a Web
  Worker (`src/game/engine/`). Guests send orders and draw the snapshots they receive on a mirror
  world (`src/game/ui/view.ts`).
- **Per-side knowledge** (`src/game/sim/knowledge.ts`). Each snapshot carries both sides' pictures;
  each guest draws only its own side's. Snapshots are JSON with rounded numbers, sent every 100 ms
  or less often when large.
- **Lobby.** The host gets a room code and an invite link (`#join=CODE`, in the URL fragment, which
  browsers never send to a server). The host picks the scenario (duel, 2v1, 2v2, 4v2, 6v6),
  altitude, loadout, fog of war, and real time or turns. Each seat is a player, an NPC of any skill,
  open (an NPC if nobody takes it) or closed. Players can swap sides and mark themselves ready.
- **Rules in the match.**
  - Fog of war is on by default and the same for everyone. If the host turns it off before the
    start, each player chooses their own.
  - Each player has five pauses, and anyone can resume. Only the host can compress time.
  - In turn mode the fight waits for every player.
  - A player who drops has 60 s to come back, and the fight waits; after that an NPC flies their jet.
  - The host refuses orders for jets a player doesn't own, and malformed orders (an unknown order
    type, a heading or altitude that isn't a number, an overlong label), and tells the player why.
    A guest's game checks its own orders before sending them.
- **Choosing a relay** (`src/game/net/relays.ts`). The game knows two public relays (Cloudflare and
  Oracle) and, on localhost, the relay on the same computer. While the multiplayer tab is open it
  reads each relay's `/healthz` (`ok`, `busy` or `disabled`). "Automatic" hosts on the quickest open
  relay; a typed code is looked up on each known relay; an invite link names its relay (`&r=cf`, or
  the full address for a custom one). The last five custom relay addresses are remembered.
- **Staying under the relay's limits.** Guests' orders are paced (10 a second; the latest heading or
  throttle wins; a few shots queue), and held keys don't repeat fire, chaff, flare or pause. The host
  limits its replies to each guest. Decoys are sent once on release and moved by each guest; missiles,
  decoys and timers go as arrays; coordinates are rounded to 0.1 m. A snapshot that would still be
  too large is slimmed or held back without losing anything. In the worst case the tests could build
  (6v6, every jet firing all 10 missiles and dumping every chaff bundle and flare), snapshots peak at
  about 39 KB, under the relay's 64 KB limit.

`tests/engine.test.ts` runs a host and a guest through a real relay in Node; `tests/spam.test.ts`
covers the worst-case load.

## 2. Why this architecture

The sim is deterministic, fixed-step and seeded, and driven by a few small orders rather than stick
input, so it is easy to network. The question is who runs it.

| Option | How | For | Against |
|---|---|---|---|
| **Host-authoritative over a relay** (used) | One browser runs the world; the others send orders and receive snapshots. Everyone connects outwards to the relay. | Correct whatever each browser's floating-point maths does. The relay stays simple. | Guests see 100–300 ms of delay, which doesn't matter for orders measured in seconds. The match ends if the host leaves. |
| **Lockstep over the same relay** | Everyone runs the sim; only orders are sent, tagged with the tick to run on, with a hash to catch drift. | About 50× less traffic, and a Cloudflare relay could sleep between orders. | JavaScript doesn't guarantee bit-identical `sin`, `cos`, `atan2`, `exp`, `log` and `pow` across browsers, so it needs its own deterministic maths and cross-browser testing. |
| Server runs the sim | The game loop runs on the relay. | Hides fog of war; no host advantage. | Server CPU for every match, and much more code on the server. Anti-cheat isn't a goal. |
| WebRTC peer-to-peer | Browsers connect directly. | No relay traffic. | Shows each player's IP to the others, and many players behind strict NAT need a TURN server, which is the kind of open service to avoid running. |
| Direct IP | One player runs the relay at home. | No third party. | Needs a forwarded port and a certificate, shares a home IP, and fails behind carrier-grade NAT. Kept as a fallback (§4). |

The relay forwards opaque messages and never reads the game payload, so moving to lockstep later
would change only the client.

## 3. Bandwidth

Estimated with a binary encoding (JSON, as used today, is roughly 4–5× larger): a jet is about 50
bytes per snapshot, a missile about 30, with snapshots at 10 Hz. "Worst" means every jet alive and
every missile in the air at once; "typical" means one missile per jet.

| Fight | Per client, worst | Per client, typical | Relay out per match-hour, typical (all human) |
|---|---:|---:|---:|
| 1v1 | 7 KB/s | 2 KB/s | ≈ 10 MB |
| 2v2 | 14 KB/s | 3 KB/s | ≈ 35 MB |
| 6v6 | 42 KB/s | 10 KB/s | ≈ 400 MB |

An NPC jet costs the same bandwidth as a human one, but fewer humans means fewer copies on the
relay: a 6v6 with 3 humans and 9 NPCs has a fifth of the all-human relay traffic. One human against
NPCs needs no network at all. Lockstep would need under 1 KB/s even in 6v6.

## 4. Hosting the relay

The relay's behaviour is the same everywhere (`game/server/shared/`):

- **Rooms:** a 6-character code from a secure random source; the first player is the host; up to 12
  players.
- **Forwarding only:** host to everyone, guests to the host. No outbound connections and no URLs
  from clients, so it can't reach anyone's network on someone else's behalf.
- **Privacy:** players talk only to the relay, so nobody sees another player's IP. No accounts, no
  stored names, nothing kept after a room closes.
- **Limits** (`shared/protocol.ts`): message sizes and rates per guest and host, a 60 s resume
  window, idle and total room lifetimes, relay-wide caps on rooms and connections, at most 3 open
  rooms per address (players behind one router share an address; an IPv6 address counts by its /64
  network), and a lockout after repeated wrong room codes. A peer that breaks a limit is removed.
- **Origin allowlist** for the game's own pages, and a kill switch that refuses every connection.

The worst a stranger can do with the relay is pass small messages between two of their own machines,
which gives them nothing a chat service doesn't. The real risks are cost and, on a VM, the machine
itself.

| Host | Cost | Can it bill by surprise? | Upkeep | Use |
|---|---|---|---|---|
| **Cloudflare Workers Free** with Durable Objects | $0. The free daily limits allow roughly 28 match-hours a day at 10 Hz streaming. | No, as long as the account stays on the Free plan with no payment method. Abuse can only use up the day's quota, which stops online play until 00:00 UTC. | None: no OS, no patches, TLS included. | Primary |
| Cloudflare Workers Paid ($5/month) | $5 plus usage | Usage is billed. Set both spending limits (Workers, and Durable Objects) before switching, and add a WAF rate-limiting rule. | None | Only if the free tier is outgrown |
| Small VM (DigitalOcean and similar) | $4–6/month | Overage is billed with no hard cap. The Node relay has a monthly outgoing-data budget that closes rooms when spent. | You patch the OS, harden SSH and renew TLS. | Fallback |
| Oracle Cloud Always Free | $0 | Not while the account stays Always Free | As any VM, and idle instances get reclaimed, which an unused relay would be. | Not recommended |
| Home PC with Tailscale | $0 | No | Players join your tailnet; `tailscale serve` gives HTTPS without opening ports or sharing IPs. | Private games |
| Home PC with a forwarded port | $0 | No | Needs a certificate, shares a home IP, fails behind carrier-grade NAT. | LAN, or a last resort |

Run the relay as its own Worker, separate from the static site, so the viewer stays a site with no
server code. The deployment steps are in [game/server/cloudflare/README.md](game/server/cloudflare/README.md)
and [game/server/node/README.md](game/server/node/README.md).

Hosting limits change; check the current
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[spending limits](https://developers.cloudflare.com/durable-objects/platform/spend-management/),
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and
[Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)
before deploying.

## 5. Not built yet

- Binary snapshots, which would cut bandwidth about fivefold.
- Lockstep, with deterministic maths shared by the whole sim.
- Host migration when the host leaves, spectators, and a datalink-shared picture between wingmen.
