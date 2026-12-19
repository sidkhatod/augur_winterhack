import { useEffect, useRef, useState } from "react";
import { post } from "../api";

// Browser speech-to-text (Chrome/Edge). Audio never leaves the browser for Augur's servers.
type Rec = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
  start: () => void; stop: () => void;
};
const RecCtor = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec })
  .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;

export function MicButton({ onText, lang = "en-IN" }: { onText: (t: string) => void; lang?: string }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => { rec.current?.stop(); }, []);
  if (!RecCtor) return null;

  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new RecCtor();
    r.lang = lang;
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      const text = Array.from(e.results).map((res) => res[0].transcript).join(" ").trim();
      if (text) onText(text);
    };
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    setOn(true);
    r.start();
  };
  return (
    <button type="button" className={`icon ${on ? "rec" : ""}`} onClick={toggle}
      title={on ? "Stop listening" : "Speak instead of typing"} aria-label="Voice input">
      {on ? "■" : "🎙"}
    </button>
  );
}

export function SpeakButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  const play = async () => {
    if (state === "playing") { audio.current?.pause(); setState("idle"); return; }
    setState("loading");
    try {
      const r = await post<{ audio_base64: string }>("/speak", { text: text.slice(0, 1500) });
      const a = new Audio(`data:audio/mp3;base64,${r.audio_base64}`);
      audio.current = a;
      a.onended = () => setState("idle");
      await a.play();
      setState("playing");
    } catch {
      setState("idle");
    }
  };
  return (
    <button type="button" className="icon small" onClick={play} aria-label="Read aloud"
      title={state === "playing" ? "Stop" : "Read aloud"}>
      {state === "loading" ? "…" : state === "playing" ? "■" : "🔊"}
    </button>
  );
}
