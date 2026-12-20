import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { api, post, type Client, type Flag, type PipelineRow, type StudentDetail } from "../api";
import { Icon, Sprout } from "../ui/kit";
import Profile, { SessionWorkspace } from "./Profile";
import { CohortInsights, Interventions, MyImpact, Schedule, WellnessOverview } from "./Institution";

// ---------------- shared data ----------------
type Data = { flags: Flag[]; rows: PipelineRow[]; clients: Client[]; due: number; reload: () => Promise<void> };
const DataCtx = createContext<Data | null>(null);
export const useWs = () => useContext(DataCtx)!;

export const TIER_LABEL: Record<string, string> = { imminent: "Crisis", high: "High", elevated: "Elevated", watch: "Watch", improving: "Improving" };
export const Tier = ({ t }: { t: string }) => <span className={`rb rb-${t}`}>{TIER_LABEL[t] ?? t}</span>;
const CONSENT_LABEL: Record<string, string> = { L0: "L0 · Counted", L1: "L1 · Anonymous signal", L2: "L2 · Summary shared", L3: "L3 · Identified", Emergency: "Emergency consent" };
export const Consent = ({ c }: { c: string }) => <span className={`cb cb-${c}`}><Icon name={c === "L1" ? "spark" : c === "Emergency" ? "alert" : "check"} size={12} /> {CONSENT_LABEL[c] ?? c}</span>;
export const who = (r: { aug_id: string; name?: string | null }) => r.name ? `${r.aug_id} · ${r.name}` : r.aug_id;

export function ago(iso?: string) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} d`;
}
function dueText(iso?: string | null) {
  if (!iso) return { text: "Weekly review", pct: 10, over: false };
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  const over = mins < 0;
  const a = Math.abs(mins);
  const t = a < 60 ? `${a} min` : a < 1440 ? `${Math.round(a / 60)} h` : `${Math.round(a / 1440)} days`;
  return { text: over ? `Overdue by ${t}` : `Due in ${t}`, pct: over ? 100 : Math.max(8, 100 - Math.min(100, a / 30)), over };
}
export function Spark({ data, color = "#4b55d1", w = 90 }: { data: number[]; color?: string; w?: number }) {
  if (!data || data.length < 2) return <span className="muted small">—</span>;
  const max = 100, min = 0;
  const d = data.map((v, i) => `${i ? "L" : "M"} ${(i / (data.length - 1)) * w} ${28 - ((v - min) / (max - min)) * 26}`).join(" ");
  return <svg width={w} height="30" viewBox={`0 0 ${w} 30`}><path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" /></svg>;
}

function useData(): Data {
  const [flags, setFlags] = useState<Flag[]>([]);
  const [rows, setRows] = useState<PipelineRow[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [due, setDue] = useState(0);
  const reload = useCallback(async () => {
    const [f, p, c] = await Promise.all([api<{ flags: Flag[] }>("/flags"), api<{ students: PipelineRow[] }>("/pipeline"),
      api<{ clients: Client[]; followups_due: number }>("/clients")]);
    setFlags(f.flags); setRows(p.students); setClients(c.clients); setDue(c.followups_due);
  }, []);
  useEffect(() => {
    reload().catch(() => {});
    const t = setInterval(() => reload().catch(() => {}), 15000);
    return () => clearInterval(t);
  }, [reload]);
  return { flags, rows, clients, due, reload };
}

// ---------------- shell ----------------
export default function Workspace({ signOut }: { signOut: () => void }) {
  const data = useData();
  const alerts = data.flags.filter((f) => f.kind === "alert" && f.status === "open");
  const waiting = data.rows.filter((r) => r.stage === "New" || r.stage === "Contacted");
  const caseload = data.rows.filter((r) => r.stage === "In care").length;
  return (
    <DataCtx.Provider value={data}>
      <div className="cw">
        <aside className="cw-side">
          <div className="cw-brand"><Sprout size={36} /><div><b className="serif">Augur</b><div className="muted small">Counsellor workspace</div></div></div>
          <div className="oncall"><span className="dot" /> <b>On call</b><div className="small">Until 6:00 PM · backup: Campus Wellness Centre</div></div>
          <nav>
            <NavLink to="/today"><Icon name="grid" /> Today</NavLink>
            <NavLink to="/alerts"><Icon name="alert" /> Live alerts {alerts.length > 0 && <span className="n crit">{alerts.length}</span>}</NavLink>
            <NavLink to="/referrals"><Icon name="inbox" /> Referrals {waiting.length > 0 && <span className="n warm">{waiting.length}</span>}</NavLink>
            <NavLink to="/caseload"><Icon name="users" /> Caseload {caseload > 0 && <span className="n soft">{caseload}</span>}</NavLink>
            <NavLink to="/schedule"><Icon name="calendar" /> Schedule</NavLink>
            <NavLink to="/cohort"><Icon name="chart" /> Cohort insights</NavLink>
            <NavLink to="/interventions"><Icon name="leaf" /> Interventions</NavLink>
            <NavLink to="/impact"><Icon name="spark" /> My impact</NavLink>
          </nav>
          <div className="cw-sec">Institution</div>
          <nav><NavLink to="/wellness"><Icon name="chart" /> Wellness overview</NavLink></nav>
          <div className="cw-user"><div className="av"><Icon name="user" size={16} /></div><div className="grow"><b className="small">Counsellor</b><div className="muted small">Campus Wellness Centre</div></div>
            <button className="linkish small" onClick={signOut} aria-label="Sign out"><Icon name="logout" size={16} /></button></div>
        </aside>
        <main className="cw-main">
          <Routes>
            <Route path="/today" element={<Today />} />
            <Route path="/alerts" element={<AlertList />} />
            <Route path="/alerts/:flagId" element={<LiveAlert />} />
            <Route path="/referrals" element={<Referrals />} />
            <Route path="/caseload" element={<Caseload />} />
            <Route path="/students/:id" element={<Profile />} />
            <Route path="/students/:id/:tab" element={<Profile />} />
            <Route path="/session/:id" element={<SessionWorkspace />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/cohort" element={<CohortInsights />} />
            <Route path="/interventions" element={<Interventions />} />
            <Route path="/impact" element={<MyImpact />} />
            <Route path="/wellness" element={<WellnessOverview />} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </main>
      </div>
    </DataCtx.Provider>
  );
}

function Sun() {
  return (
    <svg width="150" viewBox="0 0 160 90" aria-hidden>
      <path d="M0 80c30-20 60-22 80-10s50 14 80-6v26H0z" fill="#c9e3c2" />
      <circle cx="80" cy="56" r="26" fill="#ffd27f" stroke="#1b1d3a" strokeWidth="2.5" />
      {[0, 30, 60, 90, 120, 150, 180].map((a) => <line key={a} x1={80 + 34 * Math.cos(Math.PI + (a * Math.PI) / 180)} y1={56 + 34 * Math.sin(Math.PI + (a * Math.PI) / 180)}
        x2={80 + 44 * Math.cos(Math.PI + (a * Math.PI) / 180)} y2={56 + 44 * Math.sin(Math.PI + (a * Math.PI) / 180)} stroke="#1b1d3a" strokeWidth="2.5" strokeLinecap="round" />)}
      <path d="M20 30q8-6 16 0M120 22q8-6 16 0" stroke="#1b1d3a" strokeWidth="2" fill="none" />
    </svg>
  );
}

// ---------------- Today ----------------
function Today() {
  const { flags, rows, clients, reload } = useWs();
  const nav = useNavigate();
  const alerts = flags.filter((f) => f.kind === "alert" && f.status === "open");
  const waiting = rows.filter((r) => r.stage === "New" || r.stage === "Contacted");
  const waitingNonCrisis = waiting.filter((r) => r.kind !== "alert");
  const inCare = rows.filter((r) => r.stage === "In care");
  const today = new Date().toLocaleDateString("en-CA");
  const sessions = clients.filter((c) => (c.next_session ?? "").slice(0, 10) === today);
  const acked = flags.filter((f) => f.acknowledged_at);
  const medianH = acked.length ? (() => { const xs = acked.map((f) => (new Date(f.acknowledged_at!).getTime() - new Date(f.created_at).getTime()) / 36e5).sort((a, b) => a - b); return Math.round(xs[Math.floor(xs.length / 2)]); })() : null;
  const h = new Date().getHours();
  const [running, setRunning] = useState(false);
  const run = async () => { setRunning(true); try { await post("/admin/run-insights", {}); await reload(); } finally { setRunning(false); } };
  const overdue = waiting.filter((r) => r.respond_by && new Date(r.respond_by).getTime() < Date.now()).length;
  const improving = inCare.filter((r) => (r.trend ?? 0) < -5).length;

  return (
    <div className="cw-page">
      <div className="cw-top">
        <div><div className="muted small">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1>{h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}, Counsellor</h1></div>
        <div className="row"><button className="ghost small" onClick={run} disabled={running}><Icon name="spark" size={14} /> {running ? "Checking…" : "Run insights now"}</button></div>
      </div>

      <div className="t-grid">
        <section className="hero-c">
          <div>
            <h2 className="serif">{alerts.length ? `${alerts.length === 1 ? "One student needs" : `${alerts.length} students need`} you right now.` : "No one is in crisis right now."}
              {" "}{waitingNonCrisis.length ? `${waitingNonCrisis.length} ${alerts.length ? "more " : ""}${waitingNonCrisis.length === 1 ? "is" : "are"} waiting to hear from you.` : ""}</h2>
            <p className="muted">{alerts.length ? "Start with the live alert, then work down the list." : "Work down the list, most urgent first."} Your 2 PM slot stays free in case anything urgent comes up.</p>
          </div>
          <Sun />
        </section>
        <section className="cw-card wins">
          <h3>This week's wins</h3>
          <div className="win"><Icon name="spark" size={16} /> {improving || 0} student{improving === 1 ? "" : "s"} in your care trending better</div>
          <div className="win"><Icon name="moon" size={16} /> Homework done: {inCare.reduce((a, r) => a + r.plan_done, 0)} exercises this week</div>
          <div className="win"><Icon name="check" size={16} /> {(() => { const al = flags.filter((f) => f.kind === "alert" && f.acknowledged_at); const ok = al.filter((f) => new Date(f.acknowledged_at!).getTime() - new Date(f.created_at).getTime() <= 9e5).length; return al.length ? `${ok} of ${al.length} crisis alerts answered within 15 minutes` : "No crisis alerts this week"; })()}</div>
        </section>
      </div>

      {alerts.map((a) => (
        <div key={a.flag_id} className="live-bar">
          <Icon name="alert" /><div className="grow"><b>Live alert · {a.aug_id} {a.origin === "chat" ? "showed a risk signal in chat" : "raised a risk signal"} {ago(a.created_at)} ago</b>
            <div className="small">Augur paused the chat and showed crisis support. Contact details unlock only under emergency consent.</div></div>
          <button className="white" onClick={() => nav(`/alerts/${a.flag_id}`)}>Respond now <Icon name="arrow" size={14} /></button>
        </div>
      ))}

      <div className="stats4">
        <div className="cw-card st"><span>Waiting for first contact</span><b>{waiting.length}</b><em className={overdue ? "bad" : ""}>{overdue} past their response time</em></div>
        <div className="cw-card st"><span>Sessions today</span><b>{sessions.length}</b><em>{sessions[0] ? `Next: ${sessions[0].next_session?.slice(11, 16)}` : "None booked"}</em></div>
        <div className="cw-card st"><span>Active caseload</span><b>{inCare.length}</b><em>Your capacity: 45</em></div>
        <div className="cw-card st"><span>Median time to first contact</span><b>{medianH == null ? "–" : `${medianH} h`}</b><em>Target: under 24 h</em></div>
      </div>

      <section className="cw-card">
        <div className="sec-head"><div><h2 className="serif">Waiting to hear from you</h2><div className="muted small">Most urgent first. One bad day on its own never puts someone here.</div></div><Link to="/referrals">All referrals</Link></div>
        <table className="wt">
          <thead><tr><th>Student</th><th>What we have noticed</th><th>Source and consent</th><th>Respond by</th><th /></tr></thead>
          <tbody>
            {waiting.map((r) => {
              const d = dueText(r.respond_by);
              return (
                <tr key={r.student_id}>
                  <td><div className="who"><span className={`ava a-${r.tier}`}><Icon name="user" size={14} /></span><div><b>{who(r)}</b><div><Tier t={r.tier} /></div></div></div></td>
                  <td className="small">{r.kind === "request" ? "Asked for help" : r.signal}</td>
                  <td><div className="small">{r.source}</div><Consent c={r.consent} /></td>
                  <td><div className={`small ${d.over ? "bad" : ""}`}>{d.text}</div><div className="due"><div className={d.over ? "over" : ""} style={{ width: `${d.pct}%` }} /></div></td>
                  <td><Link className="button small" to={`/students/${r.student_id}`}>Open <Icon name="arrow" size={12} /></Link></td>
                </tr>
              );
            })}
            {waiting.length === 0 && <tr><td colSpan={5} className="muted">Nobody is waiting. Press "Run insights now" to check again.</td></tr>}
          </tbody>
        </table>
      </section>

      <div className="t-bottom">
        <section className="cw-card breath-card"><h3>Take a breath</h3><p className="muted small">After an alert, give yourself 2 minutes. Your backup is covering.</p>
          <a className="button ghost small" href="#breathe" onClick={(e) => { e.preventDefault(); alert("Breathe in for 4… and out for 6. Repeat 8 times."); }}><Icon name="wind" size={14} /> 2-minute breathing</a></section>
        <section className="cw-card"><div className="sec-head"><h3>Today's sessions</h3><Link to="/schedule">Schedule</Link></div>
          {sessions.length ? sessions.map((c) => <div key={c.student_id} className="sess"><b>{c.next_session?.slice(11, 16)}</b><span className="grow">{c.name}</span><Link to={`/session/${c.student_id}`} className="small">Brief ready</Link></div>) : <p className="muted small">No sessions booked today.</p>}
          <div className="sess hold"><b>14:00</b><span className="grow">Crisis buffer</span><span className="muted small">Held</span></div></section>
        <section className="cw-card"><h3>Between sessions</h3><div className="muted small">Homework and mood since the last session</div>
          {inCare.map((r) => <Link key={r.student_id} to={`/students/${r.student_id}`} className="bs"><b>{who(r)}</b><span className="muted small grow">{r.plan_target ? `${r.plan_done} of ${r.plan_target} exercises this week` : "No care plan yet"}</span>
            <span className={(r.trend ?? 0) <= 0 ? "good small" : "bad small"}>{r.trend == null ? "" : `${r.trend <= 0 ? "▼" : "▲"}${Math.abs(r.trend)}`}</span></Link>)}
          {inCare.length === 0 && <p className="muted small">No one in your care yet.</p>}</section>
      </div>
      <WinterWatch />
      <section className="cw-card"><h3>Your caseload</h3><div className="muted small">Each square is one student</div>
        <div className="squares">{rows.filter((r) => r.stage !== "Closed").map((r) => <span key={r.student_id} className={`sq s-${r.tier}`} title={`${r.aug_id} · ${TIER_LABEL[r.tier]}`} />)}</div>
        <div className="legend">{Object.entries(TIER_LABEL).map(([k, v]) => <span key={k}><i className={`sq s-${k}`} /> {v} {rows.filter((r) => r.tier === k && r.stage !== "Closed").length}</span>)}</div></section>
    </div>
  );
}

function WinterWatch() {
  const [w, setW] = useState<{ staying_back: number; watch: { student_id: string; aug_id: string; score: number }[] } | null>(null);
  useEffect(() => { api<typeof w>("/winter").then(setW).catch(() => {}); }, []);
  if (!w) return null;
  return (
    <section className="cw-card winter-c">
      <div className="sec-head"><div><h2 className="serif">Winter break watch</h2><div className="muted small">Students staying on campus over the break. Loneliness peaks when the hostel empties out.</div></div><span className="big">{w.staying_back}</span></div>
      {w.watch.length ? <><div className="small"><b>{w.watch.length}</b> of them are showing a decline. Reach out before New Year's Eve.</div>
        <div className="row wrap">{w.watch.map((x) => <Link key={x.student_id} to={`/students/${x.student_id}`} className="chip">{x.aug_id} · {Math.round(x.score)}</Link>)}</div></> :
        <div className="small good">Nobody staying back is showing a decline right now.</div>}
      <div className="row"><Link className="button ghost small" to="/interventions">Invite them all to the New Year's Eve bonfire</Link></div>
    </section>
  );
}

// ---------------- Live alerts ----------------
function AlertList() {
  const { flags } = useWs();
  const alerts = flags.filter((f) => f.kind === "alert" && f.status !== "closed");
  return (
    <div className="cw-page">
      <h1>Live alerts</h1><p className="muted">Crisis signals from chat, check-ins or journals. Target: first call within 15 minutes. Unacknowledged alerts are re-paged every 15 minutes.</p>
      {alerts.map((a) => <Link key={a.flag_id} to={`/alerts/${a.flag_id}`} className="live-bar link"><Icon name="alert" /><div className="grow"><b>{a.aug_id} needs help</b><div className="small">{a.explanations[0]} · {ago(a.created_at)} ago · {a.status}</div></div><Icon name="arrow" /></Link>)}
      {alerts.length === 0 && <div className="cw-card calm"><Icon name="check" /> No live alerts right now.</div>}
    </div>
  );
}

const PROTOCOL = [
  ["Call the student", "Dial now. Stay on the line and listen first."],
  ["If no answer in 5 minutes, call the hostel warden", "Use the warden contact for the student's hostel."],
  ["Ask directly about safety", "Thoughts of dying? A plan? Access to means? Someone nearby?"],
  ["Escalate if there is immediate danger", "On-call psychiatrist · Emergency 112 · campus security"],
  ["Agree a safety plan and a follow-up within 24 hours", "Augur sends the plan to the student's phone."],
];
const OUTCOMES: [string, string][] = [["safe_plan", "Student safe, safety plan agreed"], ["emergency_services", "Handed to emergency services"], ["hospital", "Admitted to campus hospital"], ["warden_checked", "Could not reach, warden checked in person"]];

function LiveAlert() {
  const { flagId } = useParams();
  const { flags, reload } = useWs();
  const nav = useNavigate();
  const f = flags.find((x) => x.flag_id === flagId);
  const [d, setD] = useState<StudentDetail | null>(null);
  const [now, setNow] = useState(Date.now());
  const [outcome, setOutcome] = useState("");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (f) api<StudentDetail>(`/students/${f.student_id}`).then(setD).catch(() => {}); }, [f?.student_id]);
  if (!f) return <div className="cw-page"><p className="muted">Loading alert…</p></div>;
  const secs = Math.max(0, Math.round((now - new Date(f.created_at).getTime()) / 1000));
  const mm = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const proto = f.protocol ?? {};
  const doneN = Object.keys(proto).length;
  const step = async (i: number) => { await post("/alerts/step", { flag_id: f.flag_id, step: i, done: !proto[String(i)] }); await reload(); };
  const close = async () => { if (!outcome) return; await post("/flags/outcome", { flag_id: f.flag_id, outcome }); await reload(); nav(`/students/${f.student_id}`); };
  const pct = Math.min(1, secs / 900);
  const recent = (d?.series ?? []).slice(-14);
  return (
    <div className="cw-page">
      <div className="crumb"><Link to="/today">Today</Link> › Live alert</div>
      <div className="alert-head"><Icon name="alert" size={26} /><div className="grow"><h1>{f.aug_id} needs help now</h1>
        <div className="small">Alert opened {new Date(f.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · {ago(f.created_at)} ago · you are the on-call counsellor</div></div><div className="clock">{mm}</div></div>
      <div className="la-grid">
        <div>
          <section className="cw-card"><h2 className="serif">Crisis protocol</h2><div className="muted small">Your campus's steps, in order. Every action is time-stamped for the record.</div>
            {PROTOCOL.map(([t, sub], i) => {
              const done = proto[String(i + 1)];
              return (
                <div key={t} className={`ps ${done ? "done" : ""} ${!done && i === doneN ? "cur" : ""}`}>
                  <span className="pn">{done ? <Icon name="check" size={14} /> : i + 1}</span>
                  <div className="grow"><b>{t}</b><div className="muted small">{sub}</div></div>
                  {done ? <span className="small good">Done {new Date(done).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span> :
                    <button className={i === doneN ? "rust small" : "ghost small"} onClick={() => step(i + 1)}>{i === 0 && d?.contact ? "Call student" : "Mark done"}</button>}
                </div>
              );
            })}
          </section>
          <section className="cw-card"><h2 className="serif">What Augur saw</h2><div className="muted small">Signals only. The conversation itself stays private.</div>
            <ul className="saw">
              <li><b>{new Date(f.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</b> Risk classifier: {f.explanations[0]}</li>
              <li>Augur stopped the AI reply and showed crisis support with Tele-MANAS 14416</li>
              <li>You were alerted by email and in this workspace; re-paged every 15 minutes until acknowledged</li>
              {Object.entries(proto).map(([k, t]) => <li key={k}><b>{new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</b> {PROTOCOL[+k - 1][0]}</li>)}
            </ul></section>
          <section className="cw-card"><h2 className="serif">Close the alert</h2><div className="muted small">Outcome</div>
            {OUTCOMES.map(([k, l]) => <label key={k} className="radio"><input type="radio" name="o" checked={outcome === k} onChange={() => setOutcome(k)} /> {l}</label>)}
            <button className="primary wide" disabled={!outcome} onClick={close}><Icon name="check" size={14} /> Save and book follow-up</button></section>
        </div>
        <div>
          <section className="cw-card center"><h3>Response clock</h3><div className="muted small">Target: first contact within 15 minutes</div>
            <svg viewBox="0 0 120 120" width="150"><circle cx="60" cy="60" r="50" fill="none" stroke="#efe9dd" strokeWidth="10" />
              <circle cx="60" cy="60" r="50" fill="none" stroke={pct < .8 ? "#0f766e" : "#b4451a"} strokeWidth="10" strokeDasharray={`${pct * 314} 314`} transform="rotate(-90 60 60)" strokeLinecap="round" />
              <text x="60" y="66" textAnchor="middle" className="clock-t">{mm}</text></svg>
            <div className="small">{doneN} of 5 protocol steps done</div></section>
          <section className="cw-card"><div className="sec-head"><h3>Student</h3><Consent c="Emergency" /></div>
            <div className="kv"><span>ID</span><b>{f.aug_id}</b><span>Contact</span><b>{d?.contact ?? "Not shared"}</b><span>Name</span><b>{d?.contact ? d.student.name : "Hidden"}</b></div>
            <p className="muted small">Unlocked because of a live risk signal. Details lock again when you close the alert.</p></section>
          <section className="cw-card"><h3>Last 14 days</h3>
            <div className="mini2"><div><span className="muted small">Mood</span><b>{recent.length ? (recent.reduce((a, r) => a + (r.mood ?? 0), 0) / recent.length).toFixed(1) : "–"}</b></div>
              <div><span className="muted small">Sleep</span><b>{recent.length ? (recent.reduce((a, r) => a + (r.sleep_hours ?? 0), 0) / recent.length).toFixed(1) + " h" : "–"}</b></div></div>
            {d?.score?.drivers?.[0] && <p className="small">{d.score.drivers[0].split(";")[0]}</p>}</section>
        </div>
      </div>
    </div>
  );
}

// ---------------- Referrals ----------------
const STAGES = ["New", "Contacted", "Session booked", "In care", "Closed"] as const;
function Referrals() {
  const { rows, flags } = useWs();
  const [source, setSource] = useState("All");
  const shown = rows.filter((r) => source === "All" || r.source === source);
  const all = flags.filter((f) => f.kind !== "alert" || true);
  const funnel = [
    ["Flagged or referred", new Set(all.map((f) => f.student_id)).size],
    ["Invited to talk", rows.filter((r) => r.stage !== "New").length],
    ["Session booked", rows.filter((r) => ["Session booked", "In care", "Closed"].includes(r.stage)).length],
    ["In care", rows.filter((r) => r.stage === "In care").length],
    ["Improved", rows.filter((r) => r.stage === "In care" && (r.trend ?? 0) < -5).length],
  ] as const;
  const sources = Object.entries(rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.source]: (a[r.source] ?? 0) + 1 }), {}));
  const total = rows.length || 1;
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Every student who might need you, from first signal to closed case</div><h1>Referrals</h1></div></div>
      <div className="stats4">
        <div className="cw-card st"><span>Students referred</span><b>{rows.length}</b><em>Target: at least 10% of at-risk students</em></div>
        <div className="cw-card st"><span>Accepted a session</span><b>{rows.filter((r) => ["Session booked", "In care"].includes(r.stage)).length}</b><em>of {rows.length}</em></div>
        <div className="cw-card st"><span>Waiting over 24 h</span><b className="bad">{rows.filter((r) => r.stage === "New" && r.created_at && Date.now() - new Date(r.created_at).getTime() > 864e5).length}</b><em>Both need a call today</em></div>
        <div className="cw-card st"><span>In care and improving</span><b>{funnel[4][1]}</b><em>score down 5+ in a week</em></div>
      </div>
      <section className="cw-card">
        <div className="row wrap filters"><label className="small">Source <select value={source} onChange={(e) => setSource(e.target.value)}><option>All</option>{sources.map(([s]) => <option key={s}>{s}</option>)}</select></label></div>
        <div className="board">
          {STAGES.map((s) => (
            <div key={s} className="col-b"><div className="col-h"><b>{s}</b><span className="muted">{shown.filter((r) => r.stage === s).length}</span></div>
              {shown.filter((r) => r.stage === s).map((r) => (
                <Link key={r.student_id} to={`/students/${r.student_id}`} className="kcard">
                  <div className="row"><b>{r.aug_id}</b><span className="push"><Tier t={r.tier} /></span></div>
                  <div className="muted small">{r.source}</div><Consent c={r.consent} />
                  <div className="small">{s === "New" ? `Waiting ${ago(r.created_at)}` : s === "Contacted" ? (r.invite === "not_now" ? "Replied: not now" : "Invite sent") : s === "Session booked" ? (r.next_session ? `Session ${r.next_session.replace("T", " ")}` : "Slot requested") : s === "In care" ? `${r.sessions} sessions${r.trend != null ? ` · score ${r.trend <= 0 ? "down" : "up"} ${Math.abs(r.trend)}` : ""}` : "Closed"}</div>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </section>
      <div className="two">
        <section className="cw-card"><h2 className="serif">From signal to care</h2><div className="muted small">All sources</div>
          {funnel.map(([l, n], i) => <div key={l} className="fn"><span className="small">{l}</span><div className="fbar"><div style={{ width: `${Math.max(6, (n / (funnel[0][1] || 1)) * 100)}%` }}>{n}</div></div><span className="muted small">{i ? `${Math.round((n / (funnel[i - 1][1] || 1)) * 100)}%` : ""}</span></div>)}</section>
        <section className="cw-card"><h2 className="serif">Where referrals come from</h2>
          {sources.map(([s, n]) => <div key={s} className="fn"><span className="small">{s}</span><div className="fbar thin"><div style={{ width: `${(n / total) * 100}%` }} /></div><span className="muted small">{Math.round((n / total) * 100)}%</span></div>)}
          <p className="muted small">Augur finds students who would never ask for help themselves.</p></section>
      </div>
      <section className="cw-card"><h2 className="serif">How a referral moves</h2>
        <div className="steps5">{[["1. New", "Augur, the student or a peer raises it. L1 cases get an in-app invite first."], ["2. Contacted", "You message through Augur. The student chooses whether to reveal who they are."], ["3. Session booked", "The student picks a slot. Identity unlocks for the session."], ["4. In care", "Care plan, homework and between-session tracking."], ["5. Closed", "Improved, handed on, or the student opted out. The outcome trains Augur."]].map(([t, d]) => <div key={t} className="s5"><b>{t}</b><span className="small muted">{d}</span></div>)}</div></section>
    </div>
  );
}

// ---------------- Caseload ----------------
function Caseload() {
  const { rows } = useWs();
  const [f, setF] = useState("all");
  const active = rows.filter((r) => r.stage !== "Closed");
  const shown = active.filter((r) => f === "all" || r.tier === f);
  const n = (t: string) => active.filter((r) => r.tier === t).length;
  return (
    <div className="cw-page">
      <div className="cw-top"><div><div className="muted small">Everyone you are caring for, with what they need next</div><h1>Caseload</h1></div></div>
      <div className="stats4 tinted">
        <div className="cw-card t-crit"><Icon name="alert" /> <b>{n("imminent")} live alert{n("imminent") === 1 ? "" : "s"}</b><div className="small">emergency consent given</div></div>
        <div className="cw-card t-warn"><Icon name="clock" /> <b>{active.filter((r) => r.respond_by && new Date(r.respond_by).getTime() < Date.now()).length} waiting past response time</b><div className="small">call or invite today</div></div>
        <div className="cw-card t-amber"><Icon name="moon" /> <b>{active.filter((r) => r.stage === "In care" && r.plan_target && r.plan_done < r.plan_target / 2).length} slipping between sessions</b><div className="small">missed homework or check-ins</div></div>
        <div className="cw-card t-teal"><Icon name="check" /> <b>{n("improving")} improving</b><div className="small">consider closing with a relapse plan</div></div>
      </div>
      <div className="chips">{[["all", `All ${active.length}`], ["imminent", `Crisis ${n("imminent")}`], ["high", `High ${n("high")}`], ["elevated", `Elevated ${n("elevated")}`], ["watch", `Watch ${n("watch")}`], ["improving", `Improving ${n("improving")}`]].map(([k, l]) =>
        <button key={k} className={`chip ${f === k ? "sel" : ""}`} onClick={() => setF(k)}>{l}</button>)}</div>
      <div className="cl-grid">
        {shown.map((r) => (
          <Link key={r.student_id} to={`/students/${r.student_id}`} className={`clc b-${r.tier}`}>
            <div className="row"><span className={`ava a-${r.tier}`}><Icon name="user" size={14} /></span><div><b>{who(r)}</b><div><Tier t={r.tier} /></div></div>
              <span className="push"><Spark data={r.spark} w={70} color={r.tier === "improving" ? "#0f766e" : r.tier === "imminent" || r.tier === "high" ? "#b4451a" : "#d69e2e"} /></span></div>
            <div className="small">{r.stage === "In care" ? (r.next_session ? <><Icon name="calendar" size={12} /> Session {r.next_session.replace("T", " ")}</> : "No session booked") : r.kind === "alert" ? <span className="bad"><Icon name="alert" size={12} /> Live alert · respond now</span> : r.stage}</div>
            {r.plan_target ? <><div className="muted small">Care plan {r.plan_done}/{r.plan_target}</div><div className="due"><div style={{ width: `${(r.plan_done / r.plan_target) * 100}%`, background: "#0f766e" }} /></div></> : <div className="muted small">No care plan yet</div>}
            <Consent c={r.consent} />
          </Link>
        ))}
      </div>
      <section className="cw-card"><h2 className="serif">Capacity</h2><div className="muted small">{active.length} of 45 places used</div>
        <div className="cap">{Array.from({ length: 45 }, (_, i) => <span key={i} className={i < active.length ? "on" : ""} />)}</div>
        <p className="muted small">At 3 places left, new non-urgent referrals go to the backup counsellor. Crisis cases always come to whoever is on call.</p></section>
    </div>
  );
}
