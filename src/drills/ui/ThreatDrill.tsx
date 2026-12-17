/**
 * "Threat to me?": a bullseye call with no scope. From your own bullseye position and heading,
 * pick the group's BRAA, which side of the nose it is on, or its aspect to you. After each answer a
 * small north-up sketch shows the bullseye, you and the group. The call is spoken; its text shows when
 * subtitles are on.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { makeRng } from "../../game/sim/rng.ts";
import { bullseyeCall } from "../calls/format.ts";
import { type CallScript, subtitle } from "../calls/script.ts";
import {
  makeThreatCard,
  parseBraaKey,
  THREAT_ASKS,
  type ThreatCard,
  type ThreatSide,
  threatCardRange,
} from "../gen/threat.ts";
import { sayAgainPenalty } from "../grade.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { ThreatDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { bearingText, cardinalDeg, fromPolar } from "../world/geo.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { useRetry } from "./useRetry.ts";

const ITEMS = 10;

/** The controller's call for the card's group, addressed to your own flight. */
export function threatCall(names: Names, card: ThreatCard): CallScript {
  return bullseyeCall(names, {
    to: names.flight,
    toSpoken: names.flightSpoken,
    forOwnFlight: true,
    group: { name: "SINGLE GROUP", altK: card.group.altK, declaration: "HOSTILE", strength: 1, heavy: false },
    bullsBearingDeg: card.group.bearingDeg,
    bullsRangeNm: card.group.rangeNm,
    track: card.group.track,
  });
}

export const threatSetKey = (d: ThreatDifficulty): string => `threat:${d.ask}`;

/** A north-up sketch of the card: bullseye, you (pointing along your heading) and the group's track. */
function ThreatSketch({ card, label }: { card: ThreatCard; label: string }) {
  const W = 260;
  const H = 200;
  const o = { x: 0, y: 0 };
  const own = fromPolar(o, card.own.bearingDeg, card.own.rangeNm);
  const grp = fromPolar(o, card.group.bearingDeg, card.group.rangeNm);
  const xs = [0, own.x, grp.x];
  const ys = [0, own.y, grp.y];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const pad = 26;
  const scale = Math.min((W - 2 * pad) / Math.max(1, maxX - minX), (H - 2 * pad) / Math.max(1, maxY - minY));
  const cx = (W - (maxX - minX) * scale) / 2;
  const cy = (H - (maxY - minY) * scale) / 2;
  const at = (p: { x: number; y: number }) => ({
    x: cx + (p.x - minX) * scale,
    y: H - cy - (p.y - minY) * scale,
  });
  const b = at(o);
  const me = at(own);
  const g = at(grp);
  const dir = (deg: number, len: number) => {
    const r = (deg * Math.PI) / 180;
    return { dx: Math.sin(r) * len, dy: -Math.cos(r) * len };
  };
  const nose = dir(card.own.hdgDeg, 1);
  const trk = dir(cardinalDeg(card.group.track), 22);
  const tri = [
    [me.x + nose.dx * 10, me.y + nose.dy * 10],
    [me.x - nose.dx * 6 - nose.dy * 6, me.y - nose.dy * 6 + nose.dx * 6],
    [me.x - nose.dx * 6 + nose.dy * 6, me.y - nose.dy * 6 - nose.dx * 6],
  ]
    .map(([x, y]) => `${x},${y}`)
    .join(" ");
  return (
    <svg className="dr-crank-scope dr-threat-sketch" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line x1={me.x} y1={me.y} x2={g.x} y2={g.y} className="nose" />
      <circle cx={b.x} cy={b.y} r={6} className="bulls" />
      <line x1={b.x - 9} y1={b.y} x2={b.x + 9} y2={b.y} className="bulls" />
      <line x1={b.x} y1={b.y - 9} x2={b.x} y2={b.y + 9} className="bulls" />
      <line x1={g.x} y1={g.y} x2={g.x + trk.dx} y2={g.y + trk.dy} className="track" />
      <circle cx={g.x} cy={g.y} r={6} className="target" />
      <polygon points={tri} className="own" />
      <text x={W - 6} y={14} textAnchor="end" className="north">
        N ↑
      </text>
    </svg>
  );
}

export function ThreatDrill({
  ctx,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const cfg = ctx.difficulty.threat;
  const rng = useMemo(() => makeRng(Math.floor(Math.random() * 1e9)), []);
  const draw = useCallback(
    () =>
      makeThreatCard(
        rng,
        ctx.sop,
        cfg.ask,
        subCaseWeights(progress, "threat", THREAT_ASKS.length, ctx.focus),
        threatCardRange(ctx.sop, ctx.names.controlType),
      ),
    [rng, ctx.sop, cfg.ask, progress, ctx.focus, ctx.names.controlType],
  );
  const [card, setCard] = useState<ThreatCard>(draw);
  const retry = useRetry<ThreatCard>();
  const items = retry.queue?.length ?? ITEMS;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const call = useMemo(() => threatCall(ctx.names, card), [ctx.names, card]);
  const [repeats, setRepeats] = useState(0);
  /** When the call (or its last repeat) ended; answers before then count as 0 s. */
  const callEndedAt = useRef<number | null>(null);
  const token = useRef(0);
  const showSubs = ctx.voiceSettings.subtitles || !ctx.voice.available;

  const play = useCallback(() => {
    const my = ++token.current;
    ctx.voice.stopAll();
    callEndedAt.current = null;
    void (async () => {
      await ctx.voice.ready();
      if (token.current !== my) return;
      const pb = ctx.voice.play(call, {
        rate: ctx.voiceSettings.rate,
        volume: ctx.voiceSettings.volume,
        radioFx: ctx.voiceSettings.radioFx,
      });
      await pb.ended;
      if (token.current === my) callEndedAt.current = performance.now();
    })();
  }, [ctx.voice, ctx.voiceSettings, call]);

  // Each new card plays its call; leaving the drill stops the voice.
  useEffect(() => {
    play();
  }, [play]);
  useEffect(
    () => () => {
      token.current++;
      ctx.voice.stopAll();
    },
    [ctx.voice],
  );

  const choose = useCallback(
    (o: string) => {
      if (picked !== null) return;
      setPicked(o);
      const correct = o === card.answer;
      const r: ItemResult = {
        score: correct ? Math.max(0, 100 - sayAgainPenalty(repeats)) : 0,
        timeS: callEndedAt.current === null ? 0 : (performance.now() - callEndedAt.current) / 1000,
        subCase: card.subCase,
        correct,
      };
      if (!correct) retry.miss(card);
      if (!retry.queue) recordItem(progress, "threat", r);
      setResults((rs) => [...rs, r]);
    },
    [picked, card, progress, repeats, retry.miss, retry.queue],
  );

  const next = useCallback(() => {
    if (index + 1 >= items) {
      const s = summarize(results);
      const best = !retry.queue && !ctx.focus && recordSet(progress, threatSetKey(cfg), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setCard(retry.queue?.[index + 1] ?? draw());
    setRepeats(0);
  }, [index, results, progress, cfg, draw, ctx.focus, retry.queue, items]);

  const sayAgain = useCallback(() => {
    if (picked !== null) return;
    setRepeats((n) => n + 1);
    play();
  }, [picked, play]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
      if (e.key === "r" || e.key === "R") return sayAgain();
      if (picked !== null && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      const n = Number.parseInt(e.key, 10);
      const o = card.options[n - 1];
      if (picked === null && o !== undefined) choose(o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, card, choose, next, onExit, summary, sayAgain]);

  if (summary)
    return (
      <SetResults
        drill="threat"
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          setSummary(null);
          setResults([]);
          setIndex(0);
          setPicked(null);
          retry.stop();
          setCard(draw());
          setRepeats(0);
        }}
        onExit={onExit}
        ctx={ctx}
        retry={{
          active: retry.queue !== null,
          missed: retry.missed(),
          start: () => {
            const q = retry.start();
            if (!q[0]) return;
            setSummary(null);
            setResults([]);
            setIndex(0);
            setPicked(null);
            // A fresh object, so the call plays again even when it is the card just shown.
            setCard({ ...q[0] });
            setRepeats(0);
          },
        }}
      />
    );

  const braaText = (k: string) => {
    const b = parseBraaKey(k);
    return t("drills.threat.braaOption", { brg: bearingText(b.bearingDeg), nm: b.rangeNm });
  };
  const label = (o: string): string =>
    card.ask === "braa" ? braaText(o) : card.ask === "side" ? t(`drills.threat.sides.${o as ThreatSide}`) : o;
  const off = Math.round(Math.abs(card.offNoseDeg));
  const offText =
    off <= 2
      ? t("drills.threat.offNose.dead")
      : t(card.offNoseDeg < 0 ? "drills.threat.offNose.left" : "drills.threat.offNose.right", { deg: off });
  const explain = t("drills.threat.why", {
    braa: braaText(`${card.braa.bearingDeg}/${card.braa.rangeNm}`),
    off: offText,
    aspect: card.aspect,
    ta: Math.round(card.aspectDeg),
  });

  return (
    <div className="dr-brevity">
      <div className="dr-panel-head">
        <span>{t("drills.menu.threat.title")}</span>
        <SetCounter index={index} of={items} scores={results.map((r) => r.score)} />
      </div>
      <p className="dr-question">
        {t("drills.threat.you", {
          bulls: ctx.names.bullseye,
          brg: bearingText(card.own.bearingDeg),
          nm: card.own.rangeNm,
          hdg: bearingText(card.own.hdgDeg),
        })}
      </p>
      <p className="dr-call">{showSubs || picked !== null ? subtitle(call) : t("drills.threat.listen")}</p>
      <p className="dr-prompt">{t(`drills.threat.ask.${card.ask}`)}</p>
      {picked !== null && (
        <div className="dr-verdict">
          {picked === card.answer ? t("drills.brevity.verdictRight") : t("drills.timeline.verdictWrong")}
          <p className="dr-why">{explain}</p>
          <ThreatSketch card={card} label={t("drills.threat.sketchAria")} />
        </div>
      )}
      <div className="dr-options">
        {card.options.map((o, i) => {
          // Marked by symbol, words and border style as well as colour, so it reads without colour.
          const isAnswer = picked !== null && o === card.answer;
          const isPick = picked !== null && o === picked;
          const cls = isAnswer ? "right" : isPick ? "wrong" : picked !== null ? "other" : "";
          return (
            <button
              type="button"
              key={o}
              className={cls}
              onClick={() => choose(o)}
              disabled={picked !== null}
            >
              <span className="dr-mark" aria-hidden="true">
                {isAnswer ? "✓" : isPick ? "✗" : ""}
              </span>
              <kbd>{i + 1}</kbd> <span className="dr-option-text">{label(o)}</span>
              {(isAnswer || isPick) && (
                <span className="dr-tag">
                  {isAnswer && isPick
                    ? t("drills.brevity.tagYoursRight")
                    : isAnswer
                      ? t("drills.brevity.tagAnswer")
                      : t("drills.brevity.tagYours")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="dr-panel-foot">
        {picked === null && (
          <button type="button" onClick={sayAgain} title={t("drills.cockpit.sayAgainHint")}>
            {t("drills.cockpit.sayAgain")}
            {repeats > 0 && ` (${repeats})`}
          </button>
        )}
        {picked !== null && (
          <button type="button" className="dr-primary" onClick={next}>
            {index + 1 >= items ? t("drills.cockpit.finish") : t("drills.cockpit.next")}
          </button>
        )}
        <button type="button" onClick={onExit}>
          {t("drills.cockpit.quit")}
        </button>
      </div>
    </div>
  );
}
