// Institution and planning pages. Augur does not yet collect hostel, branch, calendar or semester data,
// so these screens run on clearly labelled sample data, as in the team's design.
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, PieChart, Pie, Cell } from "recharts";
import { Icon } from "../ui/kit";
import { useWs } from "./Workspace";

const Sample = () => <span className="sample">Sample data</span>;

export function Schedule() {
  const { clients } = useWs();
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const hours = ["9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM"];
  const cell: Record<string, [string, string]> = { "Mon-10 AM": ["AUG-6032", "Follow-up"], "Mon-12 PM": ["AUG-5190", "First session"], "Tue-9 AM": ["Hostel C drop-in", "Group"], "Tue-11 AM": ["AUG-7104", "First session"],
    "Wed-10 AM": ["AUG-3918", "Follow-up"], "Wed-12 PM": ["Case review", "Admin"], "Thu-9 AM": ["AUG-4402", "Follow-up"], "Thu-11 AM": ["AUG-1203", "First session"], "Fri-10 AM": ["AUG-8032", "Follow-up"],
    "Tue-3 PM": ["Exam stress workshop", "Group"], "Wed-4 PM": ["AUG-0587", "First session"], "Mon-5 PM": ["AUG-2210", "Closing"], "Fri-3 PM": ["Notes and admin", "Admin"] };
  days.forEach((d) => { cell[`${d}-2 PM`] = ["Crisis buffer", "Buffer"]; });
  clients.forEach((c, i) => { if (c.next_session) cell[`${days[i % 5]}-3 PM`] = [c.name, "Follow-up"]; });
  const demand = [{ w: "This week", f: 13, n: 4 }, { w: "Next week", f: 14, n: 5 }, { w: "Endsems", f: 17, n: 8 }, { w: "After", f: 10, n: 3 }];
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">This week</div><h1>Schedule</h1></div><div className="row"><Sample /><button className="ghost small"><Icon name="settings" size={14} /> Set availability</button><button className="primary small">+ New session</button></div></div>
      <div className="sch-grid">
        <section className="cw-card"><div className="cal-w"><span />{days.map((d) => <b key={d} className="small">{d}</b>)}
          {hours.map((h) => <>{<span key={h} className="muted small">{h}</span>}{days.map((d) => { const c = cell[`${d}-${h}`]; return <div key={d + h} className={`slot2 ${c ? "k-" + c[1].split(" ")[0].toLowerCase() : ""}`}>{c && <><b className="small">{c[0]}</b><span className="small">{c[1]}</span></>}</div>; })}</>)}</div></section>
        <div>
          <section className="cw-card center"><h3>Time booked this week</h3><div className="big">78%</div><p className="small bad">Only 4 free slots left, all on Friday.</p></section>
          <section className="cw-card"><h3>Waitlist</h3>{["AUG-3307 · High · 19 h", "AUG-8840 · Elevated · 25 h", "AUG-2764 · Elevated · 2 d", "AUG-1196 · Watch · 4 d"].map((x) => <div key={x} className="small bs">{x}</div>)}</section>
          <section className="cw-card"><h3>Endsem week looks full</h3><p className="small muted">Hand Watch and Elevated first sessions to a verified network counsellor. They join by video and follow your campus protocol.</p><button className="teal small">Request network cover</button></section>
        </div>
      </div>
      <section className="cw-card"><h3>Demand and capacity, next 4 weeks</h3><ResponsiveContainer width="100%" height={200}><BarChart data={demand}><CartesianGrid vertical={false} stroke="#efe9dd" /><XAxis dataKey="w" /><YAxis /><Tooltip />
        <Bar dataKey="f" name="Follow-ups" stackId="a" fill="#4b55d1" isAnimationActive={false} /><Bar dataKey="n" name="First sessions" stackId="a" fill="#a9adf0" isAnimationActive={false} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
        <p className="small bad">Endsem week is 8 sessions over capacity. Network cover is suggested.</p></section>
    </div>
  );
}

export function CohortInsights() {
  const hostels = ["Hostel A", "Hostel B", "Hostel C", "Hostel D", "Women's hostel", "Married scholars"];
  const weeks = ["Oct 5", "Oct 12", "Oct 19", "Midsem", "Nov 2", "Fest", "Nov 16", "Nov 23", "Nov 30", "Endsem prep", "Dec 14"];
  const v = (h: number, w: number) => (h === 5 && w % 3 === 0) ? null : +(3.4 - (h === 2 && (w === 3 || w === 9 || w === 10) ? 0.7 : 0) - (w === 9 ? 0.3 : 0) + Math.sin(h * 3 + w) * 0.25).toFixed(1);
  const color = (x: number | null) => x == null ? "#f3efe6" : x >= 3.4 ? "#4b55d1" : x >= 3.1 ? "#7c83e8" : x >= 2.9 ? "#c9ccf5" : x >= 2.7 ? "#f2c9a1" : "#e6884f";
  const topics = [["Exams and grades", 36, 9], ["Sleep", 22, 6], ["Homesickness", 12, -2], ["Relationships", 9, 0], ["Placements and internships", 8, 2], ["Money", 5, -1]] as const;
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Group mood analytics · nobody in this view can be identified</div><h1>Cohort insights</h1></div><div className="row"><Sample /><button className="ghost small">Export for committee</button></div></div>
      <div className="row wrap filters">{["Group by: Hostel", "Degree: All", "Year: All years", "Branch: All", "Period: This semester"].map((x) => <span key={x} className="chip">{x}</span>)}</div>
      <p className="muted small"><Icon name="check" size={12} /> Groups with fewer than 10 students are hidden, and filters that would narrow a group below 10 are switched off.</p>
      <section className="cw-card"><h3>Average mood by hostel, week by week</h3><div className="callout warm">Hostel C drops below 2.9 in every exam week, more than any other hostel. <button className="ghost small">Plan for Hostel C</button></div>
        <div className="hm" style={{ gridTemplateColumns: `140px repeat(${weeks.length}, 1fr)` }}><span />{weeks.map((w) => <b key={w} className="small">{w}</b>)}
          {hostels.map((h, i) => <>{<span key={h} className="small"><b>{h}</b></span>}{weeks.map((w, j) => { const x = v(i, j); return <span key={h + w} className="hmc" style={{ background: color(x), color: x != null && x >= 3.1 ? "#fff" : "#1b1d3a" }}>{x ?? "<10"}</span>; })}</>)}</div></section>
      <div className="two">
        <section className="cw-card"><h3>What students are talking about</h3><div className="muted small">Share of Augur chats by topic, last 14 days</div>
          {topics.map(([t, p, d]) => <div key={t} className="fn"><span className="small">{t}</span><div className="fbar thin"><div style={{ width: `${p * 2.4}%` }} /></div><span className="small">{p}% <span className={d > 0 ? "bad" : "good"}>{d > 0 ? "+" : ""}{d}</span></span></div>)}</section>
        <section className="cw-card"><h3>Cohort alerts</h3><div className="muted small">Raised when a group of 10 or more shifts for a week or longer</div>
          <div className="calert"><b>Hostel C · B.Tech Year 1: down 19% in 10 days</b><div className="small">214 students. Biggest drivers: sleep and "exams" in chats.</div><div className="row"><button className="primary small">Plan intervention</button><button className="ghost small">Dismiss</button></div></div>
          <div className="calert"><b>CSE Year 4: placement stress rising</b><div className="small">Mentions of placements up 3x since 30 Nov. Mood still steady.</div><div className="row"><button className="primary small">Plan intervention</button><button className="ghost small">Dismiss</button></div></div></section>
      </div>
    </div>
  );
}

export function Interventions() {
  const [kind, setKind] = useState("Workshop");
  const [sent, setSent] = useState(false);
  const past = [["Sleep week · Hostel A", 3.1, 3.5], ["Placement anxiety circle · CSE Y4", 2.2, 3.4], ["Homesick check-ins · Year 1", 3.0, 3.0]] as const;
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Turn a cohort signal into action, then measure it</div><h1>Interventions</h1></div><Sample /></div>
      <div className="sch-grid">
        <section className="cw-card"><h3>Plan an intervention</h3><div className="muted small">For the winter break watch: students staying on campus · plus the Hostel C cohort alert</div>
          <div className="opts4">{["Workshop", "Nudge series", "Hostel drop-in", "Peer circle"].map((k) => <button key={k} className={`opt ${kind === k ? "sel" : ""}`} onClick={() => setKind(k)}><b>{k}</b></button>)}</div>
          <div className="row wrap"><label className="small grow">Title <input defaultValue="New Year's Eve bonfire for everyone staying back" /></label><label className="small">When <input defaultValue="Thu 31 Dec, 9:00 PM" /></label><label className="small">Where <input defaultValue="Hostel C lawn" /></label></div>
          <p className="small muted">How we will know it worked: Augur compares average mood and sleep for these students in the 14 days before and after, against Hostel A Year 1 as a comparison group.</p>
          <div className="row"><button className="primary small" onClick={() => setSent(true)} disabled={sent}>{sent ? "Invite sent in Augur" : "Send invite in Augur"}</button><button className="ghost small">Save draft</button></div></section>
        <div>
          <section className="cw-card center"><h3>Expected reach</h3><div className="big">28%</div><div className="muted small">About 60 of 214 expected to attend. Everyone gets the in-app tips either way.</div></section>
          <section className="sees"><div className="eyebrow light">What students see in Augur</div><b>New Year's Eve on campus</b><p className="small">Hot chai, music and a countdown with whoever's staying back. Come alone; you won't be. Thu, 9 PM.</p><span className="button white small">I'll be there</span></section>
        </div>
      </div>
      <section className="cw-card"><h3>Average mood before and after</h3><div className="muted small">Groups that got the intervention, 14 days on either side</div>
        {past.map(([t, a, b]) => <div key={t} className="fn"><span className="small">{t}</span><div className="ba"><i style={{ left: `${(a / 5) * 100}%` }} /><i className="after" style={{ left: `${(b / 5) * 100}%` }} /></div><span className="small">{a} → {b}</span></div>)}</section>
    </div>
  );
}

export function MyImpact() {
  const { rows, flags } = useWs();
  const inCare = rows.filter((r) => r.stage === "In care");
  const byTier = ["imminent", "high", "elevated", "watch", "improving"].map((t, i) => ({ t, n: rows.filter((r) => r.tier === t).length, c: ["#9a3412", "#e2552d", "#d69e2e", "#7c83e8", "#0f766e"][i] }));
  const acked = flags.filter((f) => f.acknowledged_at);
  const onTime = acked.filter((f) => (new Date(f.acknowledged_at!).getTime() - new Date(f.created_at).getTime()) / 6e4 <= (f.kind === "alert" ? 15 : 1440)).length;
  const daily = Array.from({ length: 14 }, (_, i) => ({ d: i + 7, a: 2 + (i % 4), s: 1 + (i % 2), p: i % 3 === 0 ? 1 : 0 }));
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Your work this semester, in numbers you can take to a review</div><h1>My impact</h1></div><div className="row"><Sample /><button className="ghost small" onClick={() => window.print()}>Download report</button></div></div>
      <section className="hero-c"><div><div className="eyebrow rust">This semester</div><h2 className="serif">You supported {rows.length} students. {inCare.filter((r) => (r.trend ?? 0) < 0).length} of those in your care are doing measurably better.</h2><div className="muted small">Counted from risk scores and daily moods. Nothing here names a student.</div></div>
        <div className="stats3"><div><b>{inCare.reduce((a, r) => a + r.sessions, 0)}</b><span className="small">sessions held</span></div><div><b>{acked.length ? Math.round((onTime / acked.length) * 100) : 100}%</b><span className="small">contacted on time</span></div><div><b>{flags.filter((f) => f.kind === "alert").length}</b><span className="small">crisis alerts handled</span></div></div></section>
      <div className="two">
        <section className="cw-card"><h3>Caseload by risk</h3><ResponsiveContainer width="100%" height={200}><PieChart><Pie data={byTier} dataKey="n" innerRadius={55} outerRadius={80} isAnimationActive={false}>{byTier.map((b) => <Cell key={b.t} fill={b.c} />)}</Pie></PieChart></ResponsiveContainer>
          {byTier.map((b) => <div key={b.t} className="lg-row small"><i className="sq" style={{ background: b.c }} /><span className="grow">{b.t}</span><b>{b.n}</b></div>)}</section>
        <section className="cw-card"><h3>New referrals per day</h3><div className="muted small">Last 14 days, by source (sample)</div><ResponsiveContainer width="100%" height={220}><BarChart data={daily}><XAxis dataKey="d" /><YAxis /><Tooltip />
          <Bar dataKey="a" name="Augur detection" stackId="x" fill="#4b55d1" isAnimationActive={false} /><Bar dataKey="s" name="Self-referral" stackId="x" fill="#0f766e" isAnimationActive={false} /><Bar dataKey="p" name="People" stackId="x" fill="#b4451a" isAnimationActive={false} /></BarChart></ResponsiveContainer></section>
      </div>
      <section className="cw-card"><h3>What students said</h3><div className="three">{["I didn't have to explain everything again. She already knew what my week looked like.", "The sleep thing actually worked. I'm not dreading nights anymore.", "Being able to stay anonymous until I was ready is the only reason I replied."].map((q) => <blockquote key={q} className="small">"{q}"</blockquote>)}</div><div className="muted small">Sample quotes for the demo.</div></section>
    </div>
  );
}

export function WellnessOverview() {
  const months = ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"].map((m, i) => ({ m, mood: [3.6, 3.4, 3.1, 3.5, 3.2, 3.6, 3.5, 3.2][i], active: [32, 41, 50, 56, 62, 64, 64, 66][i], poor: [11.6, 11.2, 10.8, 10.4, 10.1, 9.9, 9.8, 9.8][i] }));
  const dept = [["CSE", 3.6], ["EE", 3.5], ["ME", 3.4], ["Civil", 3.5], ["Chem", 3.0], ["Design", 3.7]] as const;
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Semester view for the Dean of Student Affairs · anonymous totals only</div><h1>Campus wellbeing</h1></div><div className="row"><Sample /><button className="ghost small" onClick={() => window.print()}>Download semester report</button></div></div>
      <section className="hero-c"><div><div className="eyebrow rust">This semester, in short</div><h2 className="serif">More students are checking in, fewer are struggling, and help is reaching them within a day.</h2><p className="muted small">The one thing to act on: counsellors are stretched during exams. Adding network cover for endsems would keep response times on target.</p></div></section>
      <div className="stats5">{[["Students using Augur weekly", "64%", "Target 60 to 70%"], ["Flagged students referred", "12%", "Target at least 10%"], ["Median time to first contact", "9 h", "Target under 24 h"], ["Students with poor wellbeing", "9.8%", "Baseline 11.6% (Aug)"], ["Improved after care", "68%", "Target 70%"]].map(([l, v, t]) => <div key={l} className="cw-card st"><span>{l}</span><b>{v}</b><em>{t}</em></div>)}</div>
      <div className="two">
        <section className="cw-card"><h3>Campus mood across the year</h3><div className="callout">Mood dips at every exam and recovers within 2 weeks. Plan extra cover before each one.</div>
          <ResponsiveContainer width="100%" height={200}><LineChart data={months}><XAxis dataKey="m" /><YAxis domain={[2.8, 3.8]} /><Tooltip /><Line dataKey="mood" stroke="#4b55d1" strokeWidth={2.5} isAnimationActive={false} /></LineChart></ResponsiveContainer></section>
        <section className="cw-card"><h3>Weekly active students</h3><ResponsiveContainer width="100%" height={230}><LineChart data={months}><XAxis dataKey="m" /><YAxis domain={[20, 80]} /><Tooltip /><Line dataKey="active" stroke="#0f766e" strokeWidth={2.5} isAnimationActive={false} /></LineChart></ResponsiveContainer></section>
      </div>
      <section className="cw-card"><h3>Average mood by department</h3><div className="callout warm">Chemical is lowest at 3.0, 0.4 below the campus average.</div>
        <ResponsiveContainer width="100%" height={200}><BarChart data={dept.map(([d, v]) => ({ d, v }))}><XAxis dataKey="d" /><YAxis domain={[0, 4]} /><Bar dataKey="v" isAnimationActive={false} radius={[6, 6, 0, 0]}>{dept.map(([d]) => <Cell key={d} fill={d === "Chem" ? "#b4451a" : "#4b55d1"} />)}</Bar></BarChart></ResponsiveContainer></section>
      <p className="muted small"><Icon name="check" size={12} /> This view never shows individual students. Groups under 10 are hidden.</p>
    </div>
  );
}
