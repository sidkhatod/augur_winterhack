import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { api, post, type CheckInRow, type Me, type Resource } from "../api";
import CrisisCard from "../components/CrisisCard";
import { MicButton } from "../components/voice";
import { Icon, Logo, Mascot, greeting, save, store, todayKey } from "../ui/kit";
import Consent from "./Consent";
import Chat from "./Chat";
import Home from "./Home";
import { Explore, Player } from "./Explore";
import Games from "./Games";
import { Campus, Journal, Support } from "./More";
import MyWeek from "./MyWeek";
import Settings from "./Settings";

const NAV = [
  { to: "/home", icon: "home", label: "Home" },
  { to: "/talk", icon: "chat", label: "Talk to Augur" },
  { to: "/explore", icon: "compass", label: "Explore" },
  { to: "/games", icon: "game", label: "Calm games" },
  { to: "/campus", icon: "map", label: "Around campus" },
  { to: "/journal", icon: "book", label: "Journal" },
  { to: "/support", icon: "heart", label: "Get support" },
  { to: "/journey", icon: "spark", label: "My journey" },
];
const MOBILE = ["/home", "/talk", "/explore", "/campus", "/me"];

export default function StudentApp({ signOut }: { signOut: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [checkin, setCheckin] = useState(false);
  useEffect(() => {
    api<Me>("/me").then(setMe).catch((e) => setError(String(e.message ?? e)));
  }, []);
  useEffect(() => {
    if (!me?.consent) return;
    if (store<string>("augur.checkin", "") === todayKey()) return;
    // first visit of the day: ask, unless they already checked in from another device
    api<{ checkins: CheckInRow[] }>("/checkins?days=1")
      .then((r) => { if (!r.checkins?.some((c) => c.date === todayKey())) setCheckin(true); else save("augur.checkin", todayKey()); })
      .catch(() => setCheckin(true));
  }, [me?.consent]);

  if (error) return <div className="center-screen"><p className="error">Could not reach Augur: {error}</p></div>;
  if (!me) return <div className="center-screen"><Mascot size={84} /><p className="muted">Getting things ready…</p></div>;
  if (!me.consent) return <Consent name={me.name} onDone={setMe} onDecline={signOut} />;

  return (
    <div className="s-app">
      <aside className="s-side">
        <Logo />
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to}><Icon name={n.icon} /> {n.label}</NavLink>
          ))}
        </nav>
        <div className="s-side-foot">
          <NavLink to="/me"><Icon name="settings" /> Privacy & settings</NavLink>
          <button className="linkish" onClick={signOut}><Icon name="logout" /> Sign out</button>
        </div>
      </aside>
      <div className="s-main">
        <header className="s-top">
          <div>
            <div className="s-hello">{greeting()}, {me.name}</div>
            <div className="muted small">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</div>
          </div>
          <div className="row">
            <button className="ghost" onClick={() => setCheckin(true)}><Icon name="spark" size={16} /> Check in</button>
            <NavLink to="/support" className="crisis-pill">Crisis help</NavLink>
          </div>
        </header>
        <Routes>
          <Route path="/home" element={<Home me={me} />} />
          <Route path="/talk" element={<div className="page"><Chat name={me.name} /></div>} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/explore/:id" element={<Player />} />
          <Route path="/games" element={<Games />} />
          <Route path="/campus" element={<Campus />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/support" element={<Support me={me} onChange={setMe} />} />
          <Route path="/journey" element={<Journey />} />
          <Route path="/me" element={<div className="page narrow"><Settings me={me} onChange={setMe} /></div>} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </div>
      <nav className="s-bottom">
        {MOBILE.map((to) => {
          const n = NAV.find((x) => x.to === to) ?? { to: "/me", icon: "user", label: "Me" };
          return <NavLink key={to} to={to}><Icon name={n.icon} /><span>{n.label.split(" ")[0]}</span></NavLink>;
        })}
      </nav>
      {checkin && <DailyCheckin name={me.name} onClose={() => { save("augur.checkin", todayKey()); setCheckin(false); }} />}
    </div>
  );
}

function Journey() {
  const [show, setShow] = useState(false);
  return (
    <div className="page narrow">
      <h1>My journey</h1>
      {!show ? (
        <div className="card soft">
          <p>Your check-ins over the last weeks, in one place. Some people find this helpful; some days it can feel
            heavy to look at. It's here whenever you want it.</p>
          <button className="primary" onClick={() => setShow(true)}>Show my trends</button>
        </div>
      ) : <MyWeek />}
    </div>
  );
}

// ---------------- daily check-in popup ----------------

const MOODS = [
  { v: 2, label: "Rough", face: "M44 74 Q60 62 76 74" },
  { v: 4, label: "Low", face: "M46 72 Q60 66 74 72" },
  { v: 6, label: "Okay", face: "M46 70 L74 70" },
  { v: 8, label: "Good", face: "M46 68 Q60 76 74 68" },
  { v: 10, label: "Great", face: "M44 66 Q60 82 76 66" },
];
const TINTS = ["#ffd6d6", "#ffe3c9", "#f3ecc8", "#d7f0df", "#cfe8ff"];
const SOCIAL = ["Not really", "A little", "Some", "Plenty"];

function Face({ path, tint }: { path: string; tint: string }) {
  return (
    <svg viewBox="0 0 120 120" width="54" height="54" aria-hidden>
      <circle cx="60" cy="60" r="50" fill={tint} />
      <circle cx="46" cy="52" r="5" fill="#2b2540" /><circle cx="74" cy="52" r="5" fill="#2b2540" />
      <path d={path} fill="none" stroke="#2b2540" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

type Result = { crisis: null | { message: string; resources: Resource[] } };

function DailyCheckin({ name, onClose }: { name: string; onClose: () => void }) {
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [mood, setMood] = useState<number | null>(null);
  const [sleep, setSleep] = useState(7);
  const [stress, setStress] = useState(5);
  const [social, setSocial] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await post<Result>("/checkins", {
        mood: mood ?? 6, sleep_hours: sleep, stress, social_contact: social ?? 2, journal: note.trim() || undefined,
      }));
      setStep(4);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" role="dialog" aria-modal>
      <div className="modal">
        <button className="modal-x" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        {step < 4 && <div className="dots">{[0, 1, 2, 3].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}</div>}
        {step === 0 && (
          <>
            <Mascot size={70} mood="listening" />
            <h2>Hi {name}, how are you, really?</h2>
            <div className="faces">
              {MOODS.map((m, i) => (
                <button key={m.v} className={`face ${mood === m.v ? "sel" : ""}`} onClick={() => { setMood(m.v); setStep(1); }}>
                  <Face path={m.face} tint={TINTS[i]} /><span>{m.label}</span>
                </button>
              ))}
            </div>
            <button className="linkish small" onClick={onClose}>Skip for today</button>
          </>
        )}
        {step === 1 && (
          <>
            <h2>How did you sleep?</h2>
            <div className="big-number">{sleep}<span> hours</span></div>
            <input type="range" min={0} max={12} step={0.5} value={sleep} onChange={(e) => setSleep(+e.target.value)} />
            <h2 className="mt">How stressed do you feel?</h2>
            <input type="range" min={1} max={10} value={stress} onChange={(e) => setStress(+e.target.value)} />
            <div className="range-labels"><span>Calm</span><span>Very stressed</span></div>
            <button className="primary wide" onClick={() => setStep(2)}>Next</button>
          </>
        )}
        {step === 2 && (
          <>
            <h2>Spent time with people today?</h2>
            <div className="chips big">
              {SOCIAL.map((s, i) => (
                <button key={s} className={`chip ${social === i ? "sel" : ""}`} onClick={() => { setSocial(i); setStep(3); }}>{s}</button>
              ))}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h2>Anything on your mind?</h2>
            <p className="muted small">Optional. A line is plenty.</p>
            <div className="note-row">
              <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type or tap the mic…" />
              <MicButton onText={(t) => setNote((p) => (p ? p + " " : "") + t)} />
            </div>
            {error && <p className="error">{error}</p>}
            <button className="primary wide" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Done"}</button>
          </>
        )}
        {step === 4 && result && (
          result.crisis ? (
            <>
              <p>{result.crisis.message}</p>
              <CrisisCard resources={result.crisis.resources} />
              <button className="primary wide" onClick={onClose}>Close</button>
            </>
          ) : (
            <>
              <Mascot size={80} mood="happy" />
              <h2>Thanks for checking in.</h2>
              <p className="muted">{(mood ?? 6) <= 4 ? "Sounds like a heavy day. Want to talk it through, or try something small?" :
                sleep < 6 ? "Short sleep makes everything harder. A wind-down tonight might help." : "Small check-ins add up. Have a gentle day."}</p>
              <div className="row center">
                <button className="primary" onClick={() => { onClose(); nav("/talk"); }}>Talk it through</button>
                <button className="ghost" onClick={() => { onClose(); nav((mood ?? 6) <= 4 ? "/explore/deep-calm" : sleep < 6 ? "/explore/wind-down" : "/home"); }}>
                  {(mood ?? 6) <= 4 ? "Try 3-minute calm" : sleep < 6 ? "Wind-down tonight" : "Go to home"}
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
