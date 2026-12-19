import { useState } from "react";
import { useAuthenticator } from "@aws-amplify/ui-react";
import { api, put, type Consent, type Me } from "../api";

const LABELS: { key: keyof Consent; title: string; locked?: boolean }[] = [
  { key: "companion", title: "Use the companion (required)", locked: true },
  { key: "trend_analysis", title: "Notice patterns in my check-ins" },
  { key: "counsellor_flags", title: "Let a counsellor know if a pattern looks worrying" },
  { key: "counsellor_excerpts", title: "Let counsellors read my journal lines" },
  { key: "model_improvement", title: "Use de-identified data to improve Augur" },
];

export default function Settings({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const { signOut } = useAuthenticator((c) => [c.user]);  // Provider is mounted in main.tsx, also in mock mode
  const [c, setC] = useState<Consent>(me.consent!);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaved(false);
    onChange(await put<Me>("/me/consent", c));
    setSaved(true);
  };
  const erase = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/me", { method: "DELETE" });
      signOut();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card">
        <h1>Your privacy choices</h1>
        <div className="consent-list">
          {LABELS.map((o) => (
            <label key={o.key} className={`consent ${o.locked ? "locked" : ""}`}>
              <input type="checkbox" checked={c[o.key]} disabled={o.locked}
                onChange={(e) => { setSaved(false); setC({ ...c, [o.key]: e.target.checked }); }} />
              <span>{o.title}</span>
            </label>
          ))}
        </div>
        <button className="primary" onClick={save}>Save choices</button>
        {saved && <span className="muted small"> Saved.</span>}
      </section>
      <section className="card">
        <h2>Delete my data</h2>
        <p className="muted">
          This permanently deletes your check-ins, conversations, flags and profile from Augur. It can't be undone.
          Type <b>DELETE</b> to confirm.
        </p>
        <div className="row">
          <input className="text" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" />
          <button className="danger" disabled={confirm !== "DELETE" || busy} onClick={erase}>
            {busy ? "Deleting…" : "Delete everything"}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    </>
  );
}
