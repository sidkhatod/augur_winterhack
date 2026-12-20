import { useEffect, useState } from "react";
import { Authenticator, useAuthenticator } from "@aws-amplify/ui-react";
import { myGroups } from "./api";
import { MOCK, mockRole } from "./mock";
import StudentApp from "./student/StudentApp";
import Workspace from "./counsellor/Workspace";
import { Icon, Logo, Mascot, TwoPeople } from "./ui/kit";
import { MoodPicker } from "./ui/moods";

function Shell() {
  const { user, signOut } = useAuthenticator((c) => [c.user]);
  return <ShellView user={user} signOut={signOut} />;
}

function ShellView({ user, signOut }: { user: unknown; signOut: () => void }) {
  const [groups, setGroups] = useState<string[] | null>(null);
  useEffect(() => {
    myGroups().then(setGroups);
  }, [user]);
  if (groups === null) return <div className="center-screen"><Mascot size={84} /><p className="muted">Loading…</p></div>;
  return groups.includes("counsellors") ? <Workspace signOut={signOut} /> : <StudentApp signOut={signOut} />;
}

function Landing({ children, onStart }: { children: React.ReactNode; onStart?: () => void }) {
  return (
    <div className="landing">
      <div className="landing-art">
        <Logo />
        <div className="eyebrow">Predict · Prevent · Prosper</div>
        <h1 className="welcome-h">Augur</h1>
        <p className="welcome-sub">Get through the hardest season of college</p>
        <TwoPeople width={200} />
        <div className="landing-points"><span>Anonymous</span><span>Free</span><span>Secure</span><span>24/7</span></div>
        <div className="welcome-card">
          <b>How are you today?</b>
          <MoodPicker onPick={() => onStart?.()} size={44} />
        </div>
        <p className="welcome-quote">Endsems, short grey days, and a hostel that empties out over the winter break. December is when students
          quietly struggle most. Augur checks in, talks it through, and gets you to a real counsellor early.</p>
        <div className="row wrap">
          <button className="primary big" onClick={onStart}><Icon name="chat" size={18} /> Talk to Augur</button>
          <button className="ghost big" onClick={onStart}><Icon name="users" size={18} /> Join Community <span className="muted small">(anonymous)</span></button>
        </div>
        <p className="muted small"><Icon name="check" size={12} /> No name or phone number needed. You'll get an anonymous alias.</p>
      </div>
      <div className="landing-form">{children}</div>
    </div>
  );
}

function AuthForm({ formFields, signUp = false }: { formFields: Record<string, unknown>; signUp?: boolean }) {
  return (
    <Authenticator
      key={signUp ? "up" : "in"}
      initialState={signUp ? "signUp" : "signIn"}
      formFields={formFields}
      components={{
        Header: () => <div className="auth-header"><h2>Get started</h2><p className="muted">Sign in, or create an account. Your email is never shown to anyone.</p></div>,
        Footer: () => <p className="auth-foot">Augur is a support tool, not a medical service. Emergency: <b>112</b> · Tele-MANAS <b>14416</b></p>,
      }}
    />
  );
}

function Gate({ formFields }: { formFields: Record<string, unknown> }) {
  const { authStatus } = useAuthenticator((c) => [c.authStatus]);
  const [signUp, setSignUp] = useState(false);
  if (authStatus === "configuring") return <div className="center-screen"><Mascot size={84} /></div>;
  if (authStatus === "authenticated") return <Shell />;
  return <Landing onStart={() => setSignUp(true)}><AuthForm formFields={formFields} signUp={signUp} /></Landing>;
}

export default function App({ formFields }: { formFields: Record<string, unknown> }) {
  if (MOCK && mockRole() === "landing") return <Landing><AuthForm formFields={formFields} /></Landing>;
  if (MOCK) return <ShellView user="mock" signOut={() => {}} />;
  return <Gate formFields={formFields} />;
}
