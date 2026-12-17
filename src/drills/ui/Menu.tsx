/** Drill menu: one card per drill with its difficulty settings and personal bests. */
import { useTranslation } from "react-i18next";
import type { Focus } from "../focus.ts";
import type { Progress } from "../progress.ts";
import {
  type BraaDifficulty,
  type BullseyeDifficulty,
  type CockpitDifficulty,
  type CorrelateDifficulty,
  type DrillDifficulty,
  type LabelsDifficulty,
  LEAD_INS,
  type MixedDifficulty,
  type PictureDifficulty,
  type SortDifficulty,
  type ThreatDifficulty,
  TIME_MODES,
  type TimelineDifficulty,
} from "../settings/difficulty.ts";
import { CaseMap } from "./CaseMap.tsx";
import { setKey } from "./CockpitDrill.tsx";
import { correlateSetKey } from "./CorrelateDrill.tsx";
import { labelsSetKey } from "./LabelsDrill.tsx";
import { pictureSetKey } from "./PictureDrill.tsx";
import { sortSetKey } from "./SortDrill.tsx";
import { threatSetKey } from "./ThreatDrill.tsx";
import { timelineSetKey } from "./TimelineDrill.tsx";
import { Trend } from "./Trend.tsx";
import { WeakSpots } from "./WeakSpots.tsx";

export type DrillId =
  | "bullseye"
  | "braa"
  | "mixed"
  | "threat"
  | "correlate"
  | "picture"
  | "labels"
  | "sort"
  | "timeline"
  | "brevity";

function Seg<T extends string | number | boolean>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: { v: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="dr-row" title={hint}>
      <span className="dr-label">{label}</span>
      <div className="dr-seg">
        {options.map((o) => (
          <button
            type="button"
            key={String(o.v)}
            className={o.v === value ? "on" : ""}
            onClick={() => onChange(o.v)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function CockpitSettings<D extends CockpitDifficulty>({
  d,
  set,
  radarFocus,
}: {
  d: D;
  set: (patch: Partial<D>) => void;
  radarFocus: boolean;
}) {
  const { t } = useTranslation();
  const onOff = [
    { v: false, label: t("drills.menu.off") },
    { v: true, label: t("drills.menu.on") },
  ];
  return (
    <>
      <Seg
        label={t("drills.menu.timeMode")}
        hint={t("drills.menu.timeModeHint")}
        options={TIME_MODES.map((m) => ({ v: m, label: t(`drills.menu.timeModes.${m}`) }))}
        value={d.timeMode}
        onChange={(v) => set({ timeMode: v } as Partial<D>)}
      />
      {d.timeMode !== "frozen" && (
        <Seg
          label={t("drills.menu.speed")}
          options={[
            { v: 0.5 as const, label: "0.5×" },
            { v: 1 as const, label: "1×" },
          ]}
          value={d.timeScale}
          onChange={(v) => set({ timeScale: v } as Partial<D>)}
        />
      )}
      <details className="dr-more">
        <summary>{t("drills.menu.moreSettings")}</summary>
        <div className="dr-more-body">
          <Seg
            label={t("drills.menu.leadIn")}
            hint={t("drills.menu.leadInHint")}
            options={LEAD_INS.map((m) => ({ v: m, label: t(`drills.menu.leadIns.${m}`) }))}
            value={d.leadIn}
            onChange={(v) => set({ leadIn: v } as Partial<D>)}
          />
          <Seg
            label={t("drills.menu.datalink")}
            hint={t("drills.menu.datalinkHint")}
            options={onOff}
            value={d.datalink}
            onChange={(v) => set({ datalink: v } as Partial<D>)}
          />
          {radarFocus && (
            <>
              <Seg
                label={t("drills.menu.elevation")}
                hint={t("drills.menu.elevationHint")}
                options={onOff}
                value={d.elevationCoverage}
                onChange={(v) => set({ elevationCoverage: v } as Partial<D>)}
              />
              <Seg
                label={t("drills.menu.azLimits")}
                hint={t("drills.menu.azLimitsHint")}
                options={onOff}
                value={d.azimuthLimits}
                onChange={(v) => set({ azimuthLimits: v } as Partial<D>)}
              />
              <Seg
                label={t("drills.menu.instantScan")}
                hint={t("drills.menu.instantScanHint")}
                options={onOff}
                value={d.instantScan}
                onChange={(v) => set({ instantScan: v } as Partial<D>)}
              />
            </>
          )}
          <Seg
            label={t("drills.menu.perPicture")}
            hint={t("drills.menu.perPictureHint")}
            options={([1, 2, 3, 4] as const).map((n) => ({ v: n, label: String(n) }))}
            value={d.callsPerPicture}
            onChange={(v) => set({ callsPerPicture: v } as Partial<D>)}
          />
          <Seg
            label={t("drills.menu.distractors")}
            options={[0, 1, 2].map((n) => ({ v: n as 0 | 1 | 2, label: String(n) }))}
            value={d.distractors}
            onChange={(v) => set({ distractors: v } as Partial<D>)}
          />
        </div>
      </details>
    </>
  );
}

const COMING = ["calls"] as const;

export function Menu({
  difficulty,
  setDifficulty,
  progress,
  onStart,
  onPractise,
  onSession,
}: {
  difficulty: DrillDifficulty;
  setDifficulty: (d: DrillDifficulty) => void;
  progress: Progress;
  onStart: (id: DrillId) => void;
  onPractise: (f: Focus) => void;
  onSession: () => void;
}) {
  const { t } = useTranslation();
  const be = difficulty.bullseye;
  const br = difficulty.braa;
  const mx = difficulty.mixed;
  const bv = difficulty.brevity;
  const setMx = (p: Partial<MixedDifficulty>) => setDifficulty({ ...difficulty, mixed: { ...mx, ...p } });
  const setBe = (p: Partial<BullseyeDifficulty>) =>
    setDifficulty({ ...difficulty, bullseye: { ...be, ...p } });
  const setBr = (p: Partial<BraaDifficulty>) => setDifficulty({ ...difficulty, braa: { ...br, ...p } });
  const setBv = (p: Partial<DrillDifficulty["brevity"]>) =>
    setDifficulty({ ...difficulty, brevity: { ...bv, ...p } });
  const pc = difficulty.picture;
  const so = difficulty.sort;
  // Placing and the question: turning one off turns the other on, so a picture always asks something.
  const setPc = (p: Partial<PictureDifficulty>) => {
    const n = { ...pc, ...p };
    if (!n.place && !n.question) {
      if (p.place === false) n.question = true;
      else n.place = true;
    }
    setDifficulty({ ...difficulty, picture: n });
  };
  const setSo = (p: Partial<SortDifficulty>) => setDifficulty({ ...difficulty, sort: { ...so, ...p } });
  const cr = difficulty.correlate;
  const setCr = (p: Partial<CorrelateDifficulty>) =>
    setDifficulty({ ...difficulty, correlate: { ...cr, ...p } });
  const lb = difficulty.labels;
  const setLb = (p: Partial<LabelsDifficulty>) => setDifficulty({ ...difficulty, labels: { ...lb, ...p } });
  const th = difficulty.threat;
  const setTh = (p: Partial<ThreatDifficulty>) => setDifficulty({ ...difficulty, threat: { ...th, ...p } });
  const tl = difficulty.timeline;
  const setTl = (p: Partial<TimelineDifficulty>) =>
    setDifficulty({ ...difficulty, timeline: { ...tl, ...p } });
  const onOff = [
    { v: false, label: t("drills.menu.off") },
    { v: true, label: t("drills.menu.on") },
  ];

  const best = (key: string) => {
    const b = progress.bests[key];
    return (
      <>
        {b ? t("drills.menu.best", { score: b.score, time: b.avgTimeS.toFixed(1) }) : t("drills.menu.noBest")}
        <Trend scores={progress.history[key]} />
      </>
    );
  };

  return (
    <div className="dr-menu">
      <p className="dr-intro">{t("drills.menu.intro")}</p>
      <WeakSpots progress={progress} onPractise={onPractise} onSession={onSession} />
      <CaseMap progress={progress} onPractise={onPractise} />
      <h2 className="dr-group-title">{t("drills.menu.groups.hearing")}</h2>
      <div className="dr-cards">
        <section className="dr-card">
          <h3>{t("drills.menu.bullseye.title")}</h3>
          <p>{t("drills.menu.bullseye.desc")}</p>
          <Seg
            label={t("drills.menu.mode")}
            options={[
              { v: "plot" as const, label: t("drills.menu.bullseye.plot") },
              { v: "reverse" as const, label: t("drills.menu.bullseye.reverse") },
            ]}
            value={be.mode}
            onChange={(v) => setBe({ mode: v })}
          />
          <Seg
            label={t("drills.menu.level")}
            hint={t("drills.menu.bullseye.levelHint")}
            options={([1, 2, 3, 4] as const).map((l) => ({
              v: l,
              label: t(`drills.menu.bullseye.levels.l${l}`),
            }))}
            value={be.level}
            onChange={(v) => setBe({ level: v })}
          />
          {be.mode === "plot" && (
            <>
              <Seg
                label={t("drills.menu.bullseye.askTrack")}
                options={[
                  { v: false, label: t("drills.menu.off") },
                  { v: true, label: t("drills.menu.on") },
                ]}
                value={be.askTrack}
                onChange={(v) => setBe({ askTrack: v })}
              />
              {be.timeMode !== "frozen" && (
                <Seg
                  label={t("drills.menu.bullseye.gradeAgainst")}
                  hint={t("drills.menu.bullseye.gradeAgainstHint")}
                  options={[
                    { v: "call" as const, label: t("drills.menu.bullseye.gradeCall") },
                    { v: "now" as const, label: t("drills.menu.bullseye.gradeNow") },
                  ]}
                  value={be.gradeAgainst}
                  onChange={(v) => setBe({ gradeAgainst: v })}
                />
              )}
            </>
          )}
          <CockpitSettings d={be} set={setBe} radarFocus={false} />
          <p className="dr-best-line">{best(`bullseye:${be.mode}:L${be.level}:${be.timeMode}`)}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("bullseye")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.braa.title")}</h3>
          <p>{t("drills.menu.braa.desc")}</p>
          <Seg
            label={t("drills.menu.mode")}
            options={[
              { v: "braa" as const, label: t("drills.menu.braa.braa") },
              { v: "aspect" as const, label: t("drills.menu.braa.aspect") },
            ]}
            value={br.mode}
            onChange={(v) => setBr({ mode: v })}
          />
          {br.mode === "braa" && <CockpitSettings d={br} set={setBr} radarFocus />}
          <p className="dr-best-line">
            {best(`braa:${br.mode}:${br.elevationCoverage ? "elev" : "flat"}:${br.timeMode}`)}
          </p>
          <button type="button" className="dr-primary" onClick={() => onStart("braa")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.mixed.title")}</h3>
          <p>{t("drills.menu.mixed.desc")}</p>
          <div className="dr-row" title={t("drills.menu.mixed.ratioHint")}>
            <span className="dr-label">{t("drills.menu.mixed.ratio")}</span>
            <input
              type="range"
              className="dr-range"
              min={0}
              max={100}
              step={10}
              value={mx.bullseyePct}
              aria-label={t("drills.menu.mixed.ratioHint")}
              onChange={(e) => setMx({ bullseyePct: Number(e.target.value) })}
            />
            <span>
              {t("drills.menu.mixed.ratioValue", { bulls: mx.bullseyePct, braa: 100 - mx.bullseyePct })}
            </span>
          </div>
          <Seg
            label={t("drills.menu.mixed.display")}
            hint={t("drills.menu.mixed.levelHint")}
            options={([2, 3, 4] as const).map((l) => ({
              v: l,
              label: t(`drills.menu.bullseye.levels.l${l}`),
            }))}
            value={mx.level}
            onChange={(v) => setMx({ level: v })}
          />
          <CockpitSettings d={mx} set={setMx} radarFocus />
          <p className="dr-best-line">{best(setKey("mixed", difficulty))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("mixed")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.threat.title")}</h3>
          <p>{t("drills.menu.threat.desc")}</p>
          <Seg
            label={t("drills.menu.threat.ask")}
            options={(["braa", "side", "aspect", "mixed"] as const).map((v) => ({
              v,
              label: t(`drills.menu.threat.asks.${v}`),
            }))}
            value={th.ask}
            onChange={(v) => setTh({ ask: v })}
          />
          <p className="dr-best-line">{best(threatSetKey(th))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("threat")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.picture.title")}</h3>
          <p>{t("drills.menu.picture.desc")}</p>
          <Seg
            label={t("drills.menu.picture.groups")}
            options={[
              { v: "2" as const, label: "2" },
              { v: "3" as const, label: "3" },
              { v: "mixed" as const, label: t("drills.menu.picture.groupsMixed") },
            ]}
            value={pc.groups}
            onChange={(v) => setPc({ groups: v })}
          />
          <Seg
            label={t("drills.menu.picture.place")}
            hint={t("drills.menu.picture.partsHint")}
            options={onOff}
            value={pc.place}
            onChange={(v) => setPc({ place: v })}
          />
          <Seg
            label={t("drills.menu.picture.question")}
            hint={t("drills.menu.picture.partsHint")}
            options={onOff}
            value={pc.question}
            onChange={(v) => setPc({ question: v })}
          />
          <Seg
            label={t("drills.menu.mixed.display")}
            hint={t("drills.menu.mixed.levelHint")}
            options={([2, 3, 4] as const).map((l) => ({
              v: l,
              label: t(`drills.menu.bullseye.levels.l${l}`),
            }))}
            value={pc.level}
            onChange={(v) => setPc({ level: v })}
          />
          <details className="dr-more">
            <summary>{t("drills.menu.moreSettings")}</summary>
            <div className="dr-more-body">
              <Seg
                label={t("drills.menu.datalink")}
                hint={t("drills.menu.datalinkHint")}
                options={onOff}
                value={pc.datalink}
                onChange={(v) => setPc({ datalink: v })}
              />
              <Seg
                label={t("drills.menu.leadIn")}
                hint={t("drills.menu.leadInHint")}
                options={LEAD_INS.map((m) => ({ v: m, label: t(`drills.menu.leadIns.${m}`) }))}
                value={pc.leadIn}
                onChange={(v) => setPc({ leadIn: v })}
              />
            </div>
          </details>
          <p className="dr-best-line">{best(pictureSetKey(pc))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("picture")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.labels.title")}</h3>
          <p>{t("drills.menu.labels.desc")}</p>
          <Seg
            label={t("drills.menu.picture.groups")}
            options={[
              { v: "2" as const, label: "2" },
              { v: "3" as const, label: "3" },
              { v: "4" as const, label: "4" },
              { v: "mixed" as const, label: t("drills.menu.picture.groupsMixed") },
            ]}
            value={lb.groups}
            onChange={(v) => setLb({ groups: v })}
          />
          <Seg
            label={t("drills.menu.mixed.display")}
            hint={t("drills.menu.labels.levelHint")}
            options={([2, 3] as const).map((l) => ({
              v: l,
              label: t(`drills.menu.bullseye.levels.l${l}`),
            }))}
            value={lb.level}
            onChange={(v) => setLb({ level: v })}
          />
          <Seg
            label={t("drills.menu.labels.mode")}
            hint={t("drills.menu.labels.modeHint")}
            options={(["recognise", "build", "mixed"] as const).map((v) => ({
              v,
              label: t(`drills.menu.labels.modes.${v}`),
            }))}
            value={lb.mode}
            onChange={(v) => setLb({ mode: v })}
          />
          <p className="dr-best-line">{best(labelsSetKey(lb))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("labels")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.brevity.title")}</h3>
          <p>{t("drills.menu.brevity.desc")}</p>
          <Seg
            label={t("drills.menu.brevity.tier")}
            options={([1, 2, 3] as const).map((n) => ({ v: n, label: t(`drills.menu.brevity.tiers.t${n}`) }))}
            value={bv.tier}
            onChange={(v) => setBv({ tier: v })}
          />
          <Seg
            label={t("drills.menu.brevity.direction")}
            options={(["termToMeaning", "meaningToTerm", "mixed"] as const).map((v) => ({
              v,
              label: t(`drills.menu.brevity.directions.${v}`),
            }))}
            value={bv.direction}
            onChange={(v) => setBv({ direction: v })}
          />
          <Seg
            label={t("drills.menu.brevity.speak")}
            options={[
              { v: false, label: t("drills.menu.off") },
              { v: true, label: t("drills.menu.on") },
            ]}
            value={bv.speak}
            onChange={(v) => setBv({ speak: v })}
          />
          <p className="dr-best-line">{best(`brevity:T${bv.tier}:${bv.direction}`)}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("brevity")}>
            {t("drills.menu.start")}
          </button>
        </section>
      </div>
      <h2 className="dr-group-title">{t("drills.menu.groups.section")}</h2>
      <div className="dr-cards">
        <section className="dr-card">
          <h3>{t("drills.menu.correlate.title")}</h3>
          <p>{t("drills.menu.correlate.desc")}</p>
          <Seg
            label={t("drills.menu.correlate.readouts")}
            hint={t("drills.menu.correlate.readoutsHint")}
            options={onOff}
            value={cr.readouts}
            onChange={(v) => setCr({ readouts: v })}
          />
          <Seg
            label={t("drills.menu.correlate.meld")}
            hint={t("drills.menu.correlate.meldHint")}
            options={onOff}
            value={cr.meld}
            onChange={(v) => setCr({ meld: v })}
          />
          <p className="dr-best-line">{best(correlateSetKey(cr))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("correlate")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.sort.title")}</h3>
          <p>{t("drills.menu.sort.desc")}</p>
          <Seg
            label={t("drills.menu.sort.role")}
            options={(["lead", "wing", "random"] as const).map((v) => ({
              v,
              label: t(`drills.menu.sort.roles.${v}`),
            }))}
            value={so.role}
            onChange={(v) => setSo({ role: v })}
          />
          <Seg
            label={t("drills.menu.sort.cases")}
            hint={t("drills.menu.sort.casesHint")}
            options={[
              { v: "basic" as const, label: t("drills.menu.sort.casesBasic") },
              { v: "all" as const, label: t("drills.menu.sort.casesAll") },
            ]}
            value={so.cases}
            onChange={(v) => setSo({ cases: v })}
          />
          <Seg
            label={t("drills.menu.sort.timer")}
            options={([0, 8, 5] as const).map((v) => ({
              v,
              label: v === 0 ? t("drills.menu.sort.timerOff") : `${v} s`,
            }))}
            value={so.timerS}
            onChange={(v) => setSo({ timerS: v })}
          />
          <Seg
            label={t("drills.menu.sort.briefing")}
            hint={t("drills.menu.sort.briefingHint")}
            options={onOff}
            value={so.briefing}
            onChange={(v) => setSo({ briefing: v })}
          />
          <p className="dr-best-line">{best(sortSetKey(so))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("sort")}>
            {t("drills.menu.start")}
          </button>
        </section>

        <section className="dr-card">
          <h3>{t("drills.menu.timeline.title")}</h3>
          <p>{t("drills.menu.timeline.desc")}</p>
          <Seg
            label={t("drills.menu.timeline.cards")}
            hint={t("drills.menu.timeline.cardsHint")}
            options={(["ladder", "closure", "crank", "mixed"] as const).map((v) => ({
              v,
              label: t(`drills.menu.timeline.cardKinds.${v}`),
            }))}
            value={tl.cards}
            onChange={(v) => setTl({ cards: v })}
          />
          <p className="dr-best-line">{best(timelineSetKey(tl))}</p>
          <button type="button" className="dr-primary" onClick={() => onStart("timeline")}>
            {t("drills.menu.start")}
          </button>
        </section>

        {COMING.map((c) => (
          <section className="dr-card dr-coming" key={c}>
            <h3>{t(`drills.menu.coming.${c}`)}</h3>
            <p>{t("drills.menu.comingLater")}</p>
          </section>
        ))}
      </div>
      <p className="dr-keys">{t("drills.menu.keys")}</p>
    </div>
  );
}
