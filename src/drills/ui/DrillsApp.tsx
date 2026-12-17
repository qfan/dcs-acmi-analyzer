/** BVR Drills: short, repeatable trainers for single BVR skills (see DRILLS_PLAN.md). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "../../i18n/LanguageSelector.tsx";
import { SiteFooter } from "../../ui/SiteFooter.tsx";
import { SiteNav } from "../../ui/SiteNav.tsx";
import { type Backup, makeBackup } from "../backup.ts";
import { type Focus, focusDifficulty } from "../focus.ts";
import { loadProgress, resetProgress, saveProgress } from "../progress.ts";
import {
  type DrillDifficulty,
  difficultyStore,
  type VoiceSettings,
  voiceStore,
} from "../settings/difficulty.ts";
import { type Names, namesStore, sanitizeNames } from "../settings/names.ts";
import { type SopProfile, sanitizeSop, sopStore } from "../settings/sop.ts";
import { createVoice } from "../voice/provider.ts";
import { sessionPlan } from "../weakSpots.ts";
import { BrevityDrill } from "./BrevityDrill.tsx";
import { CockpitDrill } from "./CockpitDrill.tsx";
import { CorrelateDrill } from "./CorrelateDrill.tsx";
import type { DrillContext, SessionStep } from "./context.ts";
import { NamesDialog, ProgressDialog, SopDialog, VoiceDialog } from "./Dialogs.tsx";
import { LabelsDrill } from "./LabelsDrill.tsx";
import { type DrillId, Menu } from "./Menu.tsx";
import { PictureDrill } from "./PictureDrill.tsx";
import { SortDrill } from "./SortDrill.tsx";
import { ThreatDrill } from "./ThreatDrill.tsx";
import { TimelineDrill } from "./TimelineDrill.tsx";
import { subCaseName } from "./WeakSpots.tsx";

/** Fixes values the menus can't produce (hand-edited or older saves). */
function sanitizeDifficulty(d: DrillDifficulty): DrillDifficulty {
  const pick = <T,>(v: T, ok: readonly T[], dflt: T): T => (ok.includes(v) ? v : dflt);
  const def = difficultyStore.defaults;
  for (const k of ["bullseye", "braa", "mixed"] as const) {
    const c = d[k];
    c.timeMode = pick(c.timeMode, ["frozen", "freezeAfterCall", "realtime", "traffic"], "frozen");
    c.timeScale = pick(c.timeScale, [0.5, 1], 1);
    c.leadIn = pick(c.leadIn, ["random", "ready", "none"], "random");
    c.callsPerPicture = pick(c.callsPerPicture, [1, 2, 3, 4], 1);
    c.distractors = pick(c.distractors, [0, 1, 2], 1);
    c.controllerDelayS = Math.max(0, Math.min(15, c.controllerDelayS));
  }
  d.bullseye.level = pick(d.bullseye.level, [1, 2, 3, 4], def.bullseye.level);
  d.bullseye.mode = pick(d.bullseye.mode, ["plot", "reverse"], "plot");
  d.bullseye.gradeAgainst = pick(d.bullseye.gradeAgainst, ["call", "now"], "call");
  d.braa.mode = pick(d.braa.mode, ["braa", "aspect"], "braa");
  d.mixed.bullseyePct = Math.max(0, Math.min(100, Math.round(d.mixed.bullseyePct / 10) * 10));
  d.mixed.level = pick(d.mixed.level, [2, 3, 4], def.mixed.level);
  const p = d.picture;
  p.groups = pick(p.groups, ["2", "3", "mixed"], "mixed");
  p.place = p.place !== false;
  p.question = p.question !== false || !p.place;
  p.level = pick(p.level, [2, 3, 4], def.picture.level);
  p.datalink = p.datalink === true;
  p.leadIn = pick(p.leadIn, ["random", "ready", "none"], "random");
  d.sort.role = pick(d.sort.role, ["lead", "wing", "random"], "random");
  d.sort.cases = pick(d.sort.cases, ["basic", "all"], "all");
  d.sort.timerS = pick(d.sort.timerS, [0, 5, 8], 8);
  d.sort.briefing = d.sort.briefing !== false;
  d.labels.groups = pick(d.labels.groups, ["2", "3", "4", "mixed"], "mixed");
  d.labels.level = pick(d.labels.level, [2, 3], def.labels.level);
  d.labels.mode = pick(d.labels.mode, ["recognise", "build", "mixed"], def.labels.mode);
  d.correlate.readouts = d.correlate.readouts !== false;
  d.correlate.meld = d.correlate.meld === true;
  d.timeline.cards = pick(d.timeline.cards, ["ladder", "closure", "crank", "mixed"], "mixed");
  d.threat.ask = pick(d.threat.ask, ["braa", "side", "aspect", "mixed"], "mixed");
  d.brevity.tier = pick(d.brevity.tier, [1, 2, 3], 1);
  d.brevity.direction = pick(d.brevity.direction, ["termToMeaning", "meaningToTerm", "mixed"], "mixed");
  return d;
}

type Dialog = "sop" | "names" | "voice" | "progress" | null;

export function DrillsApp() {
  const { t } = useTranslation();
  const [sop, setSopState] = useState<SopProfile>(() => sanitizeSop(sopStore.load()));
  const [names, setNamesState] = useState<Names>(() => sanitizeNames(namesStore.load()));
  const [difficulty, setDiffState] = useState<DrillDifficulty>(() =>
    sanitizeDifficulty(difficultyStore.load()),
  );
  const [voiceSettings, setVoiceState] = useState<VoiceSettings>(() => voiceStore.load());
  const [progress, setProgress] = useState(loadProgress);
  const [running, setRunning] = useState<DrillId | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  // Bumped on every start so a drill remounts even when the same drill starts again.
  const [runId, setRunId] = useState(0);
  // A weak-spot session: the planned focused sets and which one is running.
  const [session, setSession] = useState<{ plan: Focus[]; at: number } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new engine only when the voice changes
  const voice = useMemo(() => createVoice(voiceSettings), [voiceSettings.voiceURI]);
  useEffect(() => {
    document.title = t("drills.pageTitle");
  }, [t]);

  const setSop = (s: SopProfile) => {
    setSopState(s);
    sopStore.save(s);
  };
  const setNames = (n: Names) => {
    setNamesState(n);
    namesStore.save(n);
  };
  const setDifficulty = (d: DrillDifficulty) => {
    setDiffState(d);
    difficultyStore.save(d);
  };
  const setVoice = (v: VoiceSettings) => {
    setVoiceState(v);
    voiceStore.save(v);
  };

  const runFocused = useCallback(
    (f: Focus) => {
      voice.stopAll();
      setFocus({ drill: f.drill, subCase: f.subCase });
      setRunning(f.drill);
      setRunId((n) => n + 1);
    },
    [voice],
  );
  /** A focused set chosen by hand ends any session. */
  const practise = useCallback(
    (f: Focus) => {
      setSession(null);
      runFocused(f);
    },
    [runFocused],
  );
  const startSession = () => {
    const plan = sessionPlan(progress).map(({ drill, subCase }) => ({ drill, subCase }));
    const first = plan[0];
    if (!first) return;
    setSession({ plan, at: 0 });
    runFocused(first);
  };
  const sessionStep = useMemo((): SessionStep | null => {
    if (!session) return null;
    const next = session.plan[session.at + 1] ?? null;
    return {
      step: session.at + 1,
      total: session.plan.length,
      next,
      advance: () => {
        if (!next) return;
        setSession({ ...session, at: session.at + 1 });
        runFocused(next);
      },
    };
  }, [session, runFocused]);

  /** Replaces progress and every setting with a loaded backup, and saves them. */
  const loadBackup = (b: Backup) => {
    saveProgress(b.progress);
    setProgress(b.progress);
    setSop(sanitizeSop(b.sop));
    setNames(sanitizeNames(b.names));
    setDifficulty(sanitizeDifficulty(b.difficulty));
    setVoice(b.voice);
  };

  const ctx: DrillContext = useMemo(
    () => ({
      sop,
      names: sanitizeNames(names),
      difficulty: focus ? focusDifficulty(difficulty, focus) : difficulty,
      voiceSettings,
      voice,
      focus,
      practise,
      session: sessionStep,
    }),
    [sop, names, difficulty, voiceSettings, voice, focus, practise, sessionStep],
  );
  const exit = () => {
    voice.stopAll();
    setRunning(null);
    setFocus(null);
    setSession(null);
  };
  const start = (id: DrillId) => {
    setFocus(null);
    setSession(null);
    setRunning(id);
    setRunId((n) => n + 1);
  };

  return (
    <div className="dr-app">
      <SiteNav current="drills" />
      <header className="dr-header">
        <h1>{t("drills.title")}</h1>
        <div className="dr-header-actions">
          <button type="button" onClick={() => setDialog("names")} disabled={!!running}>
            {t("drills.header.callsigns")}
          </button>
          <button type="button" onClick={() => setDialog("sop")} disabled={!!running}>
            {t("drills.header.sop")}
          </button>
          <button type="button" onClick={() => setDialog("voice")} disabled={!!running}>
            {t("drills.header.voice")}
          </button>
          <button type="button" onClick={() => setDialog("progress")} disabled={!!running}>
            {t("drills.header.progress")}
          </button>
          <LanguageSelector />
        </div>
      </header>
      <main className="dr-main">
        {running === null && (
          <Menu
            difficulty={difficulty}
            setDifficulty={setDifficulty}
            progress={progress}
            onStart={start}
            onPractise={practise}
            onSession={startSession}
          />
        )}
        {running !== null && focus && (
          <p className="dr-focus-note">
            {sessionStep &&
              `${t("drills.session.step", { step: sessionStep.step, total: sessionStep.total })} · `}
            {t("drills.weak.focus", {
              drill: t(`drills.menu.${focus.drill}.title`),
              name: subCaseName(t, { ...focus, box: 1 }),
            })}
          </p>
        )}
        {(running === "bullseye" || running === "braa" || running === "mixed") && (
          <CockpitDrill key={runId} kind={running} ctx={ctx} progress={progress} onExit={exit} />
        )}
        {running === "correlate" && (
          <CorrelateDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />
        )}
        {running === "picture" && <PictureDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
        {running === "sort" && <SortDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
        {running === "labels" && <LabelsDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
        {running === "threat" && <ThreatDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
        {running === "timeline" && <TimelineDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
        {running === "brevity" && <BrevityDrill key={runId} ctx={ctx} progress={progress} onExit={exit} />}
      </main>
      {running === null && <SiteFooter product="drills" className="dr-footer" />}
      {dialog === "sop" && <SopDialog sop={sop} onChange={setSop} onClose={() => setDialog(null)} />}
      {dialog === "names" && (
        <NamesDialog names={names} onChange={setNames} onClose={() => setDialog(null)} />
      )}
      {dialog === "voice" && (
        <VoiceDialog
          voice={voiceSettings}
          provider={voice}
          names={sanitizeNames(names)}
          onChange={setVoice}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "progress" && (
        <ProgressDialog
          progress={progress}
          makeBackup={() => makeBackup({ progress, sop, names, difficulty, voice: voiceSettings })}
          onLoad={loadBackup}
          onReset={() => setProgress(resetProgress())}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
