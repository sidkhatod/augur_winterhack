import { useState } from "react";
import { put, type Consent as C, type Me } from "../api";
import { Mascot } from "../ui/kit";

const OPTIONS: { key: keyof C; title: string; text: string; locked?: boolean }[] = [
  { key: "companion", title: "Use the companion", text: "Chat and daily check-ins. Required to use Augur.", locked: true },
  { key: "trend_analysis", title: "Notice patterns", text: "Augur looks at your check-ins over days to spot when things are getting harder." },
  { key: "counsellor_flags", title: "Let a counsellor know", text: "If a pattern looks worrying, your campus counsellor sees a summary so they can reach out." },
  { key: "counsellor_excerpts", title: "Share my words", text: "Counsellors may read your journal lines, not just the summary." },
  { key: "model_improvement", title: "Help improve Augur", text: "De-identified data may be used to improve the models." },
];

export default function Consent({ name, onDone, onDecline }: { name: string; onDone: (m: Me) => void; onDecline: () => void }) {
  const [c, setC] = useState<C>({ companion: true, trend_analysis: true, counsellor_flags: true, counsellor_excerpts: false, model_improvement: false });
  const [custom, setCustom] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      onDone(await put<Me>("/me/consent", c));
    } finally {
      setSaving(false);
    }
  };
  if (declined) {
    return (
      <div className="center-screen">
        <div className="consent-card">
          <Mascot size={80} mood="calm" />
          <h1>That's okay.</h1>
          <p className="muted">Augur needs these to work, so we can't continue without them. If you need someone now, Tele-MANAS is free,
            24x7: <a href="tel:14416"><b>14416</b></a>. You can come back any time.</p>
          <div className="row center"><button className="ghost" onClick={() => setDeclined(false)}>Go back</button><button className="linkish" onClick={onDecline}>Sign out</button></div>
        </div>
      </div>
    );
  }
  return (
    <div className="center-screen">
      <div className="consent-card">
        <Mascot size={88} mood="happy" />
        <h1>Welcome, {name}</h1>
        <p className="lead">Augur is a companion for the everyday stuff: check in, talk things through, learn small skills, and reach a
          campus counsellor early when you need one. It's an AI, not a therapist.</p>
        <ul className="promise">
          <li>Your chats are private. Counsellors see summaries only if a pattern looks worrying.</li>
          <li>If you might be in danger, the counselling team is told so a person can help.</li>
          <li>You can change your choices or delete everything at any time.</li>
        </ul>
        {custom && (
          <div className="consent-list">
            {OPTIONS.map((o) => (
              <label key={o.key} className={`consent ${o.locked ? "locked" : ""}`}>
                <input type="checkbox" checked={c[o.key]} disabled={o.locked} onChange={(e) => setC({ ...c, [o.key]: e.target.checked })} />
                <span><b>{o.title}</b><br /><span className="muted small">{o.text}</span></span>
              </label>
            ))}
          </div>
        )}
        <p className="fine">
          By continuing you agree to Augur's Terms and Privacy Notice: Augur processes your check-ins, journal themes and chats to support
          you and, with the choices above, to alert your campus counselling team. Data is stored encrypted in India (AWS Mumbai); prompts are
          processed by an AI model provider. Augur is not a medical device and does not diagnose. In an emergency call 112.
          {!custom && <> <button className="linkish small" onClick={() => setCustom(true)}>Customise my choices</button></>}
        </p>
        <div className="row center">
          <button className="ghost" onClick={() => setDeclined(true)}>Decline</button>
          <button className="primary big" onClick={save} disabled={saving}>{saving ? "Saving…" : "Accept and continue"}</button>
        </div>
      </div>
    </div>
  );
}
