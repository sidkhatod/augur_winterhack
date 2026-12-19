// Mock mode (VITE_MOCK=1): the whole UI runs on sample data with no AWS and no login.
// Used for UI work offline and for screenshots. Never enabled in a real deployment.
import type { CheckInRow, Flag, Me, StudentDetail } from "./api";

export const MOCK = import.meta.env.VITE_MOCK === "1";
export const mockRole = (): "student" | "counsellor" =>
  new URLSearchParams(location.search).get("role") === "counsellor" ? "counsellor" : "student";

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};
const series: CheckInRow[] = Array.from({ length: 21 }, (_, i) => {
  const k = Math.max(0, 13 - (20 - i));
  return {
    date: day(20 - i), mood: Math.round(7 - 0.15 * k + (i % 3 === 0 ? 1 : 0)),
    sleep_hours: +(7.4 - 0.23 * k).toFixed(1), stress: 5 + (k > 6 ? 2 : 0) + (i % 2),
    social_contact: Math.max(0, Math.round(3 - 0.22 * k)), energy: Math.round(7 - 0.2 * k),
    motivation: Math.round(6.5 - 0.2 * k), academic_load: 6 + (k > 8 ? 2 : 0),
  };
});
const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60000).toISOString();
const flags: Flag[] = [
  { flag_id: "f1", student_id: "demo-riya", student_name: "Riya", kind: "alert", tier: "imminent", level: 3, status: "open",
    explanations: ["Ideation with a stated plan and time"], origin: "chat", created_at: iso(3) },
  { flag_id: "f2", student_id: "demo-aarav", student_name: "Aarav", kind: "trend", tier: "high", status: "open",
    explanations: ["Sleep and social contact have both been falling over the last two weeks", "Mood, sleep and social contact are all declining together"],
    origin: "insights", created_at: iso(300) },
  { flag_id: "f3", student_id: "demo-meera", student_name: "Meera", kind: "trend", tier: "elevated", status: "open",
    explanations: ["This week's mood is clearly below this student's usual level", "Hopelessness came up on 3 or more days this week"],
    origin: "insights", created_at: iso(320) },
  { flag_id: "f4", student_id: "demo-kabir", student_name: "Kabir", kind: "trend", tier: "high", status: "acknowledged",
    explanations: ["An already-flagged student has stopped checking in"], origin: "insights", created_at: iso(900),
    acknowledged_at: iso(860) },
];
const me: Me = { student_id: "demo-riya", name: "Riya", institution_id: "demo-campus", roles: ["students"],
  consent: { companion: true, trend_analysis: true, counsellor_flags: true, counsellor_excerpts: false, model_improvement: false } };
const detail: StudentDetail = {
  student: { student_id: "demo-aarav", name: "Aarav", consent: me.consent! },
  series, flags: [flags[1]],
  rules: [{ id: "withdrawal_and_poor_sleep", tier: "elevated", explain: flags[1].explanations[0] }],
  reports: null,
  soap: {
    label: "AI draft - for counsellor review",
    subjective: "Talks about feeling alone in the hostel and overwhelmed by pending labs; skipping meals at the mess.",
    objective: "Sleep fell from about 7.4 h to 4.5 h over 13 days; social contact from 3 to 0; mood 6.5 to 5.",
    assessment: "Flagged because sleep and social contact have both declined steadily for two weeks.",
    plan: "Send a warm check-in message today; ask about sleep and lab workload; offer a short session this week.",
  },
};
const weeks = [21, 14, 7, 0].map((n) => {
  const d = new Date(); d.setDate(d.getDate() - n - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10);
});

export async function mockApi(path: string, init: RequestInit = {}): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 250));
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (path === "/me") return me;
  if (path === "/me/consent") return { ...me, consent: { ...me.consent, ...body } };
  if (path.startsWith("/checkins") && method === "GET") return { checkins: series.slice(-14) };
  if (path === "/checkins") return { checkin: { date: day(0), ...body }, crisis: null };
  if (path === "/chat/history") return { messages: [] };
  if (path === "/chat") {
    const crisis = /die|kill myself|end it|khatam/i.test(body.message ?? "");
    return crisis
      ? { reply: "Riya, thank you for telling me. I'm worried about your safety right now. Please call Tele-MANAS on 14416 or your campus emergency number. I've let the counselling team know. I'm still here; are you somewhere safe?",
          crisis: true, risk_level: 3, crisis_resources: [
            { name: "Tele-MANAS (free, 24x7, many languages)", phone: "14416", alt: "1-800-891-4416" },
            { name: "Emergency services", phone: "112" }] }
      : { reply: "That sounds like a lot of pressure with exams so close. When your mind jumps to \"I'll fail everything\", it can help to look at the worst, best and most likely outcomes. Want to try that together, one step at a time?",
          crisis: false, risk_level: 0, crisis_resources: [] };
  }
  if (path === "/speak") throw new Error("Voice needs the deployed API");
  if (path === "/flags") return { flags };
  if (path.startsWith("/students/")) return detail;
  if (path === "/admin/run-insights") return { evaluated: 12, flagged: [1, 2, 3] };
  if (path === "/flags/ack" || path === "/flags/outcome") return { ok: true };
  if (path === "/analytics") return {
    k_min: 10, enrolled: 12, by_tier: { imminent: 1, high: 2, elevated: 1 },
    weekly: [
      { week: weeks[0], students: null, suppressed: true },
      { week: weeks[1], students: 12, checkins: 71, suppressed: false, mood: 6.8, sleep_hours: 7.1, stress: 5.2, energy: 6.6, top_topics: ["academics"] },
      { week: weeks[2], students: 12, checkins: 74, suppressed: false, mood: 6.2, sleep_hours: 6.6, stress: 5.9, energy: 6.1, top_topics: ["exams", "academics"] },
      { week: weeks[3], students: 11, checkins: 52, suppressed: false, mood: 5.7, sleep_hours: 6.2, stress: 6.6, energy: 5.6, top_topics: ["exams", "hostel"] },
    ],
    funnel: { raised: 4, alerts: 1, acknowledged: 1, closed: 0, outcomes: {}, median_minutes_to_ack_alerts: 4.5 },
  };
  if (path === "/me" && method === "DELETE") return { erased: true };
  throw new Error(`mock: no handler for ${method} ${path}`);
}
