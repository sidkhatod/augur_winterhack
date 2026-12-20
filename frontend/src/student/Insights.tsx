import { useMemo, useState } from "react";
import { Bar, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CheckInRow } from "../api";
import { Icon, todayKey } from "../ui/kit";
import { MOODS, MoodFace, moodOf } from "../ui/moods";
import { notes } from "./CheckinSheet";
import { useStudent } from "./StudentApp";

const daysAgo = (d: string) => Math.round((new Date(todayKey() + "T00:00:00").getTime() - new Date(d + "T00:00:00").getTime()) / 864e5);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

// Happiness index (0-100), computed in the browser from the student's own check-ins:
// 60% mood, 25% sleep (8 h = full), 15% time with people.
function happiness(rows: CheckInRow[]) {
  if (!rows.length) return NaN;
  return Math.round(100 * avg(rows.map((r) =>
    0.6 * (((r.mood ?? 6) - 1) / 9) + 0.25 * Math.min((r.sleep_hours ?? 7) / 8, 1) + 0.15 * ((r.social_contact ?? 1) / 3))));
}

function patterns(rows: CheckInRow[]) {
  const out: { icon: string; title: string; text: string }[] = [];
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const low = rows.filter((r) => (r.mood ?? 6) <= 4);
  const prevShort = low.filter((r) => {
    const d = new Date(r.date + "T00:00:00"); d.setDate(d.getDate() - 1);
    const p = byDate.get(d.toLocaleDateString("en-CA"));
    return (r.sleep_hours ?? 8) < 6 || (p && (p.sleep_hours ?? 8) < 6);
  });
  if (low.length >= 2 && prevShort.length / low.length >= 0.5)
    out.push({ icon: "moon", title: "Short sleep comes before your low days", text: `On ${prevShort.length} of your ${low.length} low days, you slept under 6 hours that night or the night before.` });
  const local = notes();
  const ex = rows.filter((r) => local[r.date]?.tags?.includes("exercise"));
  const noEx = rows.filter((r) => !local[r.date]?.tags?.includes("exercise"));
  if (ex.length >= 2 && noEx.length >= 2 && avg(ex.map((r) => r.mood ?? 6)) - avg(noEx.map((r) => r.mood ?? 6)) >= 1)
    out.push({ icon: "spark", title: "Exercise lifts your mood", text: "Days with exercise average a noticeably better mood." });
  const people = rows.filter((r) => (r.social_contact ?? 0) >= 2), alone = rows.filter((r) => (r.social_contact ?? 0) === 0);
  if (people.length >= 2 && alone.length >= 2 && avg(people.map((r) => r.mood ?? 6)) - avg(alone.map((r) => r.mood ?? 6)) >= 1)
    out.push({ icon: "users", title: "Time with people helps", text: "Your mood is higher on days you spend time with others." });
  const dow = [0, 1, 2, 3, 4, 5, 6].map((d) => rows.filter((r) => new Date(r.date + "T00:00:00").getDay() === d));
  const all = avg(rows.map((r) => r.mood ?? 6));
  const worst = dow.map((g, d) => ({ d, n: g.length, m: avg(g.map((r) => r.mood ?? 6)) })).filter((x) => x.n >= 2).sort((a, b) => a.m - b.m)[0];
  if (worst && all - worst.m >= 1)
    out.push({ icon: "calendar", title: `${["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][worst.d]} feel heavier`, text: "Your mood tends to dip on this day. Planning something small you enjoy could help." });
  return out;
}

function streak(rows: CheckInRow[]) {
  const have = new Set(rows.map((r) => r.date));
  let n = 0;
  const d = new Date();
  if (!have.has(d.toLocaleDateString("en-CA"))) d.setDate(d.getDate() - 1);
  while (have.has(d.toLocaleDateString("en-CA"))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function Gauge({ counts, total }: { counts: number[]; total: number }) {
  let start = 180;
  const arcs = counts.map((c, i) => {
    const sweep = total ? (180 * c) / total : 0;
    const a0 = (start * Math.PI) / 180, a1 = ((start + sweep) * Math.PI) / 180;
    start += sweep;
    const p = (a: number, r: number) => `${100 + r * Math.cos(a)} ${100 + r * Math.sin(a)}`;
    return sweep > 0 ? <path key={i} d={`M ${p(a0, 80)} A 80 80 0 0 1 ${p(a1, 80)}`} stroke={MOODS[i].color} strokeWidth="22" fill="none" /> : null;
  });
  return (
    <svg viewBox="0 0 200 110" className="gauge">
      <path d="M 20 100 A 80 80 0 0 1 180 100" stroke="#eeeaf8" strokeWidth="22" fill="none" />
      {arcs}
      <text x="100" y="96" textAnchor="middle" className="gauge-n">{total}</text>
    </svg>
  );
}

export default function Insights() {
  const { rows } = useStudent();
  const [range, setRange] = useState<7 | 30 | 60>(30);
  const inRange = rows.filter((r) => daysAgo(r.date) < range);
  const prev = rows.filter((r) => daysAgo(r.date) >= range && daysAgo(r.date) < 2 * range);
  const idx = happiness(inRange), prevIdx = happiness(prev);
  const counts = MOODS.map((m) => inRange.filter((r) => moodOf(r.mood).key === m.key).length);
  const pats = useMemo(() => patterns(rows), [rows]);
  const chart = rows.filter((r) => daysAgo(r.date) < 14).map((r) => ({ d: new Date(r.date + "T00:00:00").getDate(), mood: r.mood, sleep: r.sleep_hours }));
  const local = notes();
  const reflections = Object.values(local).filter((n) => n.text).length;

  const month = todayKey().slice(0, 7);
  const first = new Date(month + "-01T00:00:00");
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 7) % 7;
  const byDate = new Map(rows.map((r) => [r.date, r]));

  return (
    <div className="page insights">
      <div className="c-head"><h1>Insights</h1><button className="ghost small" onClick={() => window.print()}><Icon name="note" size={16} /> My report</button></div>
      <div className="seg">{([[7, "Week"], [30, "Month"], [60, "60 days"]] as const).map(([n, l]) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>{l}</button>)}</div>

      <div className="ins-grid">
        <section className="card">
          <div className="sec-head"><h2>Happiness index</h2>{!isNaN(idx) && !isNaN(prevIdx) && <span className="pill">{idx - prevIdx >= 3 ? "Rising" : idx - prevIdx <= -3 ? "Dipping" : "Steady"}</span>}</div>
          <div className="big-index">{isNaN(idx) ? "–" : idx}<span> out of 100</span></div>
          {!isNaN(idx) && !isNaN(prevIdx) && <div className={idx >= prevIdx ? "good small" : "bad small"}>{idx >= prevIdx ? "up" : "down"} {Math.abs(idx - prevIdx)} from the previous {range === 7 ? "week" : "period"}</div>}
          <p className="muted small">Built from your check-ins, sleep and time with people. Worked out on your device only. A rough guide, not a test result.</p>
        </section>

        <section className="card">
          <h2>Mood count</h2>
          <Gauge counts={counts} total={inRange.length} />
          <div className="mood-counts">{MOODS.map((m, i) => <div key={m.key}><MoodFace mood={m} size={34} /><span className="cnt">{counts[i]}</span><span className="muted small">{m.label}</span></div>)}</div>
        </section>

        <section className="card">
          <h2>{first.toLocaleDateString("en-IN", { month: "long" })}</h2>
          <div className="cal">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d} className="cal-h">{d}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={"x" + i} />)}
            {Array.from({ length: daysIn }, (_, i) => {
              const key = `${month}-${String(i + 1).padStart(2, "0")}`;
              const r = byDate.get(key);
              return <span key={key} className={`cal-d ${key === todayKey() ? "today" : ""}`}>{r ? <MoodFace mood={moodOf(r.mood)} size={26} /> : <i>{i + 1}</i>}</span>;
            })}
          </div>
        </section>

        <section className="card">
          <h2>Mood and sleep</h2><p className="muted small">Last 14 days</p>
          <ResponsiveContainer width="100%" height={180}>
            <ComposedChart data={chart} margin={{ left: -24, right: 6 }}>
              <XAxis dataKey="d" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="sleep" name="Hours of sleep" fill="#dcd6ff" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              <Line dataKey="mood" name="Mood" stroke="#5b55d6" strokeWidth={2.5} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h2>Patterns Augur noticed</h2>
          {pats.length === 0 && <p className="muted small">Keep checking in. Patterns show up after a week or two.</p>}
          {pats.map((p) => <div key={p.title} className="pattern"><div className="t-ic lav"><Icon name={p.icon} /></div><div><b>{p.title}</b><div className="muted small">{p.text}</div></div></div>)}
        </section>

        <section className="card">
          <h2>Achievements</h2>
          <div className="ach">
            <div><div className="t-ic peach"><Icon name="spark" /></div><b>{streak(rows)}</b><span className="muted small">day streak</span></div>
            <div><div className="t-ic sky"><Icon name="book" /></div><b>{rows.length}</b><span className="muted small">total entries</span></div>
            <div><div className="t-ic mint"><Icon name="leaf" /></div><b>{Math.min(10, Math.floor(rows.length / 3) + (streak(rows) >= 7 ? 1 : 0) + Math.min(reflections, 3))}/10</b><span className="muted small">milestones</span></div>
          </div>
        </section>
      </div>
    </div>
  );
}
