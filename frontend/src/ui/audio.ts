// Ambient sound generated live with the Web Audio API: no audio files, no licences, works offline.
type Noise = "brown" | "pink" | "rain" | "waves";

let ctx: AudioContext | null = null;
let stopCurrent: (() => void) | null = null;

function buffer(c: AudioContext, kind: "brown" | "pink" | "white"): AudioBuffer {
  const len = c.sampleRate * 4;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else if (kind === "pink") { b0 = 0.997 * b0 + 0.029591 * w; b1 = 0.985 * b1 + 0.032534 * w; b2 = 0.95 * b2 + 0.048056 * w; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9; }
    else d[i] = w * 0.4;
  }
  return b;
}

export function playAmbient(noise: Noise, volume = 0.5): () => void {
  stopAmbient();
  ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const c = ctx;
  void c.resume();
  const src = c.createBufferSource();
  src.buffer = buffer(c, noise === "rain" ? "white" : noise === "waves" ? "brown" : noise);
  src.loop = true;
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(volume, c.currentTime + 2);
  let node: AudioNode = src;
  const extra: AudioScheduledSourceNode[] = [];
  if (noise === "rain") {
    const f = c.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = 1400; f.Q.value = 0.6;
    node.connect(f); node = f;
  }
  if (noise === "waves") {
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 0.08; depth.gain.value = volume * 0.8;
    lfo.connect(depth); depth.connect(gain.gain); lfo.start(); extra.push(lfo);
  }
  if (noise === "pink") {
    const f = c.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = 900;
    node.connect(f); node = f;
  }
  node.connect(gain); gain.connect(c.destination);
  src.start();
  const stop = () => {
    const t = c.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.8);
    setTimeout(() => { try { src.stop(); extra.forEach((e) => e.stop()); } catch { /* already stopped */ } }, 900);
  };
  stopCurrent = stop;
  return stop;
}

export function stopAmbient() {
  stopCurrent?.();
  stopCurrent = null;
}

export function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.88; u.pitch = 1; u.lang = "en-IN";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* speech is optional */ }
}
