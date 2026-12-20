import { Link, useNavigate } from "react-router-dom";
import type { CheckInRow } from "../api";
import { EVENTS } from "../ui/content";
import { Icon, greeting } from "../ui/kit";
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

          <section className="foryou">
            <div className="eyebrow light"><Icon name="spark" size={14} /> For you today</div>
            <p>{tip.text}</p>
            <button className="white" onClick={() => nav(tip.to)}><Icon name={tip.icon} size={16} /> {tip.cta}</button>
          </section>

          <section className="tiles4">
            <Link to="/augur" className="tile2"><div className="t-ic lav"><Icon name="chat" /></div><b>Talk to Augur</b><span>Private AI companion</span></Link>
            <Link to="/community" className="tile2"><div className="t-ic mint"><Icon name="users" /></div><b>Join Community</b><span>Anonymous 1-on-1</span></Link>
            <Link to="/explore/deep-calm" className="tile2"><div className="t-ic sky"><Icon name="wind" /></div><b>Breathe</b><span>2-minute grounding</span></Link>
            <Link to="/counsellor" className="tile2"><div className="t-ic rose"><Icon name="heart" /></div><b>See a counsellor</b><span>Book a private session</span></Link>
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
