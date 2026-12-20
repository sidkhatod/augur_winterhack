import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, post, type Me } from "../api";
import { Icon, TwoPeople } from "../ui/kit";
import { useStudent } from "./StudentApp";

// ---------------- Community (designed, not live yet) ----------------
export function Community() {
  const [who, setWho] = useState<"peer" | "volunteer">("peer");
  const [topic, setTopic] = useState<string[]>(["Exams and grades"]);
  const [asked, setAsked] = useState(false);
  const topics = ["Exams and grades", "Loneliness", "Homesick", "Relationships", "Placements", "Family", "Just need to vent", "Sleep"];
  return (
    <div className="page narrow">
      <h1>Community</h1>
      <div className="comm-hero"><TwoPeople width={180} /><p>Someone on campus has been through this too. Talk one-on-one with a verified student or a trained volunteer. Nobody sees your real name.</p></div>
      <div className="soon"><Icon name="spark" size={16} /> Coming soon. We're piloting peer chat with trained student volunteers first, so every chat has proper safety checks.</div>
      <div className="two-opt">
        <button className={`opt ${who === "peer" ? "sel" : ""}`} onClick={() => setWho("peer")}><Icon name="users" /><b>A fellow student</b><span className="muted small">Verified peer who's been through similar things</span></button>
        <button className={`opt ${who === "volunteer" ? "sel" : ""}`} onClick={() => setWho("volunteer")}><Icon name="heart" /><b>A volunteer</b><span className="muted small">Trained listener</span></button>
      </div>
      <div className="card">
        <b>What would you like to talk about?</b>
        <div className="chips">{topics.map((t) => <button key={t} className={`chip ${topic.includes(t) ? "sel" : ""}`} onClick={() => setTopic((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>{t}</button>)}</div>
      </div>
      <div className="card rules">
        <b><Icon name="check" size={16} /> You'll chat as {useStudent().me.name}</b>
        <ul><li>Don't share your name, roll number or hostel</li><li>Be kind. Listen more than you advise</li><li>Report or leave any chat at any time</li></ul>
      </div>
      <button className="teal big wide" onClick={() => setAsked(true)} disabled={asked}><Icon name="users" size={18} /> {asked ? "You're on the list. We'll tell you when it opens" : "Find someone to talk to"}</button>
      <p className="muted small center">{asked ? "" : "Opens with trained student volunteers soon. Tap to join the waitlist."}</p>
      <p className="muted small center">Need someone now? <Link to="/augur">Talk to Augur</Link> or <Link to="/counsellor">see a counsellor</Link>.</p>
    </div>
  );
}

// ---------------- Share with a counsellor ----------------
type Summary = { enough_data: boolean; shared?: string; measured?: string; pattern?: string; next_step?: string; days?: number };

function slots() {
  const out: { day: string; time: string; label: string }[] = [];
  const d = new Date();
  const times = [["10:00 AM", "3:30 PM"], ["11:00 AM"]];
  let added = 0;
  while (out.length < 3) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 0) continue;
    const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
    for (const t of times[added % 2]) if (out.length < 3) out.push({ day, time: t, label: `${day} ${t}` });
    added++;
  }
  return out;
}

export function ShareCounsellor() {
  const { me, setMe } = useStudent();
  const [s, setS] = useState<Summary | null>(null);
  const [trends, setTrends] = useState(true);
  const [themes, setThemes] = useState(true);
  const [aliasOnly, setAliasOnly] = useState(true);
  const [slot, setSlot] = useState(slots()[1].label);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Summary>("/me/summary").then(setS).catch(() => setS({ enough_data: false })); }, []);
  const book = async () => {
    setBusy(true);
    try {
      await post("/me/session-request", { slot, include_trends: trends, include_themes: themes, alias_only: aliasOnly });
      setMe(await api<Me>("/me"));
    } finally {
      setBusy(false);
    }
  };
  const st = me.session;
  return (
    <div className="page narrow">
      <h1>Talk to a counsellor</h1>
      {st ? (
        <div className="card">
          <h2>Your request</h2>
          <div className="status-steps">
            <div className="st on"><Icon name="check" size={16} /> Summary shared and request sent</div>
            <div className={`st ${st.status !== "waiting" ? "on" : ""}`}><Icon name={st.status !== "waiting" ? "check" : "clock"} size={16} /> Seen by the counselling team</div>
            <div className={`st ${st.status === "scheduled" ? "on" : ""}`}><Icon name={st.status === "scheduled" ? "check" : "calendar"} size={16} /> {st.status === "scheduled" ? `Session confirmed: ${st.next_session?.replace("T", " at ")}` : "Session confirmed"}</div>
          </div>
        </div>
      ) : (
        <>
          {s?.enough_data && s.pattern && (
            <div className="share-top"><Icon name="heart" /><div>{s.pattern} A short chat with a counsellor can help. <b>You decide what they see.</b></div></div>
          )}
          <section className="card">
            <div className="sec-head"><h2>Summary they'll receive</h2><span className="pill">Preview</span></div>
            {!s && <p className="muted">Preparing…</p>}
            {s && !s.enough_data && <p className="muted small">A few more check-ins and Augur can prepare a summary. You can still book a session now.</p>}
            {s?.enough_data && (
              <div className="soap-prev">
                <div className={themes ? "" : "off"}><span className="sl">S</span><div><b className="small up">What you shared</b><div>{s.shared}</div></div></div>
                <div className={trends ? "" : "off"}><span className="sl">O</span><div><b className="small up">What Augur measured</b><div>{s.measured}</div></div></div>
                <div className={trends ? "" : "off"}><span className="sl">A</span><div><b className="small up">Pattern</b><div>{s.pattern}</div></div></div>
                <div className={trends ? "" : "off"}><span className="sl">P</span><div><b className="small up">Suggested next step</b><div>{s.next_step}</div></div></div>
              </div>
            )}
          </section>
          <section className="card">
            <h2>Include in summary</h2>
            <label className="tgl"><span><b>Mood and sleep trends</b><br /><span className="muted small">Last 30 days</span></span><input type="checkbox" checked={trends} onChange={(e) => setTrends(e.target.checked)} /></label>
            <label className="tgl"><span><b>Themes from Augur chats</b><br /><span className="muted small">Topics only, never your messages</span></span><input type="checkbox" checked={themes} onChange={(e) => setThemes(e.target.checked)} /></label>
            <label className="tgl"><span><b>Show my alias only</b><br /><span className="muted small">Stay anonymous until the session</span></span><input type="checkbox" checked={aliasOnly} onChange={(e) => setAliasOnly(e.target.checked)} /></label>
          </section>
          <section className="card">
            <h2>Pick a time</h2>
            <p className="muted small"><Icon name="user" size={14} /> Campus Wellness Centre · the counsellor confirms your slot</p>
            <div className="slots">{slots().map((x) => <button key={x.label} className={`slot ${slot === x.label ? "sel" : ""}`} onClick={() => setSlot(x.label)}><span className="small">{x.day}</span><b>{x.time}</b></button>)}</div>
          </section>
          <button className="primary big wide" onClick={book} disabled={busy}><Icon name="arrow" size={16} /> {busy ? "Sending…" : "Share summary and book"}</button>
          <p className="muted small center"><Icon name="check" size={12} /> Counsellors see only this summary, never your messages.</p>
        </>
      )}
    </div>
  );
}
