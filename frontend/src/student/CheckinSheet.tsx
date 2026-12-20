import { useState } from "react";
import { post, type Resource } from "../api";
import { MicButton } from "../components/voice";
import { Icon, Mascot, save, store, todayKey } from "../ui/kit";
import { CHIP_GROUPS, MoodPicker, toCheckin, type MoodKey } from "../ui/moods";

export type LocalNote = { date: string; time: string; mood: MoodKey; tags: string[]; text: string };
export const notes = () => store<Record<string, LocalNote>>("augur.notes", {});

type Result = { crisis: null | { message: string; resources: Resource[] } };

export default function CheckinSheet({ initial, onClose, onSaved, onCrisis }:
  { initial?: MoodKey; onClose: () => void; onSaved: () => void; onCrisis: () => void }) {
  const [mood, setMood] = useState<MoodKey | null>(initial ?? null);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const now = new Date();
  const toggle = (t: string) => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));

  const saveIt = async () => {
    if (!mood) return;
    setBusy(true);
    setError("");
    try {
      const r = await post<Result>("/checkins", { ...toCheckin(mood, tags), journal: text.trim() || undefined });
      const all = notes();
      all[todayKey()] = { date: todayKey(), time: now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }), mood, tags, text: text.trim() };
      save("augur.notes", all);
      onSaved();
      if (r.crisis) { onCrisis(); return; }
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-bg" role="dialog" aria-modal>
      <div className="sheet">
        <div className="sheet-head">
          <button className="round" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          <span className="muted small">{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })} · {now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
          <button className="linkish" disabled={!mood || busy || done} onClick={saveIt}><Icon name="check" size={16} /> Save</button>
        </div>
        {done ? (
          <div className="sheet-done">
            <Mascot size={90} mood="happy" />
            <h2>Saved. Thanks for checking in.</h2>
            <p className="muted">{mood === "bad" || mood === "awful" ? "That sounds like a heavy day. Augur is here if you want to talk it through." :
              tags.includes("under 5h") ? "Short sleep makes everything harder. A wind-down tonight might help." : "Small check-ins add up. Have a gentle day."}</p>
            <button className="primary" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <div className="sheet-card">
              <h2 className="center">How are you?</h2>
              <MoodPicker value={mood} onPick={setMood} />
            </div>
            <h2 className="sheet-q">What have you been up to?</h2>
            {CHIP_GROUPS.map((g) => (
              <div key={g.title} className="sheet-card">
                <b className="small">{g.title}</b>
                <div className="chips">{g.chips.map((c) => <button key={c} className={`chip ${tags.includes(c) ? "sel" : ""}`} onClick={() => toggle(c)}>{c}</button>)}</div>
              </div>
            ))}
            <div className="sheet-card">
              <b className="small">Quick note</b>
              <div className="note-row">
                <textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Anything on your mind? Saved on your phone; Augur only reads it to notice how you are doing." />
                <MicButton onText={(t) => setText((p) => (p ? p + " " : "") + t)} />
              </div>
            </div>
            {error && <p className="error">{error}</p>}
            <button className="primary big wide" disabled={!mood || busy} onClick={saveIt}>{busy ? "Saving…" : mood ? "Save check-in" : "Pick a mood to save"}</button>
          </>
        )}
      </div>
    </div>
  );
}
