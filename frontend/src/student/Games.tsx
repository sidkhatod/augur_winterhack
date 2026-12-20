import { useEffect, useMemo, useState } from "react";
import { post } from "../api";
import { Icon } from "../ui/kit";

export default function Games() {
  const [game, setGame] = useState<"bubbles" | "match" | null>(null);
  return (
    <div className="page">
      <h1>Calm games</h1>
      <p className="muted">No scores to chase, no timers. Just something gentle for your hands while your mind settles.</p>
      {!game && (
        <div className="cards two">
          <button className="session tint-sky game-card" onClick={() => setGame("bubbles")}>
            <div className="bubbles-preview">{[0, 1, 2, 3, 4].map((i) => <span key={i} />)}</div>
            <b>Worry bubbles</b><p className="muted small">Write down what's bothering you, then watch it float off and pop it.</p>
          </button>
          <button className="session tint-mint game-card" onClick={() => setGame("match")}>
            <div className="match-preview">{[0, 1, 2, 3].map((i) => <span key={i} />)}</div>
            <b>Quiet match</b><p className="muted small">Turn over soft cards and find the pairs. Slow is fine.</p>
          </button>
        </div>
      )}
      {game && <button className="linkish" onClick={() => setGame(null)}><Icon name="back" size={16} /> All games</button>}
      {game === "bubbles" && <WorryBubbles />}
      {game === "match" && <QuietMatch />}
    </div>
  );
}

type Bubble = { id: number; text: string; x: number; size: number; hue: number; popped: boolean };

function WorryBubbles() {
  const [text, setText] = useState("");
  const [bubbles, setBubbles] = useState<Bubble[]>(() =>
    ["deadlines", "that viva", "what they think", "placements"].map((t, i) => ({ id: i, text: t, x: 10 + i * 22, size: 90 + (i % 2) * 20, hue: 250 + i * 25, popped: false })));
  const [popped, setPopped] = useState(0);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    setBubbles((b) => [...b, { id: Date.now(), text: t.slice(0, 40), x: 8 + Math.random() * 70, size: 90 + Math.random() * 40, hue: 200 + Math.random() * 140, popped: false }]);
    setText("");
  };
  const pop = (id: number) => {
    setBubbles((b) => b.map((x) => (x.id === id ? { ...x, popped: true } : x)));
    setPopped((p) => p + 1);
    setTimeout(() => setBubbles((b) => b.filter((x) => x.id !== id)), 450);
  };
  useEffect(() => {
    if (popped === 5) post("/me/exercise", { technique: "Worry bubbles game", completed: true }).catch(() => {});
  }, [popped]);
  return (
    <div className="game-wrap">
      <form className="row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="What's bothering you? (stays on this device)" maxLength={60} />
        <button className="primary">Let it float</button>
      </form>
      <div className="bubble-sky">
        {bubbles.map((b, i) => (
          <button key={b.id} className={`worry ${b.popped ? "pop" : ""}`} onClick={() => pop(b.id)}
            style={{ left: `${b.x}%`, width: b.size, height: b.size, animationDelay: `${-i * 2.3}s`,
              background: `radial-gradient(circle at 30% 30%, #fff, hsla(${b.hue},80%,80%,.75))` }}>
            {b.text}
          </button>
        ))}
        {bubbles.length === 0 && <div className="sky-empty">All popped. They may come back, and that's okay. You can always let them go again.</div>}
      </div>
      <p className="muted small center">Popped {popped}. Tap a bubble to let it go.</p>
    </div>
  );
}

const SHAPES = ["◆", "●", "▲", "■", "✦", "⬟"];
const COLORS = ["#b9a7ff", "#ffb7a1", "#8fd3b5", "#9cc9ff", "#ffd27f", "#f5a3c7"];

function QuietMatch() {
  const deck = useMemo(() => {
    const cards = [...Array(6).keys()].flatMap((k) => [k, k]);
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return cards;
  }, []);
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<number[]>([]);
  const flip = (i: number) => {
    if (open.includes(i) || found.includes(deck[i]) || open.length === 2) return;
    const next = [...open, i];
    setOpen(next);
    if (next.length === 2) {
      setTimeout(() => {
        if (deck[next[0]] === deck[next[1]]) setFound((f) => [...f, deck[next[0]]]);
        setOpen([]);
      }, 700);
    }
  };
  const won = found.length === 6;
  useEffect(() => { if (won) post("/me/exercise", { technique: "Quiet match game", completed: true }).catch(() => {}); }, [won]);
  return (
    <div className="game-wrap">
      <div className="match-grid">
        {deck.map((k, i) => {
          const up = open.includes(i) || found.includes(k);
          return (
            <button key={i} className={`mcard ${up ? "up" : ""} ${found.includes(k) ? "found" : ""}`} onClick={() => flip(i)}>
              <span style={{ color: COLORS[k] }}>{up ? SHAPES[k] : ""}</span>
            </button>
          );
        })}
      </div>
      <p className="muted small center">{won ? "All pairs found. Take one slow breath before you go." : `${found.length} of 6 pairs`}</p>
    </div>
  );
}
