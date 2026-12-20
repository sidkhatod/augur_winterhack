import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, post, type RiskScore, type StudentDetail } from "../api";

const short = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function Series({ data, k, label, max, from }: { data: StudentDetail["series"]; k: string; label: string; max: number; from?: string }) {
  return (
    <div className="mini">
      <div className="mini-label">{label}</div>
      <ResponsiveContainer width="100%" height={140}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          {from && <ReferenceArea x1={from} x2={data[data.length - 1]?.date} fill="var(--warn-tint)" />}
          <XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11 }} interval="preserveStartEnd" />
          <YAxis domain={[0, max]} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(d) => short(String(d))} />
          <Line type="monotone" dataKey={k} stroke="var(--accent)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const SIGNAL_LABEL: Record<string, string> = {
  mood: "Mood", sleep_hours: "Sleep (h)", social_contact: "Time with people", stress: "Stress", energy: "Energy",
  motivation: "Motivation", academic_load: "Academic load", neg_affect: "Negative emotion (text)",
  distortion_load: "Thinking patterns (text)", hopelessness: "Hopelessness (text)",
};

function ScoreCard({ s }: { s: RiskScore }) {
  const [lo, hi] = s.interval_80;
  const rows = Object.entries(s.signals).sort((a, b) => b[1].p_worse - a[1].p_worse);
  return (
    <div className="scorecard">
      <div className="score-top">
        <div>
          <div className="score-big">{Math.round(s.score)}<span className="muted small"> / 100</span></div>
          <div className="muted small">80% range {Math.round(lo)}–{Math.round(hi)} · {s.confidence} confidence</div>
        </div>
        <div className="muted small right">
          Weights: {s.model_info.weights === "fitted" ? `refit from ${s.model_info.labels} counsellor outcomes` : "prior (not yet refit)"}
        </div>
      </div>
      <div className="score-bar" aria-hidden>
        <div className="score-range" style={{ left: `${lo}%`, width: `${Math.max(1, hi - lo)}%` }} />
        <div className="score-dot" style={{ left: `${s.score}%` }} />
        {[53, 72, 88].map((c) => <div key={c} className="score-cut" style={{ left: `${c}%` }} />)}
      </div>
      <div className="muted small score-legend"><span>watch 53</span><span>elevated 72</span><span>high 88</span></div>
      <h3>Main reasons</h3>
      <ul>{s.drivers.map((d) => <li key={d}>{d}</li>)}</ul>
      <details>
        <summary>Every signal: this week vs their own usual</summary>
        <table className="sig">
          <thead><tr><th>Signal</th><th>Usual</th><th>This week</th><th>P(real worsening)</th><th>Began</th></tr></thead>
          <tbody>
            {rows.map(([k, p]) => (
              <tr key={k} className={p.p_worse >= 0.8 ? "hot" : ""}>
                <td>{SIGNAL_LABEL[k] ?? k}</td><td>{p.baseline_mean}</td><td>{p.recent_mean} <span className="muted small">n={p.n_recent}</span></td>
                <td>{Math.round(100 * p.p_worse)}%</td>
                <td>{p.since && (p.p_worse_change ?? 0) >= 0.5 ? short(p.since) : "—"}</td>
              </tr>
            ))}
            <tr><td>Check-ins</td><td>{s.engagement.baseline}/{s.engagement.baseline_days} days</td>
              <td>{s.engagement.recent}/{s.engagement.recent_days} days</td><td colSpan={2} className="muted small">missed days count as evidence</td></tr>
          </tbody>
        </table>
      </details>
    </div>
  );
}

const OUTCOMES = [
  ["confirmed", "Take on as client"],
  ["already_in_care", "Already in care"],
  ["not_a_concern", "Not a concern"],
] as const;

export default function StudentView({ id: idProp, embedded = false, onChanged }: { id?: string; embedded?: boolean; onChanged?: () => void }) {
  const params = useParams();
  const id = idProp ?? params.id;
  const [d, setD] = useState<StudentDetail | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<StudentDetail>(`/students/${id}`).then(setD).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">Loading…</p>;
  const active = d.flags.filter((f) => f.status === "open" || f.status === "acknowledged");
  const flagged = d.series.length > 7 ? d.series[d.series.length - 7].date : undefined;
  const close = async (flag_id: string, outcome: string) => {
    await post("/flags/outcome", { flag_id, outcome });
    await load();
    onChanged?.();
  };

  return (
    <section>
      {!embedded && <Link to="/referrals" className="link">← Back</Link>}
      <h1>{d.student.name}</h1>
      <div className="grid">
        <div className="card">
          <h2>Why Augur flagged this</h2>
          {active.length === 0 && <p className="muted">No open flags.</p>}
          {active.map((f) => (
            <div key={f.flag_id} className="why">
              <span className={`tier ${f.tier}`}>{f.tier}</span> <b>{f.kind === "alert" ? "Live alert" : f.kind === "request" ? "Asked for a counsellor" : "Pattern"}</b>
              {!(f.kind === "trend" && d.score) && <ul>{f.explanations.map((e) => <li key={e}>{e}</li>)}</ul>}
              <div className="muted small">Your outcome trains Augur's weights for this campus.</div>
              <div className="row wrap">
                {OUTCOMES.map(([o, label]) => <button key={o} onClick={() => close(f.flag_id, o)}>{label}</button>)}
              </div>
            </div>
          ))}
          {d.shared && (
            <div className="soap shared-box">
              <div className="soap-label">Shared by the student · {d.shared.consent_level}{d.shared.slot ? ` · asked for ${d.shared.slot}` : ""}</div>
              {d.shared.summary.shared && <p><b>S</b> {d.shared.summary.shared}</p>}
              {d.shared.summary.measured && <p><b>O</b> {d.shared.summary.measured}</p>}
              {d.shared.summary.pattern && <p><b>A</b> {d.shared.summary.pattern}</p>}
              {d.shared.summary.next_step && <p><b>P</b> {d.shared.summary.next_step}</p>}
              {d.shared.note && <p className="muted small">Note: {d.shared.note}</p>}
            </div>
          )}
          {d.contact && <p className="small">Contact (shared by the student or a live alert): <b>{d.contact}</b></p>}
          {d.score && <ScoreCard s={d.score} />}
          {d.soap && (
            <div className="soap">
              <div className="soap-label">{d.soap.label}</div>
              {(["subjective", "objective", "assessment", "plan"] as const).map((k) =>
                d.soap![k] ? <p key={k}><b>{k[0].toUpperCase()}</b> {d.soap![k]}</p> : null)}
            </div>
          )}
        </div>
        <div className="card">
          <h2>Last 3 weeks <span className="muted small">(shaded: this week)</span></h2>
          <Series data={d.series} k="mood" label="Mood (1-10)" max={10} from={flagged} />
          <Series data={d.series} k="sleep_hours" label="Sleep (hours)" max={12} from={flagged} />
          <Series data={d.series} k="social_contact" label="Time with people (0-3)" max={3} from={flagged} />
          <Series data={d.series} k="stress" label="Stress (1-10)" max={10} from={flagged} />
          {d.series.some((r) => r.energy != null) && <>
            <Series data={d.series} k="energy" label="Energy (1-10)" max={10} from={flagged} />
            <Series data={d.series} k="motivation" label="Motivation (1-10)" max={10} from={flagged} />
            <Series data={d.series} k="academic_load" label="Academic load (1-10)" max={10} from={flagged} />
          </>}
        </div>
      </div>
      {d.student.consent?.counsellor_excerpts && d.series.some((r) => r.journal) && (
        <div className="card">
          <h2>Shared journal lines</h2>
          {d.series.filter((r) => r.journal).map((r) => <p key={r.date}><span className="muted small">{short(r.date)}</span> {r.journal}</p>)}
        </div>
      )}
    </section>
  );
}
