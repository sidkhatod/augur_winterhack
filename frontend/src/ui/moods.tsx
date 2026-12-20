// The five check-in moods from the wireframes, with original face artwork.
export type MoodKey = "rad" | "good" | "meh" | "bad" | "awful";
export const MOODS: { key: MoodKey; label: string; score: number; color: string; mouth: string }[] = [
  { key: "rad", label: "rad", score: 10, color: "#4fd1a5", mouth: "M38 64 Q60 84 82 64" },
  { key: "good", label: "good", score: 8, color: "#7fb2ff", mouth: "M42 66 Q60 78 78 66" },
  { key: "meh", label: "meh", score: 6, color: "#a99af8", mouth: "M44 70 L76 70" },
  { key: "bad", label: "bad", score: 4, color: "#c48ef0", mouth: "M42 74 Q60 64 78 74" },
  { key: "awful", label: "awful", score: 2, color: "#9aa0ae", mouth: "M40 76 Q60 60 80 76" },
];
export const moodOf = (score?: number) => MOODS.reduce((best, m) => (Math.abs(m.score - (score ?? 6)) < Math.abs(best.score - (score ?? 6)) ? m : best), MOODS[2]);

export function MoodFace({ mood, size = 44, active = true }: { mood: (typeof MOODS)[number]; size?: number; active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden style={{ opacity: active ? 1 : 0.45 }}>
      <circle cx="60" cy="60" r="54" fill={mood.color} />
      <circle cx="60" cy="60" r="54" fill="url(#none)" stroke="rgba(0,0,0,.08)" strokeWidth="2" />
      <ellipse cx="44" cy="50" rx="6" ry="8" fill="#1e1b3a" />
      <ellipse cx="76" cy="50" rx="6" ry="8" fill="#1e1b3a" />
      <path d={mood.mouth} fill="none" stroke="#1e1b3a" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function MoodPicker({ value, onPick, size = 48 }: { value?: MoodKey | null; onPick: (m: MoodKey) => void; size?: number }) {
  return (
    <div className="moodpick">
      {MOODS.map((m) => (
        <button key={m.key} className={`moodbtn ${value === m.key ? "sel" : ""}`} onClick={() => onPick(m.key)} aria-label={m.label}>
          <MoodFace mood={m} size={size} active={!value || value === m.key} />
          <span>{m.label}</span>
        </button>
      ))}
    </div>
  );
}

// Chips grouped as in the "What have you been up to?" screen.
export const CHIP_GROUPS: { title: string; chips: string[] }[] = [
  { title: "Emotions", chips: ["happy", "excited", "grateful", "relaxed", "content", "tired", "unsure", "bored", "angry", "stressed", "sad", "lonely", "anxious", "desperate"] },
  { title: "Sleep", chips: ["under 5h", "5 to 7h", "7h+", "slept early", "woke up a lot"] },
  { title: "Study and work", chips: ["productive", "attended classes", "skipped classes", "deadline", "exam prep"] },
  { title: "Social", chips: ["family call", "friends", "party", "club activity", "alone all day"] },
  { title: "Health and food", chips: ["ate well", "skipped meals", "junk food", "exercise", "hydrated", "meditation"] },
];

// Chips -> the numbers the insights engine needs.
export function toCheckin(mood: MoodKey, tags: string[]) {
  const t = new Set(tags);
  const sleep = t.has("under 5h") ? 4.5 : t.has("5 to 7h") ? 6 : t.has("7h+") ? 7.5 : 7;
  const stressed = ["stressed", "anxious", "deadline", "exam prep", "desperate", "angry"].filter((x) => t.has(x)).length;
  const calm = ["relaxed", "content", "meditation"].filter((x) => t.has(x)).length;
  const stress = Math.max(1, Math.min(10, 5 + 2 * stressed - 2 * calm));
  const social = t.has("alone all day") ? 0 : t.has("party") || t.has("club activity") ? 3 : t.has("friends") || t.has("family call") ? 2 : 1;
  return { mood: MOODS.find((m) => m.key === mood)!.score, sleep_hours: sleep, stress, social_contact: social, tags };
}
