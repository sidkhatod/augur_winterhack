import { useState } from "react";
import { put, type Consent as C, type Me } from "../api";

const OPTIONS: { key: keyof C; title: string; text: string; locked?: boolean }[] = [
  { key: "companion", title: "Use the companion", text: "Chat and daily check-ins. Required to use Augur.", locked: true },
  { key: "trend_analysis", title: "Notice patterns", text: "Augur looks at your check-ins over days to spot when things are getting harder." },
  { key: "counsellor_flags", title: "Let a counsellor know", text: "If a pattern looks worrying, your campus counsellor sees a summary so they can reach out." },
  { key: "counsellor_excerpts", title: "Share my words", text: "Counsellors may read your journal lines, not just the summary." },
  { key: "model_improvement", title: "Help improve Augur", text: "De-identified data may be used to improve the models." },
];

export default function Consent({ name, onDone }: { name: string; onDone: (m: Me) => void }) {
  const [c, setC] = useState<C>({ companion: true, trend_analysis: true, counsellor_flags: true, counsellor_excerpts: false, model_improvement: false });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      onDone(await put<Me>("/me/consent", c));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="card">
      <h1>Hi {name}, before we start</h1>
      <p className="muted">You decide what Augur can do. You can change this later.</p>
      <div className="consent-list">
        {OPTIONS.map((o) => (
          <label key={o.key} className={`consent ${o.locked ? "locked" : ""}`}>
            <input type="checkbox" checked={c[o.key]} disabled={o.locked}
              onChange={(e) => setC({ ...c, [o.key]: e.target.checked })} />
            <span><b>{o.title}</b><br /><span className="muted">{o.text}</span></span>
          </label>
        ))}
      </div>
      <div className="notice">
        <b>One thing that's always on:</b> if you tell Augur you might be in danger, the counselling team is told
        so a person can help. Augur is a support tool, not a therapist.
      </div>
      <button className="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "I understand, continue"}</button>
    </section>
  );
}
