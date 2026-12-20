import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, post, type Client, type Flag, type StudentDetail } from "../api";
import { Icon, Logo, greeting } from "../ui/kit";
import Analytics from "./Analytics";
import StudentView from "./StudentView";

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const short = (d: string) => new Date(d.length <= 10 ? d + "T00:00:00" : d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const when = (d?: string | null) => (d ? new Date(d.length <= 10 ? d + "T00:00:00" : d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(d.length > 10 ? { hour: "numeric", minute: "2-digit" } : {}) }) : "—");

function useData() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [clients, setClients] = useState<Client[] | null>(null);
  const [due, setDue] = useState(0);
  const load = useCallback(async () => {
    const [f, c] = await Promise.all([api<{ flags: Flag[] }>("/flags"), api<{ clients: Client[]; followups_due: number }>("/clients")]);
    setFlags(f.flags); setClients(c.clients); setDue(c.followups_due);
  }, []);
  useEffect(() => {
    load().catch(() => {});
    const t = setInterval(() => load().catch(() => {}), 15000);
    return () => clearInterval(t);
  }, [load]);
  return { flags, clients, due, load };
}

export default function CounsellorApp({ signOut }: { signOut: () => void }) {
  const data = useData();
  const clientIds = new Set(data.clients?.map((c) => c.student_id));
  const alerts = data.flags?.filter((f) => f.kind === "alert" && f.status === "open") ?? [];
  const referrals = data.flags?.filter((f) => f.kind !== "alert" && !clientIds.has(f.student_id)) ?? [];
  return (
    <div className="c-app">
      <aside className="s-side c-side">
        <Logo />
        <div className="c-role">Counselling team</div>
        <nav>
          <NavLink to="/overview"><Icon name="grid" /> Overview</NavLink>
          <NavLink to="/alerts"><Icon name="alert" /> Live alerts {alerts.length > 0 && <span className="count crit">{alerts.length}</span>}</NavLink>
          <NavLink to="/referrals"><Icon name="inbox" /> New referrals {referrals.length > 0 && <span className="count">{referrals.length}</span>}</NavLink>
          <NavLink to="/clients"><Icon name="users" /> My clients {data.due > 0 && <span className="count warn">{data.due}</span>}</NavLink>
          <NavLink to="/campus"><Icon name="chart" /> Campus insights</NavLink>
        </nav>
        <div className="s-side-foot"><button className="linkish" onClick={signOut}><Icon name="logout" /> Sign out</button></div>
      </aside>
      <div className="c-main">
        <Routes>
          <Route path="/overview" element={<Overview {...data} alerts={alerts} referrals={referrals} />} />
          <Route path="/alerts" element={<Alerts alerts={alerts} reload={data.load} />} />
          <Route path="/referrals" element={<Referrals referrals={referrals} reload={data.load} />} />
          <Route path="/referrals/:id" element={<Referrals referrals={referrals} reload={data.load} />} />
          <Route path="/clients" element={<Clients clients={data.clients} />} />
          <Route path="/clients/:id" element={<ClientView reload={data.load} />} />
          <Route path="/students/:id" element={<div className="page"><StudentView /></div>} />
          <Route path="/campus" element={<div className="page"><Analytics /></div>} />
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Routes>
      </div>
    </div>
  );
}

function AlertBox({ alerts, reload }: { alerts: Flag[]; reload: () => void }) {
  const ack = async (f: Flag) => { await post("/flags/ack", { flag_id: f.flag_id }); reload(); };
  if (alerts.length === 0) return <div className="alert-box calm"><Icon name="check" /> No live alerts right now.</div>;
  return (
    <div className="alert-box">
      <div className="alert-head"><Icon name="alert" /> {alerts.length} live alert{alerts.length > 1 ? "s" : ""}, respond now</div>
      {alerts.map((f) => (
        <div key={f.flag_id} className="alert-row">
          <span className={`tier ${f.tier}`}>{f.tier}</span>
          <div className="grow"><b>{f.student_name ?? "Student"}</b> <span className="muted small">· {f.origin} · {ago(f.created_at)}</span>
            <div className="small">{f.explanations.join(" · ")}</div></div>
          <Link className="button small" to={`/students/${f.student_id}`}>Open</Link>
          <button className="primary small" onClick={() => ack(f)}>Acknowledge</button>
        </div>
      ))}
    </div>
  );
}

function Overview({ alerts, referrals, clients, due, load }: ReturnType<typeof useData> & { alerts: Flag[]; referrals: Flag[] }) {
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const run = async () => {
    setRunning(true);
    try {
      const r = await post<{ evaluated: number; flagged: unknown[]; model?: { weights: string; labels: number } }>("/admin/run-insights", {});
      setNote(`Checked ${r.evaluated} students · ${r.flagged.length} need attention · weights ${r.model?.weights === "fitted" ? `refit from ${r.model.labels} outcomes` : "prior"}`);
      await load();
    } finally {
      setRunning(false);
    }
  };
  const today = clients?.filter((c) => (c.next_session ?? "").slice(0, 10) === new Date().toLocaleDateString("en-CA")) ?? [];
  return (
    <div className="page">
      <div className="c-head">
        <div><h1>{greeting()}</h1><p className="muted">Here's who may need you today.</p></div>
        <button className="primary" onClick={run} disabled={running}><Icon name="spark" size={16} /> {running ? "Checking…" : "Run insights now"}</button>
      </div>
      {note && <p className="notice">{note}</p>}
      <AlertBox alerts={alerts} reload={load} />
      <div className="stats">
        <div className="stat"><span>Live alerts</span><b className={alerts.length ? "crit" : ""}>{alerts.length}</b></div>
        <div className="stat"><span>New referrals</span><b>{referrals.length}</b></div>
        <div className="stat"><span>Active clients</span><b>{clients?.length ?? "–"}</b></div>
        <div className="stat"><span>Follow-ups due</span><b className={due ? "warn" : ""}>{due}</b></div>
      </div>
      <div className="two-col">
        <section className="card">
          <div className="sec-head"><h2>New referrals from Augur</h2><Link to="/referrals">Open inbox</Link></div>
          {referrals.slice(0, 5).map((f) => (
            <Link key={f.flag_id} to={`/referrals/${f.student_id}`} className="row-link">
              <span className={`tier ${f.tier}`}>{f.tier}</span>
              <b>{f.student_name}</b>
              {f.score && <span className="score-tag">{Math.round(f.score.score)}</span>}
              <span className="muted small grow">{f.kind === "request" ? "Asked for a session" : f.explanations[0]?.split(" (")[0]}</span>
            </Link>
          ))}
          {referrals.length === 0 && <p className="muted">No new referrals.</p>}
        </section>
        <section className="card">
          <div className="sec-head"><h2>My clients</h2><Link to="/clients">All clients</Link></div>
          {(clients ?? []).slice(0, 5).map((c) => (
            <Link key={c.student_id} to={`/clients/${c.student_id}`} className="row-link">
              <b>{c.name}</b>
              <Spark data={c.score_history} />
              <span className="muted small grow">{c.next_session ? `Next session ${when(c.next_session)}` : "No session booked"}</span>
            </Link>
          ))}
          {today.length > 0 && <p className="small"><Icon name="calendar" size={14} /> {today.length} session{today.length > 1 ? "s" : ""} today</p>}
        </section>
      </div>
    </div>
  );
}

function Alerts({ alerts, reload }: { alerts: Flag[]; reload: () => void }) {
  return <div className="page"><h1>Live alerts</h1><p className="muted">Crisis messages from chat, check-ins or journals. Unacknowledged alerts are re-paged every 15 minutes.</p><AlertBox alerts={alerts} reload={reload} /></div>;
}

function Referrals({ referrals, reload }: { referrals: Flag[]; reload: () => void }) {
  const { id } = useParams();
  const nav = useNavigate();
  const selected = id ?? referrals[0]?.student_id;
  return (
    <div className="split">
      <div className="split-list">
        <div className="split-head"><h1>New referrals</h1><p className="muted small">Students Augur flagged, or who asked for a session. Sorted by priority.</p></div>
        {referrals.map((f) => (
          <button key={f.flag_id} className={`inbox-item ${selected === f.student_id ? "sel" : ""}`} onClick={() => nav(`/referrals/${f.student_id}`)}>
            <div className="row"><span className={`tier ${f.tier}`}>{f.tier}</span><b>{f.student_name}</b>
              {f.score && <span className="score-tag">{Math.round(f.score.score)}<span className="muted small"> ({Math.round(f.score.interval_80[0])}–{Math.round(f.score.interval_80[1])})</span></span>}
              <span className="muted small push">{ago(f.created_at)}</span></div>
            <div className="muted small">{f.kind === "request" ? "Asked for a counsellor session" : f.explanations.slice(0, 2).map((e) => e.split(" (")[0]).join(" · ")}</div>
          </button>
        ))}
        {referrals.length === 0 && <p className="muted pad">Inbox clear.</p>}
      </div>
      <div className="split-detail">
        {selected ? <StudentView key={selected} id={selected} embedded onChanged={reload} /> : <div className="empty-state"><Icon name="inbox" size={40} /><p>Select a referral.</p></div>}
      </div>
    </div>
  );
}

function Spark({ data }: { data: { date: string; score: number }[] }) {
  if (!data?.length) return <span className="muted small">no history</span>;
  return (
    <div className="spark">
      <ResponsiveContainer width="100%" height={32}>
        <AreaChart data={data}><Area type="monotone" dataKey="score" stroke="var(--accent)" fill="var(--accent-tint)" strokeWidth={2} dot={false} isAnimationActive={false} /></AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function Clients({ clients }: { clients: Client[] | null }) {
  return (
    <div className="page">
      <h1>My clients</h1>
      <p className="muted">Students in your care. Progress is Augur's risk score over time: lower is better.</p>
      <div className="client-table">
        <div className="ct-row ct-head"><span>Student</span><span>Progress</span><span>Score</span><span>Sessions</span><span>Next session</span><span>Follow-up</span></div>
        {(clients ?? []).map((c) => {
          const delta = c.score_now != null && c.score_at_start != null ? Math.round(c.score_now - c.score_at_start) : null;
          const dueNow = (c.next_followup ?? "9999") <= new Date().toLocaleDateString("en-CA");
          return (
            <Link key={c.student_id} to={`/clients/${c.student_id}`} className="ct-row">
              <span><b>{c.name}</b><div className="muted small">since {c.since ? short(c.since) : "—"} · {c.reason}</div></span>
              <span><Spark data={c.score_history} /></span>
              <span>{c.score_now != null ? Math.round(c.score_now) : "—"}{delta != null && <span className={delta <= 0 ? "good small" : "bad small"}> {delta <= 0 ? "▼" : "▲"}{Math.abs(delta)}</span>}</span>
              <span>{c.sessions}</span>
              <span>{when(c.next_session)}</span>
              <span className={dueNow ? "warn" : ""}>{c.next_followup ? (dueNow ? "Due" : short(c.next_followup)) : "—"}</span>
            </Link>
          );
        })}
        {clients && clients.length === 0 && <p className="muted pad">No clients yet. Take on a referral to start.</p>}
      </div>
    </div>
  );
}

function ClientView({ reload }: { reload: () => void }) {
  const { id } = useParams();
  const [d, setD] = useState<StudentDetail | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"session" | "note">("session");
  const [next, setNext] = useState("");
  const [follow, setFollow] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<StudentDetail>(`/students/${id}`).then(setD), [id]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="page"><p className="muted">Loading…</p></div>;
  const care = d.care;
  const hist = d.score_history ?? [];
  const add = async () => {
    setBusy(true);
    try {
      await post("/clients/note", { student_id: id, text, kind, ...(next ? { next_session: next } : {}), ...(follow ? { next_followup: follow } : {}) });
      setText(""); setNext(""); setFollow("");
      await load(); reload();
    } finally {
      setBusy(false);
    }
  };
  const close = async () => { await post("/clients/status", { student_id: id, status: "closed" }); reload(); history.back(); };
  return (
    <div className="page">
      <Link to="/clients" className="link">← My clients</Link>
      <div className="c-head">
        <div><h1>{d.student.name}</h1><p className="muted">In care since {care?.since ? short(care.since) : "—"} · {care?.reason}</p></div>
        <div className="row"><Link className="button ghost" to={`/students/${id}`}>Full insights</Link><button className="ghost" onClick={close}>Close case</button></div>
      </div>
      <div className="stats">
        <div className="stat"><span>Score now</span><b>{hist.length ? Math.round(hist[hist.length - 1].score) : "—"}</b></div>
        <div className="stat"><span>Sessions</span><b>{care?.notes?.filter((n) => n.kind === "session").length ?? 0}</b></div>
        <div className="stat"><span>Next session</span><b className="sm">{when(care?.next_session)}</b></div>
        <div className="stat"><span>Follow-up</span><b className="sm">{care?.next_followup ? short(care.next_followup) : "—"}</b></div>
      </div>
      <div className="two-col">
        <section className="card">
          <h2>Progress</h2>
          <p className="muted small">Augur's nightly risk score (0–100). Lower is better.</p>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={hist} margin={{ left: -20, right: 10 }}>
              <XAxis dataKey="date" tickFormatter={short} tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip labelFormatter={(x) => short(String(x))} />
              <Area type="monotone" dataKey="score" stroke="var(--accent)" fill="var(--accent-tint)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </section>
        <section className="card">
          <h2>Add a note</h2>
          <div className="chips">{(["session", "note"] as const).map((k) => <button key={k} className={`chip ${kind === k ? "sel" : ""}`} onClick={() => setKind(k)}>{k === "session" ? "Session notes" : "Quick note"}</button>)}</div>
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="What came up, what you agreed, homework…" />
          <div className="row wrap">
            <label className="small">Next session <input type="datetime-local" value={next} onChange={(e) => setNext(e.target.value)} /></label>
            <label className="small">Follow-up by <input type="date" value={follow} onChange={(e) => setFollow(e.target.value)} /></label>
          </div>
          <button className="primary" disabled={busy || (!text.trim() && !next && !follow)} onClick={add}>{busy ? "Saving…" : "Save"}</button>
        </section>
      </div>
      <section className="card">
        <h2>Timeline</h2>
        <div className="tl">
          {[...(care?.notes ?? [])].reverse().map((n) => (
            <div key={n.ts} className={`tl-item ${n.kind}`}>
              <div className="tl-when">{short(n.ts.slice(0, 10))}</div>
              <div><span className="pill small">{n.kind === "session" ? "Session" : "Note"}</span> {n.text}</div>
            </div>
          ))}
          {!care?.notes?.length && <p className="muted">No notes yet.</p>}
        </div>
      </section>
    </div>
  );
}
