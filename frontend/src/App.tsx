import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { Authenticator, useAuthenticator } from "@aws-amplify/ui-react";
import { api, myGroups, type Me } from "./api";
import { MOCK } from "./mock";
import Consent from "./student/Consent";
import CheckIn from "./student/CheckIn";
import Chat from "./student/Chat";
import MyWeek from "./student/MyWeek";
import Settings from "./student/Settings";
import Queue from "./counsellor/Queue";
import StudentView from "./counsellor/StudentView";
import Analytics from "./counsellor/Analytics";

function Brand() {
  return (
    <div className="brand">
      <svg className="brand-mark" width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" />
      </svg>
      Augur
    </div>
  );
}

function StudentApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Me>("/me").then(setMe).catch((e) => setError(String(e.message ?? e)));
  }, []);
  if (error) return <p className="error">Could not reach Augur: {error}</p>;
  if (!me) return <p className="muted center">Loading…</p>;
  if (!me.consent) return <Consent name={me.name} onDone={setMe} />;
  return (
    <>
      <nav className="tabs">
        <NavLink to="/checkin">Check-in</NavLink>
        <NavLink to="/chat">Talk</NavLink>
        <NavLink to="/week">My week</NavLink>
        <NavLink to="/settings">Privacy</NavLink>
      </nav>
      <Routes>
        <Route path="/checkin" element={<CheckIn name={me.name} />} />
        <Route path="/chat" element={<Chat name={me.name} />} />
        <Route path="/week" element={<MyWeek />} />
        <Route path="/settings" element={<Settings me={me} onChange={setMe} />} />
        <Route path="*" element={<Navigate to="/checkin" replace />} />
      </Routes>
    </>
  );
}

function CounsellorApp() {
  return (
    <>
    <nav className="tabs narrow">
      <NavLink to="/queue">Queue</NavLink>
      <NavLink to="/analytics">Campus</NavLink>
    </nav>
    <Routes>
      <Route path="/analytics" element={<Analytics />} />
      <Route path="/queue" element={<Queue />} />
      <Route path="/students/:id" element={<StudentView />} />
      <Route path="*" element={<Navigate to="/queue" replace />} />
    </Routes>
    </>
  );
}

function Shell() {
  const { user, signOut } = useAuthenticator((c) => [c.user]);
  return <ShellView user={user} signOut={signOut} />;
}

function ShellView({ user, signOut }: { user: unknown; signOut: () => void }) {
  const [groups, setGroups] = useState<string[] | null>(null);
  useEffect(() => {
    myGroups().then(setGroups);
  }, [user]);
  const counsellor = groups?.includes("counsellors");
  return (
    <div className={counsellor ? "app wide" : "app"}>
      <header className="topbar">
        <Brand />
        <div className="topbar-right">
          {counsellor && <span className="pill">Counsellor</span>}
          <button className="link" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main>{groups === null ? <p className="muted center">Loading…</p> : counsellor ? <CounsellorApp /> : <StudentApp />}</main>
      <footer className="footer">
        Augur is a support tool, not a medical service. In an emergency call <b>112</b>. Free 24x7 support:
        Tele-MANAS <b>14416</b>.
      </footer>
    </div>
  );
}

export default function App({ formFields }: { formFields: Record<string, unknown> }) {
  if (MOCK) return <ShellView user="mock" signOut={() => {}} />;
  return (
    <Authenticator
      formFields={formFields}
      components={{ Header: () => <div className="auth-header"><Brand /><p>Check in, talk it through, get support early.</p></div> }}
    >
      <Shell />
    </Authenticator>
  );
}
