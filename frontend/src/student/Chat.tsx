import { useEffect, useRef, useState } from "react";
import { api, post, type ChatReply, type Message } from "../api";
import CrisisCard from "../components/CrisisCard";
import { MicButton, SpeakButton } from "../components/voice";
import { Mascot } from "../ui/kit";

export default function Chat({ name }: { name: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<{ messages: Message[] }>("/chat/history").then((r) => setMessages(r.messages)).catch(() => {});
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });  // braces: newer browsers return a Promise here
  }, [messages, busy]);

  const send = async (preset?: string) => {
    const msg = (preset ?? text).trim();
    if (!msg || busy) return;
    setText("");
    setError("");
    setMessages((m) => [...m, { role: "user", text: msg }]);
    setBusy(true);
    try {
      const r = await post<ChatReply>("/chat", { message: msg });
      setMessages((m) => [...m, { role: "assistant", text: r.reply, crisis: r.crisis, resources: r.crisis_resources }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="chat">
      <div className="messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <Mascot size={96} mood="listening" />
            <div className="bubble assistant">
              Hi {name}. I'm here to listen, and I can share a few ways of coping if you'd like. What's on your mind?
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i}>
            <div className={`bubble ${m.role}`}>
              {m.text}
              {m.role === "assistant" && <div className="bubble-tools"><SpeakButton text={m.text} /></div>}
            </div>
            {m.crisis && <CrisisCard resources={m.resources} />}
          </div>
        ))}
        {busy && <div className="bubble assistant typing"><span /><span /><span /></div>}
        <div ref={end} />
      </div>
      {messages.length < 2 && !busy && (
        <div className="chips suggest">
          {["I just want to vent", "Exams are stressing me out", "I can't sleep", "Feeling lonely in the hostel", "Help me try something small"].map((c) =>
            <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={1} value={text} maxLength={2000} placeholder="Type a message…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <MicButton onText={(t) => setText((prev) => (prev ? prev + " " : "") + t)} />
        <button className="primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </section>
  );
}
