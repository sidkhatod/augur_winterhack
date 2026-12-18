import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, post, type Flag } from "../api";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const KIND = { alert: "Live alert", trend: "Pattern", request: "Asked for a counsellor" } as const;

export default function Queue() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(() => api<{ flags: Flag[] }>("/flags").then((r) => setFlags(r.flags)), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const runInsights = async () => {
    setRunning(true);
    try {
      const r = await post<{ evaluated: number; flagged: unknown[] }>("/admin/run-insights", {});
      setNote(`Checked ${r.evaluated} students; ${r.flagged.length} need attention.`);
      await load();
    } finally {
      setRunning(false);
    }
  };
  const ack = async (f: Flag) => {
    await post("/flags/ack", { flag_id: f.flag_id });
    await load();
  };

  const alerts = flags?.filter((f) => f.kind === "alert" && f.status === "open") ?? [];
  const rest = flags?.filter((f) => !(f.kind === "alert" && f.status === "open")) ?? [];

  return (
    <section>
      <div className="queue-head">
        <div>
          <h1>Students who may need you</h1>
          <p className="muted">Live alerts first, then patterns by priority. Refreshes every 15 seconds.</p>
        </div>
        <button className="primary" onClick={runInsights} disabled={running}>{running ? "Checking…" : "Run insights now"}</button>
      </div>
      {note && <p className="notice">{note}</p>}
      {!flags && <p className="muted">Loading…</p>}

      {alerts.map((f) => (
        <div key={f.flag_id} className="flag alert">
          <div>
            <div className="flag-title"><span className={`tier ${f.tier}`}>{f.tier}</span> {f.student_name ?? "Student"} · {KIND[f.kind]}</div>
            <div className="muted">{f.explanations.join(" · ")} · from {f.origin} · {ago(f.created_at)}</div>
          </div>
          <div className="row">
            <Link className="button" to={`/students/${f.student_id}`}>Open</Link>
            <button className="primary" onClick={() => ack(f)}>Acknowledge</button>
          </div>
        </div>
      ))}

      {rest.map((f) => (
        <Link key={f.flag_id} to={`/students/${f.student_id}`} className="flag">
          <div>
            <div className="flag-title"><span className={`tier ${f.tier}`}>{f.tier}</span> {f.student_name ?? "Student"} · {KIND[f.kind]}
              {f.status === "acknowledged" && <span className="pill small">acknowledged</span>}</div>
            <div className="muted">{f.explanations.join(" · ")}</div>
          </div>
          <span className="muted small">{ago(f.created_at)}</span>
        </Link>
      ))}
      {flags && flags.length === 0 && <p className="muted">No one is flagged right now.</p>}
    </section>
  );
}
