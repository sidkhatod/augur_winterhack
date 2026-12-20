import { useState } from "react";
import { api, put, type Me } from "../api";
import { Icon, Mascot } from "../ui/kit";

const ADJ = ["Quiet", "Gentle", "Bright", "Calm", "Brave", "Kind", "Steady", "Soft", "Warm", "Clever", "Patient", "Hopeful"];
const ANI = ["Falcon", "Otter", "Maple", "Heron", "Panda", "Sparrow", "Koala", "Robin", "Lynx", "Willow", "Dolphin", "Finch"];
const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

export default function Onboarding({ me, onDone, onDecline }: { me: Me; onDone: (m: Me) => void; onDecline: () => void }) {
  const [alias, setAlias] = useState(/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(me.name) ? me.name : `${pick(ADJ)} ${pick(ANI)}`);
  const [college, setCollege] = useState("");
  const [counsellorStep, setCounsellorStep] = useState(true);
  const [reminder, setReminder] = useState(true);
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState(false);
  const verified = /\.(ac\.in|edu|edu\.in)$/i.test(college.trim());

  const finish = async () => {
    setBusy(true);
    try {
      await put("/me/alias", { alias });
      await put("/me/consent", { trend_analysis: true, counsellor_flags: counsellorStep, counsellor_excerpts: false, model_improvement: false });
      if (reminder) await put("/me/reminder", { enabled: true, time: "21:30" }).catch(() => {});
      onDone(await api<Me>("/me"));
    } finally {
      setBusy(false);
    }
  };

  if (declined) {
    return (
      <div className="center-screen">
        <div className="onb">
          <Mascot size={80} />
          <h1>That's okay.</h1>
          <p className="muted">Augur needs these basics to work. If you need someone now, Tele-MANAS is free and open 24x7:
            {" "}<a href="tel:14416"><b>14416</b></a>. You can come back any time.</p>
          <div className="row center"><button className="ghost" onClick={() => setDeclined(false)}>Go back</button><button className="linkish" onClick={onDecline}>Sign out</button></div>
        </div>
      </div>
    );
  }
  return (
    <div className="center-screen onb-bg">
      <div className="onb">
        <div className="dots"><span className="on" /><span className="on" /><span /></div>
        <h1 className="onb-title">Be yourself here.<br />Nobody will know it's you.</h1>
        <p className="muted">Augur gives you a random name. You can change it any time.</p>

        <div className="onb-card alias">
          <div className="alias-ic"><Icon name="user" /></div>
          <div className="grow"><div className="eyebrow">Your alias</div><div className="alias-name">{alias}</div></div>
          <button className="round" onClick={() => setAlias(`${pick(ADJ)} ${pick(ANI)}`)} aria-label="New alias"><Icon name="spark" /></button>
        </div>

        <div className="onb-card">
          <b>Verify you're a student</b> <span className="muted small">(optional)</span>
          <input value={college} onChange={(e) => setCollege(e.target.value)} placeholder="you@college.ac.in" />
          <p className="muted small">{verified ? "✓ College domain recognised. You'll get a verified badge in Community." : "We only check the college domain. Nothing else is kept."}</p>
        </div>

        <div className="onb-card">
          <b>Your privacy, your call</b>
          <label className="tgl"><span><b>Your journal stays on this phone</b><br /><span className="muted small">Your written notes are kept on your device. Augur's servers keep only your check-in answers and the themes, so it can notice changes.</span></span><input type="checkbox" checked readOnly /></label>
          <label className="tgl"><span><b>Let a counsellor step in if things get hard</b><br /><span className="muted small">If a lasting pattern looks worrying, your campus counselling team sees your alias and which signs showed up. Never your messages.</span></span><input type="checkbox" checked={counsellorStep} onChange={(e) => setCounsellorStep(e.target.checked)} /></label>
          <label className="tgl"><span><b>Daily check-in reminder</b><br /><span className="muted small">A gentle email every day at 9:30 PM.</span></span><input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} /></label>
        </div>

        <p className="fine">By continuing you accept Augur's Terms and Privacy Notice. Augur is an AI companion, not a therapist, and does not diagnose.
          Your check-ins are stored encrypted in India (AWS Mumbai); chat messages are processed by an AI model provider to reply to you.
          Counsellors never see your messages. If you might be in danger, the counselling team is alerted so a person can help.
          You can change these choices or delete everything at any time. Emergency: 112.</p>
        <button className="primary big wide" onClick={finish} disabled={busy}>{busy ? "Setting up…" : "Continue"}</button>
        <button className="linkish small" onClick={() => setDeclined(true)}>I don't accept</button>
      </div>
    </div>
  );
}
