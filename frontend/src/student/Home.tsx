import { Link, useNavigate } from "react-router-dom";
import type { CheckInRow } from "../api";
import { EVENTS } from "../ui/content";
import { Icon, NightWindow, PlantPot, greeting, todayKey } from "../ui/kit";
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
const idxOf = (rs: CheckInRow[]) => rs.length ? Math.round(100 * rs.reduce((a, r) =>
  a + 0.6 * (((r.mood ?? 6) - 1) / 9) + 0.25 * Math.min((r.sleep_hours ?? 7) / 8, 1) + 0.15 * ((r.social_contact ?? 1) / 3), 0) / rs.length) : NaN;

function streakOf(rows: CheckInRow[]) {
  const have = new Set(rows.map((r) => r.date));
  let n = 0;
  const d = new Date();
  if (!have.has(d.toLocaleDateString("en-CA"))) d.setDate(d.getDate() - 1);
  while (have.has(d.toLocaleDateString("en-CA"))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function weekNote(rows: CheckInRow[]) {
  const wk = rows.filter((r) => daysAgo(r.date) < 7);
  if (!wk.length) return "A fresh week. One small check-in a day is enough for Augur to start noticing what helps you.";
  const best = [...wk].sort((a, b) => (b.mood ?? 0) - (a.mood ?? 0))[0];
  const day = new Date(best.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long" });
  return `You checked in ${wk.length} day${wk.length > 1 ? "s" : ""} out of 7, and ${day} was your brightest day this week. Be gentle with yourself. You are doing better than you think.`;
}

function Spark({ rows }: { rows: CheckInRow[] }) {
  const pts = rows.slice(-12).map((r) => r.mood ?? 6);
  if (pts.length < 2) return null;
  const d = pts.map((v, i) => `${i === 0 ? "M" : "L"} ${(i / (pts.length - 1)) * 110} ${30 - ((v - 1) / 9) * 26}`).join(" ");
  return <svg viewBox="0 0 110 32" className="mini-spark"><path d={d} fill="none" stroke="#4b55d1" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function Home() {
  const { me, rows, openCheckin } = useStudent();
  const nav = useNavigate();
  const tip = forYou(rows);
  const idx = idxOf(rows.filter((r) => daysAgo(r.date) < 7));
  const prevIdx = idxOf(rows.filter((r) => daysAgo(r.date) >= 7 && daysAgo(r.date) < 14));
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

          <div className="stat2">
            <section className="card s2">
              <div className="muted small">Happiness index</div>
              <div className="s2-big">{isNaN(idx) ? "–" : idx}<span>/100</span></div>
              <Spark rows={rows} />
              {!isNaN(idx) && !isNaN(prevIdx) && <span className={`delta ${idx < prevIdx ? "neg" : ""}`}>{idx >= prevIdx ? "↗ +" : "↘ "}{idx - prevIdx} this week</span>}
            </section>
            <section className="card s2">
              <div className="muted small">Check-in streak</div>
              <div className="row"><PlantPot size={40} /><div><div className="s2-big">{streakOf(rows)}</div><div className="muted small">days. Your plant is growing.</div></div></div>
            </section>
          </div>

          <section className="idea">
            <div>
              <div className="eyebrow rust">A small idea for {new Date().getHours() >= 17 ? "tonight" : "today"}</div>
              <p>{tip.text}</p>
              <button className="primary small" onClick={() => nav(tip.to)}><Icon name={tip.icon} size={16} /> {tip.cta}</button>
            </div>
            <NightWindow size={92} />
          </section>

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
