import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, type CheckInRow } from "../api";

const short = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function Mini({ rows, k, label, max }: { rows: CheckInRow[]; k: keyof CheckInRow; label: string; max: number }) {
  return (
    <div className="mini">
      <div className="mini-label">{label}</div>
      <ResponsiveContainer width="100%" height={120}>
        <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11 }} interval="preserveStartEnd" />
          <YAxis domain={[0, max]} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(d) => short(String(d))} />
          <Line type="monotone" dataKey={k as string} stroke="var(--accent)" strokeWidth={2} dot={{ r: 2 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function MyWeek() {
  const [rows, setRows] = useState<CheckInRow[] | null>(null);
  useEffect(() => {
    api<{ checkins: CheckInRow[] }>("/checkins?days=14").then((r) => setRows(r.checkins)).catch(() => setRows([]));
  }, []);
  if (!rows) return <p className="muted center">Loading…</p>;
  if (rows.length < 2) return <section className="card"><h1>My weeks</h1><p className="muted">Check in a few days in a row and your patterns will show up here.</p></section>;
  return (
    <section className="card">
      <h1>My last two weeks</h1>
      <Mini rows={rows} k="mood" label="Mood (1-10)" max={10} />
      <Mini rows={rows} k="sleep_hours" label="Sleep (hours)" max={12} />
      <Mini rows={rows} k="stress" label="Stress (1-10)" max={10} />
      {rows.some((r) => r.energy != null) && <Mini rows={rows} k="energy" label="Energy (1-10)" max={10} />}
      <p className="muted small">Only you and, if you allowed it, your campus counsellor can see this.</p>
    </section>
  );
}
