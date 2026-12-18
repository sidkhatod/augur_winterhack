import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";

type Week = { week: string; students: number | null; suppressed: boolean; checkins?: number;
  mood?: number | null; sleep_hours?: number | null; stress?: number | null; energy?: number | null; top_topics?: string[] };
type Report = {
  k_min: number; enrolled: number; weekly: Week[];
  funnel: { raised: number; alerts: number; acknowledged: number; closed: number;
    outcomes: Record<string, number>; median_minutes_to_ack_alerts: number | null };
  by_tier: Record<string, number>;
};

const wk = (d: string) => "Wk of " + new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const OUTCOME: Record<string, string> = { confirmed: "Concern confirmed", already_in_care: "Already in care", not_a_concern: "Not a concern" };

export default function Analytics() {
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Report>("/analytics").then(setR).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="error">{error}</p>;
  if (!r) return <p className="muted">Loading…</p>;
  const shown = r.weekly.filter((w) => !w.suppressed);
  const f = r.funnel;
  const steps = [
    ["Flags raised", f.raised],
    ["Reached by a counsellor", f.acknowledged],
    ["Closed with an outcome", f.closed],
  ] as const;

  return (
    <section>
      <h1>Campus wellbeing</h1>
      <p className="muted">{r.enrolled} students enrolled. Weeks with fewer than {r.k_min} students checking in are hidden so no one can be identified.</p>
      <div className="grid">
        <div className="card">
          <h2>Weekly averages</h2>
          {shown.length === 0 ? <p className="muted">Not enough check-ins yet.</p> : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={shown} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="week" tickFormatter={wk} tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                <Tooltip labelFormatter={(d) => wk(String(d))} />
                <Legend />
                <Line dataKey="mood" name="Mood" stroke="var(--accent)" strokeWidth={2} />
                <Line dataKey="sleep_hours" name="Sleep (h)" stroke="#5b6abf" strokeWidth={2} />
                <Line dataKey="stress" name="Stress" stroke="var(--warn)" strokeWidth={2} />
                <Line dataKey="energy" name="Energy" stroke="#8a8f2a" strokeWidth={2} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          )}
          <table className="mini-table">
            <thead><tr><th>Week</th><th>Students</th><th>Check-ins</th><th>Common topics</th></tr></thead>
            <tbody>
              {r.weekly.map((w) => (
                <tr key={w.week}>
                  <td>{wk(w.week)}</td>
                  {w.suppressed ? <td colSpan={3} className="muted">fewer than {r.k_min} students, hidden</td> : (
                    <><td>{w.students}</td><td>{w.checkins}</td><td>{(w.top_topics ?? []).join(", ") || "none"}</td></>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2>From flag to follow-up</h2>
          <div className="funnel">
            {steps.map(([label, n]) => (
              <div key={label} className="funnel-step">
                <div className="funnel-bar" style={{ width: `${f.raised ? Math.max(8, (100 * n) / f.raised) : 8}%` }} />
                <span><b>{n}</b> {label}</span>
              </div>
            ))}
          </div>
          <p className="muted small">
            {f.alerts} live alerts · median time to acknowledge: {f.median_minutes_to_ack_alerts != null ? `${f.median_minutes_to_ack_alerts} min` : "n/a yet"}
          </p>
          {Object.keys(f.outcomes).length > 0 && (
            <ul>{Object.entries(f.outcomes).map(([k, v]) => <li key={k}>{OUTCOME[k] ?? k}: {v}</li>)}</ul>
          )}
          <h2>Open by priority</h2>
          <div className="row wrap">
            {Object.entries(r.by_tier).map(([t, n]) => <span key={t} className={`tier ${t}`}>{t}: {n}</span>)}
          </div>
        </div>
      </div>
    </section>
  );
}
