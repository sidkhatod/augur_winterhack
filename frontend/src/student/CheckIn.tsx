import { useState } from "react";
import { Link } from "react-router-dom";
import { post, type Resource } from "../api";
import CrisisCard from "../components/CrisisCard";

type Result = { checkin: Record<string, unknown>; crisis: null | { message: string; resources: Resource[] } };

const SOCIAL = ["None", "A little", "Some", "Plenty"];
const moodFace = (m: number) => (m <= 2 ? "😞" : m <= 4 ? "🙁" : m <= 6 ? "😐" : m <= 8 ? "🙂" : "😄");

export default function CheckIn({ name }: { name: string }) {
  const [mood, setMood] = useState(6);
  const [sleep, setSleep] = useState(7);
  const [stress, setStress] = useState(5);
  const [social, setSocial] = useState(2);
  const [journal, setJournal] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await post<Result>("/checkins", {
        mood, sleep_hours: sleep, stress, social_contact: social, journal: journal.trim() || undefined,
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <section className="card">
        {result.crisis ? (
          <>
            <p>{result.crisis.message}</p>
            <CrisisCard resources={result.crisis.resources} />
          </>
        ) : (
          <>
            <h1>Logged. Thanks, {name}.</h1>
            <p className="muted">Small check-ins add up; they help Augur notice when things get harder.</p>
          </>
        )}
        <div className="row">
          <Link className="button primary" to="/chat">Talk it through</Link>
          <Link className="button" to="/week">See my week</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="card">
      <h1>How are you today?</h1>
      <div className="slider">
        <label>Mood <span className="value">{moodFace(mood)} {mood}/10</span></label>
        <input type="range" min={1} max={10} value={mood} onChange={(e) => setMood(+e.target.value)} />
      </div>
      <div className="slider">
        <label>Sleep last night <span className="value">{sleep} h</span></label>
        <input type="range" min={0} max={12} step={0.5} value={sleep} onChange={(e) => setSleep(+e.target.value)} />
      </div>
      <div className="slider">
        <label>Stress <span className="value">{stress}/10</span></label>
        <input type="range" min={1} max={10} value={stress} onChange={(e) => setStress(+e.target.value)} />
      </div>
      <div className="slider">
        <label>Time with people today</label>
        <div className="seg">
          {SOCIAL.map((s, i) => (
            <button key={s} className={social === i ? "on" : ""} onClick={() => setSocial(i)}>{s}</button>
          ))}
        </div>
      </div>
      <label className="field">
        Anything on your mind? <span className="muted">(optional)</span>
        <textarea rows={3} maxLength={2000} value={journal} onChange={(e) => setJournal(e.target.value)}
          placeholder="A line or two is enough. English, Hindi or Hinglish." />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Save check-in"}</button>
    </section>
  );
}
