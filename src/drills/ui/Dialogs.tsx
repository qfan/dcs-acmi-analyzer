/** Settings dialogs: SOP numbers, callsigns, voice and progress. Every change is saved straight away. */
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Backup, parseBackup } from "../backup.ts";
import type { CallScript } from "../calls/script.ts";
import type { Progress } from "../progress.ts";
import type { VoiceSettings } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { DEFAULT_SOP, SOP_FIELDS, SOP_SECTIONS, type SopProfile, sanitizeSop } from "../settings/sop.ts";
import { mergeDefaults } from "../settings/store.ts";
import { englishVoices, type VoiceProvider } from "../voice/provider.ts";
import { weakSpots } from "../weakSpots.ts";

function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="dr-modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dr-modal" role="dialog" aria-label={title}>
        <div className="dr-modal-head">
          <h2>{title}</h2>
          <button type="button" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SopDialog({
  sop,
  onChange,
  onClose,
}: {
  sop: SopProfile;
  onChange: (s: SopProfile) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const exportJson = () => download(JSON.stringify(sop, null, 2), "bvr-drills-sop.json");
  const importJson = async (f: File | undefined) => {
    if (!f) return;
    try {
      onChange(sanitizeSop(mergeDefaults(DEFAULT_SOP, JSON.parse(await f.text()))));
    } catch {
      window.alert(t("drills.sop.importFailed"));
    }
  };
  return (
    <Modal title={t("drills.sop.title")} onClose={onClose}>
      <p className="dr-hint">{t("drills.sop.intro")}</p>
      {SOP_SECTIONS.map((sec) => (
        <fieldset key={sec} className="dr-fieldset">
          <legend>{t(`drills.sop.sections.${sec}`)}</legend>
          {SOP_FIELDS.filter((f) => f.section === sec).map((f) => (
            <label key={f.key} className="dr-field" title={t(`drills.sop.sources.${f.source}`)}>
              <span>{t(`drills.sop.fields.${f.key}`)}</span>
              <input
                type="number"
                min={f.min}
                max={f.max}
                step={f.step}
                value={sop[f.key]}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (Number.isFinite(v)) onChange({ ...sop, [f.key]: Math.max(f.min, Math.min(f.max, v)) });
                }}
              />
              <span className="dr-unit">{t(`drills.sop.units.${f.unit}`)}</span>
              <span className={sop[f.key] === DEFAULT_SOP[f.key] ? "dr-src" : "dr-src changed"}>
                {sop[f.key] === DEFAULT_SOP[f.key]
                  ? t(`drills.sop.sources.${f.source}`)
                  : t("drills.sop.changed", { v: DEFAULT_SOP[f.key] })}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="dr-actions">
        <button type="button" onClick={() => onChange({ ...DEFAULT_SOP })}>
          {t("drills.sop.reset")}
        </button>
        <button type="button" onClick={exportJson}>
          {t("drills.sop.export")}
        </button>
        <label className="dr-file">
          {t("drills.sop.import")}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void importJson(e.target.files?.[0])}
          />
        </label>
      </div>
    </Modal>
  );
}

export function NamesDialog({
  names,
  onChange,
  onClose,
}: {
  names: Names;
  onChange: (n: Names) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const text = (key: "flight" | "aic" | "bullseye" | "otherFlights", spoken?: keyof Names) => (
    <div className="dr-name-row">
      <label className="dr-field">
        <span>{t(`drills.names.${key}`)}</span>
        <input
          value={String(names[key])}
          onChange={(e) => onChange({ ...names, [key]: e.target.value.toUpperCase() })}
        />
      </label>
      {spoken && (
        <label className="dr-field">
          <span>{t("drills.names.spokenAs")}</span>
          <input
            value={String(names[spoken])}
            placeholder={t("drills.names.spokenAuto")}
            onChange={(e) => onChange({ ...names, [spoken]: e.target.value })}
          />
        </label>
      )}
    </div>
  );
  return (
    <Modal title={t("drills.names.title")} onClose={onClose}>
      <p className="dr-hint">{t("drills.names.intro")}</p>
      {text("flight", "flightSpoken")}
      {text("aic", "aicSpoken")}
      {text("bullseye", "bullseyeSpoken")}
      {text("otherFlights")}
      <div className="dr-row">
        <span className="dr-label">{t("drills.names.controlType")}</span>
        <div className="dr-seg">
          {([1, 2, 3] as const).map((n) => (
            <button
              type="button"
              key={n}
              className={names.controlType === n ? "on" : ""}
              onClick={() => onChange({ ...names, controlType: n })}
            >
              {t("drills.names.type", { n })}
            </button>
          ))}
        </div>
      </div>
      <p className="dr-hint">{t("drills.names.controlTypeHint")}</p>
    </Modal>
  );
}

export function VoiceDialog({
  voice,
  provider,
  names,
  onChange,
  onClose,
}: {
  voice: VoiceSettings;
  provider: VoiceProvider;
  names: Names;
  onChange: (v: VoiceSettings) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(englishVoices);
  useEffect(() => {
    void provider.ready().then(() => setVoices(englishVoices()));
  }, [provider]);
  const test = () => {
    const script: CallScript = {
      id: "test",
      speaker: "aic",
      forOwnFlight: true,
      segments: [
        { kind: "name", text: names.flight, spoken: names.flightSpoken },
        { kind: "sep" },
        { kind: "name", text: names.aic, spoken: names.aicSpoken },
        { kind: "sep" },
        { kind: "word", text: "SINGLE GROUP" },
        { kind: "name", text: names.bullseye, spoken: names.bullseyeSpoken },
        { kind: "bearing", deg: 210 },
        { kind: "sep" },
        { kind: "range", nm: 26 },
        { kind: "sep" },
        { kind: "altitude", k: 30 },
        { kind: "sep" },
        { kind: "word", text: "TRACK NORTH" },
        { kind: "sep" },
        { kind: "word", text: "HOSTILE" },
      ],
    };
    provider.stopAll();
    provider.play(script, { rate: voice.rate, volume: voice.volume, radioFx: voice.radioFx });
  };
  return (
    <Modal title={t("drills.voice.title")} onClose={onClose}>
      {!provider.available && <p className="dr-warn">{t("drills.voice.unavailable")}</p>}
      <label className="dr-field">
        <span>{t("drills.voice.voice")}</span>
        <select value={voice.voiceURI} onChange={(e) => onChange({ ...voice, voiceURI: e.target.value })}>
          <option value="">{t("drills.voice.auto")}</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} ({v.lang})
            </option>
          ))}
        </select>
      </label>
      <label className="dr-field">
        <span>{t("drills.voice.rate")}</span>
        <input
          type="range"
          min={0.6}
          max={1.8}
          step={0.05}
          value={voice.rate}
          onChange={(e) => onChange({ ...voice, rate: Number.parseFloat(e.target.value) })}
        />
        <span className="dr-unit">{voice.rate.toFixed(2)}×</span>
      </label>
      <label className="dr-field">
        <span>{t("drills.voice.volume")}</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={voice.volume}
          onChange={(e) => onChange({ ...voice, volume: Number.parseFloat(e.target.value) })}
        />
      </label>
      <label className="dr-check">
        <input
          type="checkbox"
          checked={voice.radioFx}
          onChange={(e) => onChange({ ...voice, radioFx: e.target.checked })}
        />
        {t("drills.voice.radioFx")}
      </label>
      <label className="dr-check">
        <input
          type="checkbox"
          checked={voice.subtitles}
          onChange={(e) => onChange({ ...voice, subtitles: e.target.checked })}
        />
        {t("drills.voice.subtitles")}
      </label>
      <p className="dr-hint">{t("drills.voice.subtitlesHint")}</p>
      <div className="dr-actions">
        <button type="button" className="dr-primary" onClick={test}>
          {t("drills.voice.test")}
        </button>
      </div>
    </Modal>
  );
}

export function ProgressDialog({
  progress,
  makeBackup,
  onLoad,
  onReset,
  onClose,
}: {
  progress: Progress;
  /** The backup file's text, made when the player asks for it. */
  makeBackup: () => string;
  onLoad: (b: Backup) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const bests = Object.keys(progress.bests).length;
  const weak = weakSpots(progress, Number.POSITIVE_INFINITY).length;
  const save = () =>
    download(makeBackup(), `bvr-drills-backup-${new Date().toISOString().slice(0, 10)}.json`);
  const load = async (f: File | undefined) => {
    if (!f) return;
    const b = parseBackup(await f.text());
    if (!b) {
      window.alert(t("drills.progress.loadFailed"));
      return;
    }
    if (window.confirm(t("drills.progress.loadConfirm"))) onLoad(b);
  };
  return (
    <Modal title={t("drills.progress.title")} onClose={onClose}>
      <p>{t("drills.progress.summary", { bests, weak })}</p>
      <p className="dr-hint">{t("drills.progress.backupHint")}</p>
      <div className="dr-actions">
        <button type="button" className="dr-primary" onClick={save}>
          {t("drills.progress.save")}
        </button>
        <label className="dr-file">
          {t("drills.progress.load")}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="dr-actions">
        <button
          type="button"
          onClick={() => {
            if (window.confirm(t("drills.progress.resetConfirm"))) onReset();
          }}
        >
          {t("drills.progress.reset")}
        </button>
      </div>
    </Modal>
  );
}
