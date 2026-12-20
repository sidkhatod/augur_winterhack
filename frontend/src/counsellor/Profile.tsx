import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bar, ComposedChart, Line, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, PieChart, Pie, Cell } from "recharts";
import { api, post, type StudentDetail } from "../api";
import { Icon } from "../ui/kit";
import { Consent, Spark, Tier, ago, useWs } from "./Workspace";

const short = (d: string) => new Date(d.length <= 10 ? d + "T00:00:00" : d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const avg = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
const EMO_COLORS = ["#4b55d1", "#b4451a", "#d69e2e", "#7c83e8", "#0f766e", "#c4c8d0"];

export const MODULES = [
  { id: "slow-breathing", title: "Slow breathing", target: 7 },
  { id: "sleep-wind-down", title: "Sleep wind-down", target: 7 },
  { id: "thought-record", title: "Thought record", target: 3 },
  { id: "behavioural-activation", title: "Behavioural activation", target: 3 },
  { id: "grounding-54321", title: "5-4-3-2-1 grounding", target: 3 },
  { id: "worry-time", title: "Worry time", target: 5 },
  { id: "behavioural-experiment", title: "Behavioural experiment", target: 2 },
];

function useDetail(id?: string) {
  const [d, setD] = useState<StudentDetail | null>(null);
  const load = useCallback(() => api<StudentDetail>(`/students/${id}`).then(setD).catch(() => {}), [id]);
  useEffect(() => { load(); }, [load]);
  return { d, load };
}

export default function Profile() {
  const { id, tab = "overview" } = useParams();
  const { rows, reload } = useWs();
  const { d, load } = useDetail(id);
  const nav = useNavigate();
  const row = rows.find((r) => r.student_id === id);
  if (!d) return <div className="cw-page"><p className="muted">Loading…</p></div>;
  const aug = d.aug_id ?? row?.aug_id ?? "Student";
  const level = d.consent_level ?? row?.consent ?? "L1";
  const named = level === "L3" || level === "Emergency";
  const trendFlag = d.flags.find((f) => f.kind === "trend" && (f.status === "open" || f.status === "acknowledged"));
  const invite = async () => {
    const dd = new Date(); const slots: string[] = [];
    while (slots.length < 3) { dd.setDate(dd.getDate() + 1); if (dd.getDay() !== 0) slots.push(`${dd.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" })} ${["11:00 AM", "4:00 PM", "2:00 PM"][slots.length]}`); }
    await post("/invite", { student_id: id, slots }); await load(); await reload();
  };
  const notConcern = async () => { if (trendFlag) { await post("/flags/outcome", { flag_id: trendFlag.flag_id, outcome: "not_a_concern" }); await load(); await reload(); } };
  const takeOn = async () => { if (trendFlag) { await post("/flags/outcome", { flag_id: trendFlag.flag_id, outcome: "confirmed" }); } else { await post("/clients/status", { student_id: id, status: "active" }); } await load(); await reload(); };

  return (
    <div className="cw-page">
      <div className="crumb"><Link to="/today">Today</Link> › <Link to="/caseload">Caseload</Link> › {aug}{tab === "journey" ? " › Journey" : ""}</div>
      <div className="pf-head">
        <span className={`ava big a-${row?.tier ?? "watch"}`}><Icon name="user" /></span>
        <div className="grow"><h1>{aug}{tab === "journey" ? " · Journey" : ""}{named && <span className="muted"> · {d.student.name}</span>}</h1>
          <div className="row wrap">{row && <Tier t={row.tier} />}{d.care?.status === "active" && <span className="cb cb-L3"><Icon name="heart" size={12} /> In care · {d.care.notes?.filter((n) => n.kind === "session").length ?? 0} sessions</span>}<Consent c={level} />
            <span className="muted small">{row?.source}{row?.created_at ? ` · ${ago(row.created_at)} ago` : ""}</span></div></div>
        <div className="row">
          {!d.care?.status || d.care.status !== "active" ? <>
            <button className="ghost small" onClick={invite} disabled={d.invite?.status === "sent"}><Icon name="chat" size={14} /> {d.invite?.status === "sent" ? "Invite sent" : d.invite?.status === "not_now" ? "Invite again" : "Send invite"}</button>
            <button className="primary small" onClick={takeOn}><Icon name="users" size={14} /> Take on as client</button></> :
            <button className="primary small" onClick={() => nav(`/session/${id}`)}><Icon name="note" size={14} /> Open session</button>}
        </div>
      </div>
      <div className="tabs2">{[["overview", "Overview"], ["journey", "Journey"]].map(([k, l]) => <Link key={k} to={`/students/${id}${k === "overview" ? "" : "/" + k}`} className={tab === k ? "on" : ""}>{l}</Link>)}</div>
      {tab === "journey" ? <Journey d={d} aug={aug} /> : <Overview d={d} level={level} onNotConcern={notConcern} hasFlag={!!trendFlag} />}
    </div>
  );
}

function Overview({ d, level, onNotConcern, hasFlag }: { d: StudentDetail; level: string; onNotConcern: () => void; hasFlag: boolean }) {
  const s = d.series;
  const first = s.slice(0, 7), last = s.slice(-7);
  const dims = [["Mood", "mood", 10], ["Sleep", "sleep_hours", 9], ["Social", "social_contact", 3], ["Energy", "energy", 10], ["Motivation", "motivation", 10], ["Calm", "stress", 10]] as const;
  const radar = dims.map(([label, k, max]) => {
    const f = (rows: typeof s) => { const v = avg(rows.map((r) => (r as unknown as Record<string, number | undefined>)[k])); return k === "stress" ? 5 * (1 - (v - 1) / 9) : (5 * v) / max; };
    return { dim: label, then: +f(first).toFixed(2) || 0, now: +f(last).toFixed(2) || 0 };
  });
  const emo: Record<string, number> = {};
  s.forEach((r) => (r.emotions ?? []).forEach((e) => { emo[e] = (emo[e] ?? 0) + 1; }));
  const emoList = Object.entries(emo).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const total = emoList.reduce((a, [, n]) => a + n, 0);
  const byDate = new Map(s.map((r) => [r.date, r]));
  const days = Array.from({ length: 28 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - 27 + i); return x.toLocaleDateString("en-CA"); });
  const can = level === "L0" ? 0 : level === "L1" ? 1 : level === "L2" ? 2 : 3;
  const sees = [["Mood, sleep and activity trends", can >= 1], ["Which rules fired, and the risk score", can >= 1], ["Summary report (SOAP)", can >= 2], ["Themes from Augur chats", can >= 2], ["Care plan progress", can >= 2], ["Name and contact", can >= 3], ["Chat messages and journal notes", false]] as const;

  return (
    <div className="pf-grid">
      <div className="pf-main">
        {d.shared?.summary?.shared && <section className="words"><div className="eyebrow rust">In their own words</div><p className="serif-note">"{d.shared.summary.shared}"</p><div className="muted small">Shared by the student with their summary. Shown only with their permission.</div></section>}
        <div className="three">
          <section className="cw-card"><h3>Wellbeing profile</h3><div className="muted small">This week against the first week shown (0 to 5)</div>
            <ResponsiveContainer width="100%" height={210}><RadarChart data={radar} outerRadius={70}><PolarGrid /><PolarAngleAxis dataKey="dim" tick={{ fontSize: 11 }} />
              <Radar dataKey="then" stroke="#b4451a" fill="#b4451a" fillOpacity={0.1} isAnimationActive={false} /><Radar dataKey="now" stroke="#4b55d1" fill="#4b55d1" fillOpacity={0.25} isAnimationActive={false} /></RadarChart></ResponsiveContainer>
            <div className="legend small"><span><i className="sq" style={{ background: "#b4451a" }} /> Earlier</span><span><i className="sq" style={{ background: "#4b55d1" }} /> This week</span></div></section>
          <section className="cw-card"><h3>Emotions detected</h3><div className="muted small">Last 3 weeks, from check-ins and chats</div>
            {total ? <><ResponsiveContainer width="100%" height={150}><PieChart><Pie data={emoList.map(([k, v]) => ({ k, v }))} dataKey="v" innerRadius={42} outerRadius={64} isAnimationActive={false}>
              {emoList.map((_, i) => <Cell key={i} fill={EMO_COLORS[i]} />)}</Pie></PieChart></ResponsiveContainer>
              {emoList.map(([k, v], i) => <div key={k} className="lg-row small"><i className="sq" style={{ background: EMO_COLORS[i] }} /> <span className="grow">{k}</span><b>{v}</b></div>)}</> : <p className="muted small">No emotions logged yet.</p>}</section>
          <section className="cw-card"><h3>Daily check-ins</h3><div className="muted small">Last 4 weeks · darker is better, orange is low</div>
            <div className="heat">{days.map((k) => { const r = byDate.get(k); const m = r?.mood; return <span key={k} title={k} className="hc" style={{ background: m == null ? "#efe9dd" : m <= 4 ? "#e6884f" : `rgba(75,85,209,${0.25 + (m / 10) * 0.75})` }} />; })}</div>
            <p className="small">Logged {s.length} of the last 21 days.</p></section>
        </div>

        <section className="cw-card"><div className="sec-head"><h3>Mood and sleep</h3><span className="muted small">Mood 1-10 over hours of sleep</span></div>
          <ResponsiveContainer width="100%" height={220}><ComposedChart data={s} margin={{ left: -20, right: 8 }}><XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11 }} /><YAxis domain={[0, 10]} tick={{ fontSize: 11 }} /><Tooltip labelFormatter={(x) => short(String(x))} />
            <Bar dataKey="sleep_hours" name="Sleep (h)" fill="#dcdcf6" radius={[4, 4, 0, 0]} isAnimationActive={false} /><Line dataKey="mood" name="Mood" stroke="#4b55d1" strokeWidth={2.5} dot={false} isAnimationActive={false} /></ComposedChart></ResponsiveContainer></section>

        <section className="cw-card"><div className="sec-head"><h3>Why Augur thinks they might be struggling</h3>{hasFlag && <button className="ghost small" onClick={onNotConcern}>Mark as not a concern</button>}</div>
          <div className="muted small">Plain reasons with numbers. Marking "not a concern" teaches Augur's weights for this campus.</div>
          {d.score && <div className="score-mini"><b>{Math.round(d.score.score)}</b><span className="muted small"> / 100 · 80% range {Math.round(d.score.interval_80[0])}–{Math.round(d.score.interval_80[1])} · {d.score.confidence} confidence</span></div>}
          <div className="why2">{(d.score?.drivers ?? []).map((t) => <div key={t} className="why-card"><Icon name="alert" size={16} /><div className="small">{t}</div></div>)}
            {d.rules.map((r) => <div key={r.id} className="why-card"><Icon name="alert" size={16} /><div className="small"><b>{r.explain}</b><div className="mono">{r.id}</div></div></div>)}
            {!d.score && d.rules.length === 0 && <p className="muted small">No rules fired.</p>}</div></section>

        {can < 2 && <section className="cw-card locked"><h3>Summary report</h3><p className="muted small"><Icon name="check" size={12} /> Unlocks when the student reviews and shares a summary (L2). Send an invite to ask.</p></section>}
        {can >= 2 && (d.soap || d.shared?.summary) && <section className="cw-card"><h3>Summary report</h3>
          <div className="muted small">{d.shared?.summary ? "Prepared on the student's side and shared by them" : "Drafted by Augur from the evidence. For you to edit."}</div>
          {(["subjective", "objective", "assessment", "plan"] as const).map((k, i) => {
            const shared = d.shared?.summary as Record<string, string> | undefined;
            const text = shared ? [shared.shared, shared.measured, shared.pattern, shared.next_step][i] : d.soap?.[k];
            return text ? <div key={k} className="soap-row"><span className="sl">{k[0].toUpperCase()}</span><div><b className="small up">{k}</b><div className="small">{text}</div></div></div> : null;
          })}</section>}
      </div>
      <div className="pf-side">
        <section className="cw-card"><h3>What you can see</h3><Consent c={level} />
          <ul className="see">{sees.map(([t, ok]) => <li key={t} className={ok ? "ok" : "no"}><Icon name={ok ? "check" : "close"} size={14} /> {t}</li>)}</ul>
          <p className="muted small">The student can withdraw sharing at any time, and you will be told.</p></section>
        <section className="cw-card"><div className="sec-head"><h3>Care plan</h3><Link to={`/session/${d.student.student_id}`} className="small">+ Assign module</Link></div>
          {(d.plan ?? []).map((m) => <div key={m.id} className="pl"><div className="row"><b className="small grow">{m.title}</b><span className="small">{m.done ?? 0} of {m.target} this week</span></div><div className="due"><div style={{ width: `${((m.done ?? 0) / m.target) * 100}%`, background: "#0f766e" }} /></div></div>)}
          {!d.plan?.length && <p className="muted small">No modules assigned yet.</p>}</section>
        {(d.score_history?.length ?? 0) > 1 && <section className="cw-card"><h3>Risk score over time</h3><Spark data={d.score_history!.map((h) => h.score)} w={240} /><div className="muted small">Lower is better</div></section>}
      </div>
    </div>
  );
}

function Journey({ d, aug }: { d: StudentDetail; aug: string }) {
  type Ev = { t: string; icon: string; title: string; text: string; badge?: string };
  const ev: Ev[] = [];
  [...d.flags].reverse().forEach((f) => {
    ev.push({ t: f.created_at, icon: f.kind === "alert" ? "alert" : "spark", title: f.kind === "alert" ? "Crisis signal" : f.kind === "request" ? "Student asked for a counsellor" : "Augur noticed a pattern", text: f.explanations[0]?.split(" (")[0] ?? "", badge: f.kind === "trend" ? "L1 · Anonymous signal" : undefined });
    if (f.acknowledged_at) ev.push({ t: f.acknowledged_at, icon: "user", title: "You picked it up", text: `Response time ${ago(f.created_at)} from the signal` });
  });
  if (d.invite) { ev.push({ t: d.invite.ts, icon: "chat", title: "You sent an anonymous invite", text: `A warm message with ${d.invite.slots.length} open slots. Student still anonymous.` });
    if (d.invite.replied_at) ev.push({ t: d.invite.replied_at, icon: "chat", title: "Student replied", text: d.invite.status === "not_now" ? "\"Not now\". No pressure; Augur keeps offering self-help." : "Accepted the invite." }); }
  if (d.shared) ev.push({ t: d.flags.find((f) => f.kind === "request")?.created_at ?? "", icon: "check", title: "Student shared a summary", text: `Moved to ${d.shared.consent_level}: you can now see trends, themes and the SOAP summary.`, badge: "L2 · Summary shared" });
  (d.care?.notes ?? []).forEach((n) => ev.push({ t: n.ts, icon: n.kind === "session" ? "heart" : "note", title: n.kind === "session" ? "Session" : "Note", text: n.text }));
  ev.sort((a, b) => a.t.localeCompare(b.t));
  const stage = d.care?.status === "active" ? 3 : d.shared ? 2 : d.invite ? 1 : 0;
  const s = d.series;
  return (
    <div className="pf-grid">
      <div className="pf-main">
        <section className="cw-card"><div className="stepper">{["Signal", "Invited", "Connected", "In care", "Closing"].map((l, i) => <div key={l} className={`stp ${i < stage ? "done" : i === stage ? "cur" : ""}`}><span>{i < stage ? <Icon name="check" size={12} /> : ""}</span><b className="small">{l}</b></div>)}</div></section>
        <div className="stats4">
          <div className="cw-card st"><span>Days since signal</span><b>{d.flags.length ? Math.round((Date.now() - new Date(d.flags[d.flags.length - 1].created_at).getTime()) / 864e5) : "–"}</b></div>
          <div className="cw-card st"><span>Mood (last 7 days)</span><b>{avg(s.slice(-7).map((r) => r.mood)).toFixed(1)}</b><em>{(avg(s.slice(-7).map((r) => r.mood)) - avg(s.slice(0, 7).map((r) => r.mood))).toFixed(1)} vs first week</em></div>
          <div className="cw-card st"><span>Sleep</span><b>{avg(s.slice(-7).map((r) => r.sleep_hours)).toFixed(1)} h</b><em>{(avg(s.slice(-7).map((r) => r.sleep_hours)) - avg(s.slice(0, 7).map((r) => r.sleep_hours))).toFixed(1)} h vs first week</em></div>
          <div className="cw-card st"><span>Risk score</span><b>{d.score_history?.length ? Math.round(d.score_history[d.score_history.length - 1].score) : d.score ? Math.round(d.score.score) : "–"}</b><em>lower is better</em></div>
        </div>
        <section className="cw-card"><h3>What happened, step by step</h3><div className="muted small">Everything Augur and you did, and every consent change</div>
          <div className="tline">{ev.map((e, i) => <div key={i} className="te"><span className="ti"><Icon name={e.icon} size={14} /></span><div><div className="muted small">{e.t ? new Date(e.t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}</div><b>{e.title}</b> {e.badge && <span className="cb cb-L1 small">{e.badge}</span>}<div className="small">{e.text}</div></div></div>)}</div></section>
      </div>
      <div className="pf-side">
        <section className="cw-card"><h3>What the student saw</h3><div className="muted small">Your invite, as it looked on their phone</div>
          <div className="phone-prev"><div className="row"><Icon name="heart" size={16} /><b className="small">Campus counsellor</b></div><div className="muted small">via Augur · you are anonymous</div>
            <p className="small">{d.invite ? "Hi, I'm one of the counsellors on campus. Augur mentioned the last few weeks have been rough. No pressure at all. If you'd like to talk, here are some times. You can stay anonymous." : "No invite sent yet."}</p>
            {d.invite && <div className="row wrap">{d.invite.slots.map((x) => <span key={x} className="chip mini">{x}</span>)}</div>}
            {d.invite && <div className="row"><span className="button primary small">Share a summary</span><span className="button ghost small">Not now</span></div>}</div></section>
        <section className="cw-card"><h3>Consent so far</h3><div className="muted small">Each step was the student's choice</div>
          {["L1", "L2", "L3"].map((l, i) => <div key={l} className={`cl ${i < (d.consent_level === "L3" ? 3 : d.consent_level === "L2" ? 2 : 1) ? "on" : ""}`}>{l} · {["Anonymous signal", "Summary shared", "Identified"][i]}</div>)}</section>
        <p className="muted small">Student {aug}</p>
      </div>
    </div>
  );
}

// ---------------- Session workspace ----------------
export function SessionWorkspace() {
  const { id } = useParams();
  const { d, load } = useDetail(id);
  const { reload } = useWs();
  const nav = useNavigate();
  const [soap, setSoap] = useState({ s: "", o: "", a: "", p: "" });
  const [selfHarm, setSelfHarm] = useState("None");
  const [level, setLevel] = useState("Elevated");
  const [mods, setMods] = useState<string[]>([]);
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!d) return;
    const s = d.series, last = s.slice(-7), prev = s.slice(0, 7);
    const shared = d.shared?.summary;
    setSoap((x) => x.s || x.o ? x : {
      s: shared?.shared ?? d.soap?.subjective ?? "",
      o: `Mood ${avg(prev.map((r) => r.mood)).toFixed(1)} → ${avg(last.map((r) => r.mood)).toFixed(1)}; sleep ${avg(prev.map((r) => r.sleep_hours)).toFixed(1)} → ${avg(last.map((r) => r.sleep_hours)).toFixed(1)} h; ${last.length} check-ins in the last week.`,
      a: "", p: "",
    });
    setMods((m) => (m.length ? m : (d.plan ?? []).map((p) => p.id)));
  }, [d]);
  if (!d) return <div className="cw-page"><p className="muted">Loading…</p></div>;
  const s = d.series;
  const save = async () => {
    setBusy(true);
    try {
      await post("/clients/note", { student_id: id, kind: "session", text: [soap.s && `S: ${soap.s}`, soap.o && `O: ${soap.o}`, soap.a && `A: ${soap.a}`, soap.p && `P: ${soap.p}`].filter(Boolean).join("\n"),
        soap, risk: { self_harm: selfHarm, level }, ...(next ? { next_session: next } : {}) });
      await post("/clients/plan", { student_id: id, modules: MODULES.filter((m) => mods.includes(m.id)) });
      await load(); await reload(); nav(`/students/${id}`);
    } finally { setBusy(false); }
  };
  const planned = MODULES.filter((m) => mods.includes(m.id));
  return (
    <div className="cw-page">
      <div className="crumb"><Link to="/today">Today</Link> › <Link to={`/students/${id}`}>{d.aug_id}</Link> › Session</div>
      <div className="cw-top"><div><div className="muted small">{new Date().toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</div><h1>Session with {d.aug_id}</h1></div>
        <button className="primary" onClick={save} disabled={busy}><Icon name="check" size={14} /> {busy ? "Saving…" : "Save and end session"}</button></div>
      <div className="sw-grid">
        <div>
          <section className="cw-card"><h3>At a glance</h3>
            <div className="glance"><span className="muted small">Mood</span><b>{avg(s.slice(-7).map((r) => r.mood)).toFixed(1)}</b><Spark data={s.map((r) => (r.mood ?? 0) * 10)} w={140} /></div>
            <div className="glance"><span className="muted small">Sleep</span><b>{avg(s.slice(-7).map((r) => r.sleep_hours)).toFixed(1)} h</b><Spark data={s.map((r) => (r.sleep_hours ?? 0) * 10)} w={140} color="#0f766e" /></div></section>
          <section className="cw-card"><h3>Since the last session</h3><div className="muted small">Prepared by Augur</div>
            <div className="kv"><span>Check-ins</span><b>{s.slice(-7).length} of 7 days</b>{(d.plan ?? []).map((p) => <><span key={p.id + "l"}>{p.title}</span><b key={p.id}>{p.done ?? 0} of {p.target}</b></>)}<span>Safety checks</span><b>{d.flags.some((f) => f.kind === "alert" && f.status !== "closed") ? "Open alert" : "No risk signals"}</b></div></section>
        </div>
        <section className="cw-card"><h3>Session notes</h3><div className="muted small">SOAP format. Augur drafted S and O from shared data, so check and edit them.</div>
          {(["s", "o", "a", "p"] as const).map((k) => <div key={k} className="sn"><b className="small">{{ s: "Subjective", o: "Objective", a: "Assessment", p: "Plan" }[k]} {(k === "s" || k === "o") && <span className="pill">Draft from Augur</span>}</b>
            <textarea rows={3} value={soap[k]} onChange={(e) => setSoap({ ...soap, [k]: e.target.value })} /></div>)}
          <h3>Risk check</h3><div className="small">Thoughts of self-harm</div>
          <div className="seg">{["None", "Passive", "Active"].map((x) => <button key={x} className={selfHarm === x ? "on" : ""} onClick={() => setSelfHarm(x)}>{x}</button>)}</div>
          <div className="small">Risk level after session</div>
          <div className="seg">{["Watch", "Elevated", "High"].map((x) => <button key={x} className={level === x ? "on" : ""} onClick={() => setLevel(x)}>{x}</button>)}</div>
          {selfHarm === "Active" && <p className="bad small">Follow your campus crisis protocol before ending the session.</p>}</section>
        <div>
          <section className="cw-card"><h3>Care plan and homework</h3><div className="muted small">Shows up in the student's app tonight</div>
            {MODULES.map((m) => <label key={m.id} className={`mod ${mods.includes(m.id) ? "on" : ""}`}><input type="checkbox" checked={mods.includes(m.id)} onChange={() => setMods((x) => x.includes(m.id) ? x.filter((y) => y !== m.id) : [...x, m.id])} /><span><b className="small">{m.title}</b><br /><span className="muted small">{m.target} times a week</span></span></label>)}
            <label className="small">Next session <input type="datetime-local" value={next} onChange={(e) => setNext(e.target.value)} /></label></section>
          <section className="sees"><div className="eyebrow light">What the student will see</div><b>Your plan from your counsellor</b>
            <p className="small">{planned.length ? `This week: ${planned.map((m) => `${m.title.toLowerCase()} (${m.target}x)`).join(", ")}.` : "No homework this week."}{next ? ` See you ${new Date(next).toLocaleString("en-IN", { weekday: "long", hour: "numeric", minute: "2-digit" })}.` : ""}</p></section>
        </div>
      </div>
    </div>
  );
}
