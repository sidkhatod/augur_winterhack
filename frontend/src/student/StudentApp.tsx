import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, type CheckInRow, type Me } from "../api";
import { Icon, Logo, Mascot, save, store, todayKey } from "../ui/kit";
import type { MoodKey } from "../ui/moods";
import Onboarding from "./Onboarding";
import Home from "./Home";
import CheckinSheet from "./CheckinSheet";
import { JournalPage } from "./Journal2";
import Insights from "./Insights";
import Talk from "./Talk";
import CrisisSheet from "./Crisis";
import { Community, ShareCounsellor } from "./Support2";
import MePage from "./MePage";
import { Explore, Player } from "./Explore";
import Games from "./Games";
import { Campus } from "./More";

type Ctx = { me: Me; setMe: (m: Me) => void; openCheckin: (m?: MoodKey) => void; openCrisis: () => void; refresh: () => void; rows: CheckInRow[] };
const StudentCtx = createContext<Ctx | null>(null);
export const useStudent = () => useContext(StudentCtx)!;

const NAV = [
  { to: "/home", icon: "home", label: "Home" },
  { to: "/journal", icon: "book", label: "Journal" },
  { to: "/insights", icon: "chart", label: "Insights" },
  { to: "/augur", icon: "chat", label: "Augur" },
  { to: "/community", icon: "users", label: "Community" },
  { to: "/counsellor", icon: "heart", label: "See a counsellor" },
];
const MORE = [
  { to: "/explore", icon: "leaf", label: "Meditate & sleep" },
  { to: "/games", icon: "game", label: "Calm games" },
  { to: "/campus", icon: "map", label: "Around campus" },
];

export default function StudentApp({ signOut }: { signOut: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<CheckInRow[]>([]);
  const [checkin, setCheckin] = useState<{ open: boolean; mood?: MoodKey }>({ open: false });
  const [crisis, setCrisis] = useState(false);
  const loc = useLocation();

  const refresh = () => api<{ checkins: CheckInRow[] }>("/checkins?days=60").then((r) => setRows(r.checkins ?? [])).catch(() => {});
  useEffect(() => {
    api<Me>("/me").then(setMe).catch((e) => setError(String(e.message ?? e)));
  }, []);
  useEffect(() => {
    if (!me?.consent) return;
    refresh().then(() => undefined);
  }, [me?.consent]);
  useEffect(() => {
    // First open of the day: the check-in sheet, once (flow 2 in the user-flow map).
    if (!me?.consent || store<string>("augur.checkin.prompted", "") === todayKey()) return;
    api<{ checkins: CheckInRow[] }>("/checkins?days=1").then((r) => {
      save("augur.checkin.prompted", todayKey());
      if (!r.checkins?.some((c) => c.date === todayKey())) setCheckin({ open: true });
    }).catch(() => {});
  }, [me?.consent]);

  if (error) return <div className="center-screen"><p className="error">Could not reach Augur: {error}</p></div>;
  if (!me) return <div className="center-screen"><Mascot size={84} /><p className="muted">Getting things ready…</p></div>;
  if (!me.consent) return <Onboarding me={me} onDone={setMe} onDecline={signOut} />;

  const ctx: Ctx = { me, setMe, rows, refresh, openCheckin: (m) => setCheckin({ open: true, mood: m }), openCrisis: () => setCrisis(true) };
  const fullBleed = loc.pathname.startsWith("/augur");
  return (
    <StudentCtx.Provider value={ctx}>
      <div className="s-app v2">
        <aside className="s-side">
          <Logo />
          <button className="primary side-plus" onClick={() => setCheckin({ open: true })}><Icon name="spark" size={16} /> Check in</button>
          <nav>{NAV.map((n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} /> {n.label}</NavLink>)}</nav>
          <div className="side-label">More for you</div>
          <nav>{MORE.map((n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} /> {n.label}</NavLink>)}</nav>
          <div className="s-side-foot">
            <button className="get-help" onClick={() => setCrisis(true)}><Icon name="phone" /> Get help now</button>
            <NavLink to="/me"><Icon name="settings" /> {me.name}</NavLink>
            <button className="linkish" onClick={signOut}><Icon name="logout" /> Sign out</button>
          </div>
        </aside>
        <main className={`s-main ${fullBleed ? "bleed" : ""}`}>
          <Routes>
            <Route path="/home" element={<Home />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="/augur" element={<Talk />} />
            <Route path="/community" element={<Community />} />
            <Route path="/counsellor" element={<ShareCounsellor />} />
            <Route path="/me" element={<MePage />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/explore/:id" element={<Player />} />
            <Route path="/games" element={<Games />} />
            <Route path="/campus" element={<Campus />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </main>
        <nav className="s-bottom v2">
          <NavLink to="/home"><Icon name="home" /><span>Home</span></NavLink>
          <NavLink to="/journal"><Icon name="book" /><span>Journal</span></NavLink>
          <button className="plus" onClick={() => setCheckin({ open: true })} aria-label="Check in">+</button>
          <NavLink to="/insights"><Icon name="chart" /><span>Insights</span></NavLink>
          <NavLink to="/augur"><Icon name="chat" /><span>Augur</span></NavLink>
        </nav>
        {checkin.open && <CheckinSheet initial={checkin.mood} onClose={() => setCheckin({ open: false })} onSaved={() => { refresh(); }} onCrisis={() => { setCheckin({ open: false }); setCrisis(true); }} />}
        {crisis && <CrisisSheet onClose={() => setCrisis(false)} />}
      </div>
    </StudentCtx.Provider>
  );
}
