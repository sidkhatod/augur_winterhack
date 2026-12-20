import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { post } from "../api";
import { playAmbient, speak, stopAmbient } from "../ui/audio";
import { SESSIONS, SOUNDS, type Session } from "../ui/content";
import { Icon } from "../ui/kit";

export function Explore() {
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => stopAmbient(), []);
  const toggle = (id: string, noise: Parameters<typeof playAmbient>[0]) => {
    if (playing === id) { stopAmbient(); setPlaying(null); return; }
    playAmbient(noise);
    setPlaying(id);
  };
  const featured = SESSIONS[2];
  return (
    <div className="page">
      <h1>Explore</h1>
      <section className={`feature tint-${featured.tint}`}>
        <div>
          <div className="eyebrow">Today's pick</div>
          <h2 className="feature-title">{featured.title}</h2>
          <p className="muted">{featured.minutes} min · {featured.kind} — {featured.blurb}</p>
          <Link to={`/explore/${featured.id}`} className="button primary"><Icon name="play" size={16} /> Start now</Link>
        </div>
        <div className="feature-art"><div className="orb" /></div>
      </section>

      {(["meditation", "breathing", "sleep"] as const).map((kind) => (
        <section key={kind} id={kind}>
          <div className="sec-head"><h2>{kind === "sleep" ? "Sleep" : kind[0].toUpperCase() + kind.slice(1)}</h2></div>
          <div className="cards">
            {SESSIONS.filter((s) => s.kind === kind).map((s) => (
              <Link key={s.id} to={`/explore/${s.id}`} className={`session tint-${s.tint}`}>
                <div className="session-top"><Icon name={kind === "sleep" ? "moon" : kind === "breathing" ? "wind" : "leaf"} size={22} /><span className="muted small">{s.minutes} min</span></div>
                <b>{s.title}</b>
                <p className="muted small">{s.blurb}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}

      <section id="sounds">
        <div className="sec-head"><h2>Sounds for focus and sleep</h2><span className="muted small">generated live, no downloads</span></div>
        <div className="list">
          {SOUNDS.map((s) => (
            <div key={s.id} className="list-row">
              <div className="list-icon tint-night"><Icon name="music" /></div>
              <div className="grow"><b>{s.title}</b><div className="muted small">{s.minutes} min · ambient</div></div>
              <button className="round" onClick={() => toggle(s.id, s.noise)} aria-label={playing === s.id ? "Pause" : "Play"}>
                <Icon name={playing === s.id ? "pause" : "play"} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------- guided session player ----------------

const PHASES = ["Breathe in", "Hold", "Breathe out", "Hold"];

export function Player() {
  const { id } = useParams();
  const nav = useNavigate();
  const s: Session | undefined = SESSIONS.find((x) => x.id === id);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [voice, setVoice] = useState(false);
  const [sound, setSound] = useState(true);
  const [done, setDone] = useState(false);
  const lastCue = useRef(-1);

  useEffect(() => () => { stopAmbient(); window.speechSynthesis?.cancel(); }, []);
  useEffect(() => {
    if (!running || !s) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [running, s]);

  const total = (s?.minutes ?? 1) * 60;
  useEffect(() => {
    if (!s || !running) return;
    if (elapsed >= total) {
      setRunning(false); setDone(true); stopAmbient();
      post("/me/exercise", { technique: s.title, completed: true }).catch(() => {});
      return;
    }
    const idx = Math.min(s.cues.length - 1, Math.floor((elapsed / total) * s.cues.length));
    if (idx !== lastCue.current) { lastCue.current = idx; if (voice) speak(s.cues[idx]); }
  }, [elapsed, running, s, total, voice]);

  if (!s) return <div className="page"><p>Session not found.</p><Link to="/explore">Back</Link></div>;

  const pattern = s.pattern ?? [4, 0, 6, 0];
  const cycle = pattern.reduce((a, b) => a + b, 0);
  let t = elapsed % cycle, phase = 0;
  while (phase < 4 && t >= pattern[phase]) { t -= pattern[phase]; phase++; }
  phase = Math.min(phase, 3);
  const scale = phase === 0 ? 0.6 + 0.4 * (t / Math.max(pattern[0], 1)) : phase === 1 ? 1 : phase === 2 ? 1 - 0.4 * (t / Math.max(pattern[2], 1)) : 0.6;
  const cue = s.cues[Math.min(s.cues.length - 1, Math.floor((elapsed / total) * s.cues.length))];
  const left = total - elapsed;

  const start = () => {
    setRunning(true); setDone(false);
    if (sound) playAmbient(s.kind === "sleep" ? "pink" : "waves", 0.35);
    if (voice) speak(s.cues[0]);
  };
  const pause = () => { setRunning(false); stopAmbient(); window.speechSynthesis?.cancel(); };

  return (
    <div className={`player tint-${s.tint}`}>
      <button className="round back" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>
      <div className="player-head">
        <div className="eyebrow">{s.kind} · {s.minutes} min</div>
        <h1>{s.title}</h1>
      </div>
      <div className="breath">
        <div className="breath-ring" />
        <div className="breath-orb" style={{ transform: `scale(${running ? scale : 0.75})` }} />
        <div className="breath-label">{done ? "Well done" : running ? PHASES[phase] : "Ready when you are"}</div>
      </div>
      <p className="cue">{done ? "Notice how you feel now, compared with when you started." : running ? cue : s.blurb}</p>
      <div className="player-controls">
        <label className="toggle"><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Ambient sound</label>
        {!running ? (
          <button className="primary big round-btn" onClick={start}><Icon name="play" /> {elapsed > 0 && !done ? "Resume" : done ? "Again" : "Begin"}</button>
        ) : (
          <button className="ghost big round-btn" onClick={pause}><Icon name="pause" /> Pause</button>
        )}
        <label className="toggle"><input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Voice guide</label>
      </div>
      <div className="progress"><div style={{ width: `${(elapsed / total) * 100}%` }} /></div>
      <div className="muted small center">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</div>
      {done && <div className="row center"><Link className="button" to="/talk">Talk about how it went</Link><Link className="button ghost" to="/home">Home</Link></div>}
    </div>
  );
}
