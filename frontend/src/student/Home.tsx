import { Link } from "react-router-dom";
import type { Me } from "../api";
import { EVENTS, SESSIONS } from "../ui/content";
import { Icon, Mascot } from "../ui/kit";

function weekStrip() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

// Today's plan: gentle, time-of-day aware. Never shows the student's scores or trends.
function plan() {
  const h = new Date().getHours();
  const pick = (id: string) => SESSIONS.find((s) => s.id === id)!;
  if (h >= 21 || h < 5) return [pick("wind-down"), pick("body-scan")];
  if (h < 12) return [pick("deep-calm"), pick("exam-reset")];
  return [pick("box"), pick("homesick")];
}

export default function Home({ me }: { me: Me }) {
  const days = weekStrip();
  const today = new Date().toDateString();
  return (
    <div className="page home">
      <div className="home-grid">
        <div className="col">
          <section className="hero">
            <div className="hero-text">
              <div className="eyebrow">Your companion</div>
              <h1>Talk to Augur</h1>
              <p>What's been on your mind today? Vent, think it through, or learn something that helps. In English, Hindi or Hinglish.</p>
              <Link to="/talk" className="button primary big"><Icon name="spark" size={18} /> Let's talk</Link>
            </div>
            <div className="hero-art"><Mascot size={170} mood="happy" /></div>
          </section>

          <section className="week">
            {days.map((d) => (
              <div key={d.toISOString()} className={`day ${d.toDateString() === today ? "on" : ""}`}>
                <span>{d.toLocaleDateString("en-IN", { weekday: "short" })}</span>
                <b>{d.getDate()}</b>
              </div>
            ))}
          </section>

          <section>
            <div className="sec-head"><h2>Today's plan</h2><Link to="/explore">View all</Link></div>
            <div className="timeline">
              {plan().map((s, i) => (
                <Link key={s.id} to={`/explore/${s.id}`} className={`plan-card tint-${s.tint}`}>
                  <span className={`tl-dot ${i === 0 ? "now" : ""}`} />
                  <div>
                    <div className="plan-title">{s.title}</div>
                    <div className="muted small"><Icon name="clock" size={14} /> {s.minutes} min · {s.kind}</div>
                  </div>
                  <Icon name="play" />
                </Link>
              ))}
            </div>
          </section>

          <section>
            <div className="sec-head"><h2>Explore</h2></div>
            <div className="tiles">
              <Link to="/explore#meditation" className="tile tint-lav"><Icon name="leaf" size={26} /><b>Meditation</b><span>{SESSIONS.filter((s) => s.kind === "meditation").length} sessions</span></Link>
              <Link to="/explore#breathing" className="tile tint-mint"><Icon name="wind" size={26} /><b>Breathing</b><span>{SESSIONS.filter((s) => s.kind === "breathing").length} sessions</span></Link>
              <Link to="/explore#sounds" className="tile tint-night"><Icon name="moon" size={26} /><b>Sleep & sounds</b><span>1 session · 4 sounds</span></Link>
              <Link to="/games" className="tile tint-peach"><Icon name="game" size={26} /><b>Calm games</b><span>2 games</span></Link>
            </div>
          </section>
        </div>

        <div className="col side">
          <section className="card soft">
            <div className="sec-head"><h2>Around campus</h2><Link to="/campus">See all</Link></div>
            {EVENTS.slice(0, 3).map((e) => (
              <div key={e.title} className="event-mini">
                <div className={`event-tag t-${e.tag.toLowerCase()}`}>{e.tag}</div>
                <div><b>{e.title}</b><div className="muted small">{e.when} · {e.where}</div></div>
              </div>
            ))}
          </section>

          <section className="card soft">
            <h2>Journal prompt</h2>
            <p className="prompt">"One thing that went okay today, however small."</p>
            <Link to="/journal" className="button ghost">Write a line</Link>
          </section>

          <section className="card soft support-card">
            <Icon name="heart" size={22} />
            <div>
              <b>Talk to a counsellor</b>
              <p className="muted small">
                {me.session?.status === "scheduled" ? `Your session: ${me.session.next_session?.replace("T", " at ")}` :
                  me.session?.status === "waiting" ? "Request sent. The counselling team will reach out." :
                    "Free, on campus. Request a session in one tap."}
              </p>
            </div>
            <Link to="/support" className="button ghost small">Open</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
