// Built-in content for the student app. Scripts are original, written for Augur.

export type Session = {
  id: string;
  title: string;
  kind: "meditation" | "breathing" | "sleep";
  minutes: number;
  blurb: string;
  tint: string;
  // breathing pattern in seconds: in, hold, out, hold
  pattern?: [number, number, number, number];
  cues: string[];
};

export const SESSIONS: Session[] = [
  {
    id: "deep-calm", title: "Deep calm breathing", kind: "breathing", minutes: 3, tint: "lav",
    blurb: "Slow, even breaths to settle a racing mind.", pattern: [4, 0, 6, 0],
    cues: ["Find a comfortable way to sit.", "Breathe in through your nose for four.", "Out slowly for six, like fogging a mirror.",
      "If your mind wanders, that's fine. Come back to the next breath.", "Let your shoulders drop a little more each time."],
  },
  {
    id: "box", title: "Box breathing", kind: "breathing", minutes: 4, tint: "mint",
    blurb: "In, hold, out, hold. Used before exams and vivas.", pattern: [4, 4, 4, 4],
    cues: ["Breathe in for four.", "Hold gently for four.", "Out for four.", "Hold for four.", "Keep the rhythm steady and soft."],
  },
  {
    id: "exam-reset", title: "Pre-exam reset", kind: "meditation", minutes: 5, tint: "peach",
    blurb: "Five minutes to step out of the panic loop before a paper.", pattern: [4, 2, 6, 0],
    cues: ["You don't have to feel calm to do well. You just need a little room.", "Notice your feet on the floor.",
      "Name one thing you've prepared well.", "Your worth isn't this one paper.", "When you're ready, open your eyes and start with the question you know best."],
  },
  {
    id: "body-scan", title: "Five-minute body scan", kind: "meditation", minutes: 5, tint: "sky",
    blurb: "Move attention slowly from head to toe and let tension go.", pattern: [4, 0, 6, 0],
    cues: ["Start at the top of your head.", "Soften your forehead and jaw.", "Notice your shoulders. Let them fall.",
      "Your chest and belly rise and fall on their own.", "Down through your legs to your feet. You're here."],
  },
  {
    id: "homesick", title: "When home feels far", kind: "meditation", minutes: 4, tint: "rose",
    blurb: "For hostel nights when you miss home.", pattern: [4, 0, 6, 0],
    cues: ["Missing home means you have people worth missing.", "Picture a small, ordinary moment from home.",
      "Notice what you feel, without pushing it away.", "Think of one person here you could message tonight."],
  },
  {
    id: "wind-down", title: "Sleep wind-down", kind: "sleep", minutes: 6, tint: "night",
    blurb: "Lower the volume on the day before you sleep.", pattern: [4, 7, 8, 0],
    cues: ["Put your phone face down after this.", "Breathe in for four, hold for seven, out for eight.",
      "Let today be finished. Tomorrow can wait.", "Let your body get heavy.", "Goodnight."],
  },
];

export type Sound = { id: string; title: string; minutes: number; noise: "brown" | "pink" | "rain" | "waves" };
export const SOUNDS: Sound[] = [
  { id: "rain", title: "Hostel window rain", minutes: 20, noise: "rain" },
  { id: "waves", title: "Slow ocean waves", minutes: 20, noise: "waves" },
  { id: "brown", title: "Deep focus noise", minutes: 45, noise: "brown" },
  { id: "pink", title: "Soft sleep hum", minutes: 30, noise: "pink" },
];

export type CampusEvent = { title: string; when: string; where: string; tag: string; blurb: string };
// Sample feed. In production this comes from the campus calendar and club pages.
export const EVENTS: CampusEvent[] = [
  { title: "Sunrise yoga by the lake", when: "Tomorrow · 6:30 AM", where: "Lakeside lawn", tag: "Wellness", blurb: "Beginner-friendly, mats provided." },
  { title: "Open mic night", when: "Fri · 8:00 PM", where: "Student Activity Centre", tag: "Social", blurb: "Sing, read, or just listen." },
  { title: "Board games and chai", when: "Sat · 5:00 PM", where: "Hostel common room", tag: "Social", blurb: "Low-key, come alone, leave with friends." },
  { title: "Photography walk", when: "Sun · 7:00 AM", where: "Main gate", tag: "Clubs", blurb: "Phones welcome. Coffee after." },
  { title: "Exam stress drop-in", when: "Wed · 4:00 PM", where: "Counselling Centre", tag: "Wellness", blurb: "No appointment needed. Free." },
  { title: "Inter-hostel football", when: "Thu · 5:30 PM", where: "Sports complex", tag: "Sports", blurb: "Cheer or play. Teams still taking players." },
];

export const JOURNAL_PROMPTS = [
  "What's taking up the most space in your head right now?",
  "One thing that went okay today, however small.",
  "What would you tell a friend who felt the way you do?",
  "What's one thing you're avoiding, and what's the smallest first step?",
  "Who made today a little easier?",
];
