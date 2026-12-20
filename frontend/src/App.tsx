import { useEffect, useState } from "react";
import { Authenticator, useAuthenticator } from "@aws-amplify/ui-react";
import { myGroups } from "./api";
import { MOCK, mockRole } from "./mock";
import StudentApp from "./student/StudentApp";
import CounsellorApp from "./counsellor/CounsellorApp";
import { Logo, Mascot } from "./ui/kit";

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
  return groups.includes("counsellors") ? <CounsellorApp signOut={signOut} /> : <StudentApp signOut={signOut} />;
}

function Landing({ children }: { children: React.ReactNode }) {
  return (
    <div className="landing">
      <div className="landing-art">
        <Logo />
        <div className="blobs" aria-hidden>
          <span className="b1" /><span className="b2" /><span className="b3" /><span className="b4" />
          <div className="landing-mascot"><Mascot size={190} mood="happy" /></div>
        </div>
        <h1>Gentle support for your mind, <em>at your pace.</em></h1>
        <p>A companion for college life: check in, talk it through, learn small skills that help, and reach your campus counsellor
          early when you need one.</p>
        <div className="landing-points">
          <span>English · हिन्दी · Hinglish</span><span>Private by design</span><span>Real counsellors, not just a bot</span>
        </div>
      </div>
      <div className="landing-form">{children}</div>
    </div>
  );
}

function AuthForm({ formFields }: { formFields: Record<string, unknown> }) {
  return (
    <Authenticator
      formFields={formFields}
      components={{
        Header: () => <div className="auth-header"><h2>Welcome to Augur</h2><p className="muted">Sign in, or create an account with your college email.</p></div>,
        Footer: () => <p className="auth-foot">Augur is a support tool, not a medical service. Emergency: <b>112</b> · Tele-MANAS <b>14416</b></p>,
      }}
    />
  );
}

function Gate({ formFields }: { formFields: Record<string, unknown> }) {
  const { authStatus } = useAuthenticator((c) => [c.authStatus]);
  if (authStatus === "configuring") return <div className="center-screen"><Mascot size={84} /></div>;
  if (authStatus === "authenticated") return <Shell />;
  return <Landing><AuthForm formFields={formFields} /></Landing>;
}

export default function App({ formFields }: { formFields: Record<string, unknown> }) {
  if (MOCK && mockRole() === "landing") return <Landing><AuthForm formFields={formFields} /></Landing>;
  if (MOCK) return <ShellView user="mock" signOut={() => {}} />;
  return <Gate formFields={formFields} />;
}
