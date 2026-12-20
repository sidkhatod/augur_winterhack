import { useState } from "react";
import { BookPen, Icon, todayKey } from "../ui/kit";
import { JOURNAL_PROMPTS } from "../ui/content";
import { MoodFace, moodOf } from "../ui/moods";
import { notes } from "./CheckinSheet";
import { useStudent } from "./StudentApp";

export function JournalPage() {
  const { rows, openCheckin } = useStudent();
  const [month, setMonth] = useState(() => todayKey().slice(0, 7));
  const local = notes();
  const entries = [...rows].filter((r) => r.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const checkedToday = rows.some((r) => r.date === todayKey());
  const shift = (d: number) => {
    const [y, m] = month.split("-").map(Number);
    const x = new Date(y, m - 1 + d, 1);
    setMonth(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`);
  };
  const title = new Date(month + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <div className="page narrow">
      <div className="month-head">
        <button className="round" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="back" /></button>
        <h1>{title}</h1>
        <button className="round" onClick={() => shift(1)} aria-label="Next month"><Icon name="arrow" /></button>
      </div>
      <div className="prompt-card">
        <BookPen size={100} />
        <div><div className="eyebrow rust">Today's prompt</div><div className="serif-note">{JOURNAL_PROMPTS[new Date().getDate() % JOURNAL_PROMPTS.length]}</div></div>
      </div>
      {!checkedToday && month === todayKey().slice(0, 7) && (
        <button className="today-cta" onClick={() => openCheckin()}>
          <span className="plus-ic">+</span>
          <span className="grow"><b>Today, {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</b><br /><span className="muted small">You haven't checked in yet</span></span>
          <Icon name="arrow" />
        </button>
      )}
      {entries.map((r) => {
        const m = moodOf(r.mood);
        const n = local[r.date];
        const tags = n?.tags?.length ? n.tags : [...(r.emotions ?? [])];
        return (
          <div key={r.date} className="entry">
            <MoodFace mood={m} size={46} />
            <div className="grow">
              <div className="muted small up">{new Date(r.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</div>
              <div className="entry-mood" style={{ color: m.color }}>{m.label}</div>
              {n?.time && <div className="muted small">{n.time}</div>}
              <div className="chips tight">
                {tags.slice(0, 6).map((t) => <span key={t} className="chip mini">{t}</span>)}
                {r.sleep_hours != null && !tags.some((t) => t.includes("h")) && <span className="chip mini">{r.sleep_hours}h sleep</span>}
              </div>
              {n?.text && <p className="entry-text">{n.text}</p>}
            </div>
          </div>
        );
      })}
      {entries.length === 0 && <p className="muted center pad">No entries this month yet.</p>}
      <p className="muted small center">Your notes are stored on this device only.</p>
    </div>
  );
}
