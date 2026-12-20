import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { api, post, put, type CheckInRow, type Me } from "../api";
import { notes } from "./CheckinSheet";
import { EVENTS, RESOLUTIONS } from "../ui/content";
import { Icon, NightWindow, greeting, save, store, todayKey } from "../ui/kit";
import { MoodPicker } from "../ui/moods";
import { useStudent } from "./StudentApp";

// "For you today": one gentle, data-driven suggestion. Never shows scores on Home.
function forYou(rows: CheckInRow[]) {
  const last7 = rows.slice(-7);
  const short = last7.filter((r) => (r.sleep_hours ?? 8) < 6).length;
  const lowMood = last7.filter((r) => (r.mood ?? 10) <= 4).length;
  const alone = last7.filter((r) => r.social_contact === 0).length;
  const h = new Date().getHours();
  if (short >= 3) return { text: `You've slept under 6 hours on ${short} nights this week. A 5-minute wind-down routine could help tonight.`, cta: "Start sleep routine", to: "/explore/wind-down", icon: "moon" };
  if (lowMood >= 3) return { text: "It's been a heavier week. Talking it through, even for a few minutes, can make it feel lighter.", cta: "Talk to Augur", to: "/augur", icon: "chat" };
  if (alone >= 3) return { text: "You've had a few days mostly on your own. There's something low-key happening on campus this week.", cta: "See what's on", to: "/campus", icon: "map" };
  if (h >= 21 || h < 5) return { text: "Winding down? A slow breathing session helps your body switch off.", cta: "Start wind-down", to: "/explore/wind-down", icon: "moon" };
  return { text: "A two-minute breathing break can reset a busy day.", cta: "Breathe for 2 minutes", to: "/explore/deep-calm", icon: "wind" };
}

const daysAgo = (d: string) => Math.round((new Date(todayKey() + "T00:00:00").getTime() - new Date(d + "T00:00:00").getTime()) / 864e5);


function weekNote(rows: CheckInRow[]) {
  const wk = rows.filter((r) => daysAgo(r.date) < 7);
  if (!wk.length) return "A fresh week. One small check-in a day is enough for Augur to start noticing what helps you.";
  const best = [...wk].sort((a, b) => (b.mood ?? 0) - (a.mood ?? 0))[0];
  const day = new Date(best.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long" });
  return `You checked in ${wk.length} day${wk.length > 1 ? "s" : ""} out of 7, and ${day} was your brightest day this week. Be gentle with yourself. You are doing better than you think.`;
}


function WinterCard() {
  const { me, setMe } = useStudent();
  const nav = useNavigate();
  const staying = me.winter?.staying_back;
  const set = async (v: boolean) => { await put("/me/winter", { staying_back: v }); setMe(await api<Me>("/me")); };
  return (
    <section className="winter">
      <span className="snow" aria-hidden>❄ ❄</span>
      <div className="eyebrow">Your winter with Augur</div>
      <h3>December is the hardest month on campus: endsems, short days, and an emptier hostel over the break.</h3>
      <div className="wrow">
        <div className="wbox">
          <b className="small">Staying back this break?</b>
          {staying == null ? <div className="row"><button className="primary small" onClick={() => set(true)}>Yes</button><button className="ghost small" onClick={() => set(false)}>Going home</button></div> :
            staying ? <><span className="small">You won't be the only one. There's a New Year's Eve bonfire for everyone on campus.</span><button className="ghost small" onClick={() => nav("/campus")}>See winter plans</button></> :
              <><span className="small">Safe travels. Augur is here over the break too.</span><button className="linkish small" onClick={() => set(true)}>Actually, I'm staying</button></>}
        </div>
        <div className="wbox">
          <b className="small">Short days, low light</b>
          <span className="small">Fifteen minutes of morning sun helps you sleep and lifts your mood. Try it before the fog sets in.</span>
          <button className="ghost small" onClick={() => nav("/campus")}>Morning sun walk, 7:30 AM</button>
        </div>
        <div className="wbox">
          <b className="small">Endsem season</b>
          <span className="small">Five minutes before a paper can step you out of the panic loop.</span>
          <button className="ghost small" onClick={() => nav("/explore/exam-reset")}>Pre-exam reset</button>
        </div>
      </div>
    </section>
  );
}

function Resolutions() {
  const [chosen, setChosen] = useState<string[]>(() => store("augur.resolutions", []));
  const [editing, setEditing] = useState(chosen.length === 0);
  const local = notes();
  const last7 = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.toLocaleDateString("en-CA"); });
  const toggle = (id: string) => { const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-2); setChosen(next); save("augur.resolutions", next); };
  return (
    <section className="card resol">
      <div className="sec-head" style={{ margin: 0 }}><h2>Gentle resolutions for {new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear()}</h2>
        <button className="linkish small" onClick={() => setEditing(!editing)}>{editing ? "Done" : "Change"}</button></div>
      <div className="muted small">Pick one or two small things. No streaks to break; missed days just don't count.</div>
      {editing ? <div className="chips">{RESOLUTIONS.map((r) => <button key={r.id} className={`chip ${chosen.includes(r.id) ? "sel" : ""}`} onClick={() => toggle(r.id)}>{r.title}</button>)}</div> :
        RESOLUTIONS.filter((r) => chosen.includes(r.id)).map((r) => {
          const days = last7.map((d) => !!local[d]?.tags?.includes(r.chip));
          return <div key={r.id} className="res-row"><span className="grow">{r.title}</span><span className="res-dots">{days.map((on, i) => <i key={i} className={on ? "on" : ""} />)}</span><span className="small muted">{days.filter(Boolean).length}/7</span></div>;
        })}
      {!editing && <div className="muted small">Tracked from your check-in chips, on this device.</div>}
    </section>
  );
}

function InviteCard() {
  const { me, setMe } = useStudent();
  const nav = useNavigate();
  const reply = async (action: "share" | "not_now") => {
    await post("/me/invite", { action });
    setMe(await api<Me>("/me"));
    if (action === "share") nav("/counsellor");
  };
  return (
    <section className="invite-card">
      <div className="row"><Icon name="heart" size={18} /><div><b>Campus counsellor</b><div className="muted small">via Augur · you are anonymous</div></div></div>
      <p>{me.invite!.message}</p>
      <div className="chips">{me.invite!.slots.map((x) => <span key={x} className="chip mini">{x}</span>)}</div>
      <div className="row"><button className="primary small" onClick={() => reply("share")}>Share a summary</button><button className="ghost small" onClick={() => reply("not_now")}>Not now</button></div>
    </section>
  );
}

export default function Home() {
  const { me, rows, openCheckin } = useStudent();
  const nav = useNavigate();
  const tip = forYou(rows);
  return (
    <div className="page v2home">
      <header className="v2-top">
        <div><div className="muted">{greeting()},</div><h1 className="alias-h">{me.name}</h1></div>
        <Link to="/me" className="round bell" aria-label="Settings"><Icon name="bell" /></Link>
      </header>

      <div className="home2-grid">
        <div className="col">
          <section className="card mood-card">
            <h2 className="center">How are you right now?</h2>
            <MoodPicker onPick={(m) => openCheckin(m)} size={52} />
          </section>

          {me.invite && <InviteCard />}
          <WinterCard />
          {me.plan && me.plan.length > 0 && (
            <section className="plan-card">
              <div className="eyebrow light">Your plan from your counsellor</div>
              {me.plan.map((m) => <div key={m.id} className="row"><span className="grow">{m.title}</span><span className="small">{m.done ?? 0} of {m.target} this week</span></div>)}
              <button className="white small" onClick={() => nav("/explore")}><Icon name="play" size={14} /> Do one now</button>
            </section>
          )}
          <section className="idea" style={{ marginTop: 14 }}>
            <div>
              <div className="eyebrow rust">A small idea for {new Date().getHours() >= 17 ? "tonight" : "today"}</div>
              <p>{tip.text}</p>
              <button className="primary small" onClick={() => nav(tip.to)}><Icon name={tip.icon} size={16} /> {tip.cta}</button>
            </div>
            <NightWindow size={92} />
          </section>

          <Resolutions />
          <section className="card weeknote">
            <div className="eyebrow muted">Your week, in a few words</div>
            <p className="serif-note">{weekNote(rows)}</p>
            <div className="muted small">A note from Augur, every Sunday</div>
          </section>

          <section className="tiles4">
            <Link to="/augur" className="tile2"><div className="t-ic lav"><Icon name="chat" /></div><b>Talk to Augur</b><span>Talk anything through, any time</span></Link>
            <Link to="/community" className="tile2"><div className="t-ic mint"><Icon name="users" /></div><b>Join Community</b><span>Anonymous 1-on-1</span></Link>
            <Link to="/explore/deep-calm" className="tile2"><div className="t-ic sky"><Icon name="wind" /></div><b>Breathe</b><span>2-minute grounding</span></Link>
            <Link to="/counsellor" className="tile2"><div className="t-ic peach"><Icon name="heart" /></div><b>See a counsellor</b><span>Book a private session</span></Link>
          </section>
        </div>

        <div className="col side">
          <section className="card">
            <div className="sec-head"><h2>More for you</h2></div>
            <Link to="/explore" className="more-row"><div className="t-ic lav"><Icon name="leaf" /></div><div className="grow"><b>Meditate & sleep</b><div className="muted small">6 guided sessions · 4 sounds</div></div><Icon name="arrow" /></Link>
            <Link to="/games" className="more-row"><div className="t-ic peach"><Icon name="game" /></div><div className="grow"><b>Calm games</b><div className="muted small">Worry bubbles · Quiet match</div></div><Icon name="arrow" /></Link>
            <Link to="/campus" className="more-row"><div className="t-ic mint"><Icon name="map" /></div><div className="grow"><b>Around campus</b><div className="muted small">{EVENTS[0].title} · {EVENTS[0].when}</div></div><Icon name="arrow" /></Link>
          </section>
          <section className="card">
            <h2>Need to talk to someone now?</h2>
            <p className="muted small">Tele-MANAS is free, confidential and open 24x7 in many languages.</p>
            <a className="button ghost" href="tel:14416"><Icon name="phone" size={16} /> Call 14416</a>
          </section>
        </div>
      </div>
    </div>
  );
}
