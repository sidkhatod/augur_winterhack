import { useState } from "react";
import { Link } from "react-router-dom";
import { api, post, type Me, type Resource } from "../api";
import CrisisCard from "../components/CrisisCard";
import { MicButton } from "../components/voice";
import { EVENTS, JOURNAL_PROMPTS } from "../ui/content";
import { Icon, save, store } from "../ui/kit";

// ---------------- Around campus ----------------
export function Campus() {
  const tags = ["All", ...Array.from(new Set(EVENTS.map((e) => e.tag)))];
  const [tag, setTag] = useState("All");
  const [going, setGoing] = useState<string[]>(() => store("augur.going", []));
  const toggle = (t: string) => {
    const next = going.includes(t) ? going.filter((x) => x !== t) : [...going, t];
    setGoing(next); save("augur.going", next);
  };
  return (
    <div className="page">
      <h1>Around campus</h1>
      <p className="muted">Small plans with other people help most in a low week, especially over the winter break when the hostel empties out. Here's what's on.</p>
      <div className="chips">{tags.map((t) => <button key={t} className={`chip ${tag === t ? "sel" : ""}`} onClick={() => setTag(t)}>{t}</button>)}</div>
      <div className="cards events">
        {EVENTS.filter((e) => tag === "All" || e.tag === tag).map((e) => (
          <div key={e.title} className="event">
            <div className={`event-band t-${e.tag.toLowerCase()}`}><span className="event-tag-light">{e.tag}</span></div>
            <div className="event-body">
              <b>{e.title}</b>
              <div className="muted small"><Icon name="calendar" size={14} /> {e.when}</div>
              <div className="muted small"><Icon name="map" size={14} /> {e.where}</div>
              <p className="small">{e.blurb}</p>
              <button className={going.includes(e.title) ? "primary small" : "ghost small"} onClick={() => toggle(e.title)}>
                {going.includes(e.title) ? <><Icon name="check" size={14} /> I'm going</> : "I'm interested"}
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="muted small">Sample events for the demo. In a real deployment this feed comes from the campus calendar and club pages.</p>
    </div>
  );
}

// ---------------- Journal + worry box ----------------
type JournalResult = { saved: boolean; crisis: boolean; reply?: string; crisis_resources?: Resource[] };

export function Journal() {
  const [i, setI] = useState(() => new Date().getDate() % JOURNAL_PROMPTS.length);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<JournalResult | null>(null);
  const [worries, setWorries] = useState<{ text: string; at: string }[]>(() => store("augur.worries", []));
  const [worry, setWorry] = useState("");

  const submit = async () => {
    setBusy(true);
    try {
      setResult(await post<JournalResult>("/journal", { message: `${JOURNAL_PROMPTS[i]}\n${text.trim()}` }));
      const entries = store<{ at: string; prompt: string; text: string }[]>("augur.journal", []);
      save("augur.journal", [{ at: new Date().toISOString(), prompt: JOURNAL_PROMPTS[i], text: text.trim() }, ...entries].slice(0, 50));
      setText("");
    } finally {
      setBusy(false);
    }
  };
  const park = () => {
    if (!worry.trim()) return;
    const next = [{ text: worry.trim(), at: new Date().toLocaleDateString("en-IN") }, ...worries].slice(0, 30);
    setWorries(next); save("augur.worries", next); setWorry("");
  };
  const release = (k: number) => { const next = worries.filter((_, j) => j !== k); setWorries(next); save("augur.worries", next); };

  return (
    <div className="page">
      <h1>Journal</h1>
      <div className="two-col">
        <section className="card soft">
          <div className="sec-head"><h2>Today's prompt</h2><button className="linkish small" onClick={() => setI((i + 1) % JOURNAL_PROMPTS.length)}>Another prompt</button></div>
          <p className="prompt">{JOURNAL_PROMPTS[i]}</p>
          <div className="note-row">
            <textarea rows={6} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write freely. No one grades this." />
            <MicButton onText={(t) => setText((p) => (p ? p + " " : "") + t)} />
          </div>
          <button className="primary" disabled={busy || !text.trim()} onClick={submit}>{busy ? "Saving…" : "Save entry"}</button>
          {result && !result.crisis && <p className="notice">Saved. Your words stay on this device; Augur only keeps the themes, to notice how you're doing.</p>}
          {result?.crisis && <><p>{result.reply}</p><CrisisCard resources={result.crisis_resources} /></>}
        </section>
        <section className="card soft">
          <h2>Worry box</h2>
          <p className="muted small">Park a worry here so you don't have to carry it all day. Come back to it at a set "worry time", then decide: act on it, or let it go.</p>
          <form className="row" onSubmit={(e) => { e.preventDefault(); park(); }}>
            <input value={worry} onChange={(e) => setWorry(e.target.value)} placeholder="Something on your mind…" maxLength={120} />
            <button className="ghost">Park it</button>
          </form>
          <ul className="worries">
            {worries.map((w, k) => (
              <li key={k}><span>{w.text}<span className="muted small"> · {w.at}</span></span>
                <button className="linkish small" onClick={() => release(k)}>Let go</button></li>
            ))}
            {worries.length === 0 && <li className="muted small">Empty. That's allowed too.</li>}
          </ul>
          <p className="muted small">The worry box stays on this device.</p>
        </section>
      </div>
    </div>
  );
}

// ---------------- Get support ----------------
export function Support({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const [preferred, setPreferred] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const request = async () => {
    setBusy(true);
    try {
      await post("/me/session-request", { preferred, note });
      onChange(await api<Me>("/me"));
    } finally {
      setBusy(false);
    }
  };
  const s = me.session;
  return (
    <div className="page">
      <h1>Get support</h1>
      <div className="two-col">
        <section className="card soft">
          <h2>Talk to a campus counsellor</h2>
          {s ? (
            <div className="status-steps">
              <div className="st on"><Icon name="check" size={16} /> Request sent</div>
              <div className={`st ${s.status !== "waiting" ? "on" : ""}`}><Icon name={s.status !== "waiting" ? "check" : "clock"} size={16} /> Seen by the counselling team</div>
              <div className={`st ${s.status === "scheduled" ? "on" : ""}`}><Icon name={s.status === "scheduled" ? "check" : "calendar"} size={16} />
                {s.status === "scheduled" ? `Session booked: ${s.next_session?.replace("T", " at ")}` : "Session booked"}</div>
            </div>
          ) : (
            <>
              <p className="muted">Free, on campus. You don't need a reason, and you don't need it to be "bad enough".</p>
              <label className="small">When suits you?</label>
              <div className="chips">{["Weekday mornings", "Weekday evenings", "Weekends", "Anytime"].map((p) =>
                <button key={p} className={`chip ${preferred === p ? "sel" : ""}`} onClick={() => setPreferred(p)}>{p}</button>)}</div>
              <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything you'd like them to know first (optional)" />
              <button className="primary" disabled={busy} onClick={request}>{busy ? "Sending…" : "Request a session"}</button>
            </>
          )}
          <p className="muted small">Talking to Augur? You can also just type "I want to talk to a counsellor".</p>
        </section>
        <section className="card crisis-card">
          <h2>If you need someone right now</h2>
          <CrisisCard alerted={false} />
          <p className="small">If you're in immediate danger, call <a href="tel:112"><b>112</b></a>.</p>
          <Link to="/talk" className="button ghost">Or talk to Augur</Link>
        </section>
      </div>
    </div>
  );
}
