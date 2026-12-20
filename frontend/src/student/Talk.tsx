import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, post, type Message } from "../api";
import { MicButton, SpeakButton } from "../components/voice";
import { Icon, Mascot } from "../ui/kit";
import { useStudent } from "./StudentApp";

type Reply = { reply: string; crisis: boolean; risk_level: number; crisis_resources: unknown[]; senses?: string[];
  technique?: { id: string; title: string; minutes: number } | null };
type Msg = Message & { senses?: string[]; technique?: Reply["technique"] };

const BREATHING = ["slow-breathing", "grounding-54321", "progressive-muscle-relaxation"];

export default function Talk() {
  const { me, openCrisis } = useStudent();
  const nav = useNavigate();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<{ messages: Msg[] }>("/chat/history").then((r) => setMessages(r.messages)).catch(() => {});
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const send = async (preset?: string) => {
    const msg = (preset ?? text).trim();
    if (!msg || busy) return;
    setText("");
    setError("");
    setMessages((m) => [...m, { role: "user", text: msg }]);
    setBusy(true);
    try {
      const r = await post<Reply>("/chat", { message: msg });
      setMessages((m) => {
        const copy = [...m];
        if (r.senses?.length) copy[copy.length - 1] = { ...copy[copy.length - 1], senses: r.senses };
        return [...copy, { role: "assistant", text: r.reply, crisis: r.crisis, technique: r.technique }];
      });
      if (r.crisis) openCrisis();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const h = new Date().getHours();
  const opener = h >= 23 || h < 5 ? `Hey ${me.name}. It's pretty late. How's your night going?` :
    `Hi ${me.name}. I'm here to listen, or to help you think something through. What's on your mind?`;

  return (
    <section className="talk">
      <header className="talk-head">
        <div className="avatar"><Mascot size={40} mood="listening" /></div>
        <div className="grow"><b>Augur</b><div className="muted small"><Icon name="check" size={12} /> Private · counsellors never see your messages</div></div>
        <button className="gethelp" onClick={openCrisis}><Icon name="phone" size={16} /> Get help</button>
      </header>
      <div className="talk-body">
        <div className="day-sep">Today · {new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</div>
        {messages.length === 0 && <div className="msg a">{opener}</div>}
        {messages.map((m, i) => (
          <div key={i} className="msg-wrap">
            <div className={`msg ${m.role === "user" ? "u" : "a"} ${m.crisis ? "crisis" : ""}`}>
              {m.text}
              {m.role === "assistant" && <div className="bubble-tools"><SpeakButton text={m.text} /></div>}
            </div>
            {m.role === "user" && m.senses?.length ? <div className="senses"><Icon name="spark" size={12} /> Augur senses: {m.senses.join(", ")}</div> : null}
            {m.technique && (
              <div className="tech-card">
                <div className="t-ic sky"><Icon name="wind" /></div>
                <div className="grow"><b>{m.technique.title}</b><div className="muted small">{m.technique.minutes} min · a skill to try together</div></div>
                <button className="primary small" onClick={() => (BREATHING.includes(m.technique!.id) ? nav("/explore/deep-calm") : send(`Let's start the ${m.technique!.title.toLowerCase()}`))}>Start</button>
              </div>
            )}
            {m.crisis && <button className="crisis-link" onClick={openCrisis}><Icon name="heart" size={14} /> Open crisis support</button>}
          </div>
        ))}
        {busy && <div className="msg a typing"><span /><span /><span /></div>}
        <div ref={end} />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="quick">
        {(messages.length < 2 ? ["I just want to vent", "Exams are stressing me out", "I can't sleep"] : ["Just keep talking", "Sleep tips"]).map((q) =>
          <button key={q} className="chip" onClick={() => send(q === "Just keep talking" ? "I'd just like to keep talking for now" : q === "Sleep tips" ? "Can you give me some sleep tips?" : q)}>{q}</button>)}
        <button className="chip" onClick={() => nav("/counsellor")}>Talk to a person</button>
      </div>
      <form className="talk-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <MicButton onText={(t) => setText((p) => (p ? p + " " : "") + t)} />
        <input value={text} maxLength={2000} placeholder="Type how you feel…" onChange={(e) => setText(e.target.value)} />
        <button className="send" disabled={busy || !text.trim()} aria-label="Send"><Icon name="arrow" /></button>
      </form>
    </section>
  );
}
