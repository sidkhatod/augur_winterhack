import { useState } from "react";
import { api, post, put, type Me } from "../api";
import { Icon } from "../ui/kit";
import Settings from "./Settings";
import { useStudent } from "./StudentApp";

const ADJ = ["Quiet", "Gentle", "Bright", "Calm", "Brave", "Kind", "Steady", "Soft", "Warm", "Clever", "Patient", "Hopeful"];
const ANI = ["Falcon", "Otter", "Maple", "Heron", "Panda", "Sparrow", "Koala", "Robin", "Lynx", "Willow", "Dolphin", "Finch"];
const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

export default function MePage() {
  const { me, setMe } = useStudent();
  const [enabled, setEnabled] = useState(!!me.reminder?.enabled);
  const [time, setTime] = useState(me.reminder?.time ?? "21:30");
  const [email, setEmail] = useState(me.email ?? "");
  const [note, setNote] = useState("");
  const reload = async () => setMe(await api<Me>("/me"));
  const saveReminder = async (on = enabled) => {
    const r = await put<{ email: string }>("/me/reminder", { enabled: on, time, ...(email ? { email } : {}) });
    setNote(on ? `Reminders on: every day at ${time}, to ${r.email}.` : "Reminders off.");
    await reload();
  };
  const test = async () => {
    const r = await post<{ sent: boolean; email: string }>("/me/reminder/test", {});
    setNote(r.sent ? `Test email sent to ${r.email}. Check your inbox (and spam).` :
      "Couldn't send yet. The address may still need a one-time verification click (AWS sends that email).");
  };
  const times = Array.from({ length: 36 }, (_, i) => { const h = 6 + Math.floor(i / 2); return `${String(h % 24).padStart(2, "0")}:${i % 2 ? "30" : "00"}`; });
  return (
    <div className="page narrow">
      <h1>You</h1>
      <section className="card">
        <div className="onb-card alias flat">
          <div className="alias-ic"><Icon name="user" /></div>
          <div className="grow"><div className="eyebrow">Your alias</div><div className="alias-name">{me.name}</div></div>
          <button className="ghost small" onClick={async () => { await put("/me/alias", { alias: `${pick(ADJ)} ${pick(ANI)}` }); await reload(); }}>New alias</button>
        </div>
      </section>
      <section className="card">
        <h2>Daily check-in reminder</h2>
        <label className="tgl"><span><b>Email me a gentle reminder</b><br /><span className="muted small">Only if I haven't checked in that day. No health details in the email.</span></span>
          <input type="checkbox" checked={enabled} onChange={(e) => { setEnabled(e.target.checked); saveReminder(e.target.checked); }} /></label>
        <div className="row wrap">
          <label className="small">Time <select value={time} onChange={(e) => setTime(e.target.value)}>{times.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="small grow">Email <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.ac.in" /></label>
        </div>
        <div className="row"><button className="primary small" onClick={() => saveReminder()}>Save</button><button className="ghost small" onClick={test}>Send a test email</button></div>
        {note && <p className="notice small">{note}</p>}
      </section>
      <Settings me={me} onChange={setMe} />
    </div>
  );
}
