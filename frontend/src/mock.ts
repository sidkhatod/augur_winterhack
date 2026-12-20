// Mock mode (VITE_MOCK=1): the whole UI runs on sample data with no AWS and no login.
// Used for UI work offline and for screenshots. Never enabled in a real deployment.
import type { CheckInRow, Client, Flag, Me, PipelineRow, RiskScore, StudentDetail } from "./api";

export const MOCK = import.meta.env.VITE_MOCK === "1";
export const mockRole = (): "student" | "counsellor" | "landing" => {
  const r = new URLSearchParams(location.search).get("role");
  return r === "counsellor" ? "counsellor" : r === "landing" ? "landing" : "student";
};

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
// Real output of backend/insights/bayes.py on the demo cohort (scripts/demo_data.py, seed 7).
const AARAV_SCORE: RiskScore = {"model": "bayes-v2", "score": 89.3, "interval_80": [69.0, 97.3], "confidence": "high", "tier": "high", "contributions": {"mood": 1.833, "sleep_hours": 0.985, "social_contact": 1.194, "stress": 0.203, "energy": 0.297, "motivation": 0.75, "academic_load": 0.032, "neg_affect": 0.752, "distortion_load": 0.116, "hopelessness": 0.502, "engagement_drop": 0.055, "risk_language": 0.0}, "drivers": ["Mood this week is lower than their own usual (5.3 vs 6.6; 97% probability of a real worsening); the change most likely began around 10 Dec", "Time with people this week is lower than their own usual (0.7 vs 2.6; 100% probability of a real worsening); the change most likely began around 13 Dec", "Sleep this week is lower than their own usual (5.4 vs 7.3; 99% probability of a real worsening); the change most likely began around 10 Dec", "Negative emotion in their writing this week is higher than their own usual (3.0 vs 1.0; 77% probability of a real worsening)"], "engagement": {"recent": 7, "recent_days": 7, "baseline": 14, "baseline_days": 14, "days_since_checkin": 0}, "signals": {"mood": {"n_recent": 10, "n_baseline": 11, "baseline_mean": 6.57, "recent_mean": 5.3, "effect": 1.58, "p_worse": 0.967, "p_worse_change": 0.9, "since": "2026-12-10"}, "sleep_hours": {"n_recent": 10, "n_baseline": 11, "baseline_mean": 7.31, "recent_mean": 5.42, "effect": 3.13, "p_worse": 0.992, "p_worse_change": 1.0, "since": "2026-12-10"}, "social_contact": {"n_recent": 7, "n_baseline": 14, "baseline_mean": 2.56, "recent_mean": 0.71, "effect": 3.46, "p_worse": 0.995, "p_worse_change": 1.0, "since": "2026-12-13"}, "stress": {"n_recent": 7, "n_baseline": 14, "baseline_mean": 5.73, "recent_mean": 6.0, "effect": 0.27, "p_worse": 0.332, "p_worse_change": 0.083, "since": "2026-12-08"}, "energy": {"n_recent": 7, "n_baseline": 14, "baseline_mean": 5.9, "recent_mean": 5.29, "effect": 0.48, "p_worse": 0.484, "p_worse_change": 0.412, "since": "2026-12-07"}, "motivation": {"n_recent": 8, "n_baseline": 13, "baseline_mean": 6.09, "recent_mean": 4.12, "effect": 1.55, "p_worse": 0.95, "p_worse_change": 0.863, "since": "2026-12-12"}, "academic_load": {"n_recent": 7, "n_baseline": 14, "baseline_mean": 6.84, "recent_mean": 6.43, "effect": -0.26, "p_worse": 0.085, "p_worse_change": 0.0, "since": null}, "neg_affect": {"n_recent": 3, "n_baseline": 0, "baseline_mean": 1.0, "recent_mean": 3.0, "effect": 1.75, "p_worse": 0.768}, "distortion_load": {"n_recent": 3, "n_baseline": 0, "baseline_mean": 0.3, "recent_mean": 0.0, "effect": -0.61, "p_worse": 0.257}, "hopelessness": {"n_recent": 3, "n_baseline": 0, "baseline_mean": 0.05, "recent_mean": 0.0, "effect": -0.24, "p_worse": 0.331}}, "model_info": {"weights": "prior", "labels": 3}};
const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60000).toISOString();
const flags: Flag[] = [
  { flag_id: "f1", student_id: "demo-riya", student_name: "Riya", aug_id: "AUG-7719", kind: "alert", tier: "imminent", level: 3, status: "open", protocol: {},
    explanations: ["Ideation with a stated plan and time"], origin: "chat", created_at: iso(3) },
  { flag_id: "f2", aug_id: "AUG-4821", student_id: "demo-aarav", student_name: "Aarav", kind: "trend", tier: "high", status: "open", score: { score: 89.3, interval_80: [69.0, 97.3], confidence: "high" }, 
    explanations: AARAV_SCORE.drivers,
    origin: "insights", created_at: iso(300) },
  { flag_id: "f3", student_id: "demo-meera", student_name: "Meera", kind: "trend", tier: "high", status: "open", score: { score: 99.2, interval_80: [98.0, 99.4], confidence: "high" }, 
    explanations: ["Mood this week is lower than their own usual", "Hopelessness in their writing this week is higher than their own usual"],
    origin: "insights", created_at: iso(320) },
  { flag_id: "f4", student_id: "demo-kabir", student_name: "Kabir", kind: "trend", tier: "high", status: "acknowledged", score: { score: 56.2, interval_80: [23.1, 84.6], confidence: "low" }, 
    explanations: ["An already-flagged student has stopped checking in"], origin: "insights", created_at: iso(900),
    acknowledged_at: iso(860) },
];
const me: Me = { student_id: "demo-riya", name: "Quiet Falcon", institution_id: "demo-campus", roles: ["students"],
  consent: { companion: true, trend_analysis: true, counsellor_flags: true, counsellor_excerpts: false, model_improvement: false } };
const detail: StudentDetail = {
  student: { student_id: "demo-aarav", name: "Aarav", consent: me.consent! },
  series, flags: [flags[1]], aug_id: "AUG-4821", consent_level: "L1", plan: [], invite: null,
  rules: [{ id: "withdrawal_and_poor_sleep", tier: "elevated", explain: flags[1].explanations[0] }],
  reports: null,
  score: AARAV_SCORE,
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

let sessionReq = false;
const iso2 = (minAgo: number) => new Date(Date.now() - minAgo * 60000).toISOString();
const pr = (o: Partial<PipelineRow> & { student_id: string; aug_id: string; stage: PipelineRow["stage"]; tier: string }): PipelineRow => ({
  consent: "L1", source: "Augur detection", signal: "", spark: [], sessions: 0, plan_done: 0, plan_target: 0, ...o });
const pipelineRows: PipelineRow[] = [
  pr({ student_id: "demo-riya", aug_id: "AUG-7719", stage: "New", tier: "imminent", consent: "Emergency", source: "Crisis signal", kind: "alert", flag_id: "f1", signal: "Ideation with a stated plan and time", created_at: iso2(4), respond_by: iso2(-11) }),
  pr({ student_id: "demo-aarav", aug_id: "AUG-4821", stage: "New", tier: "high", signal: "Mood this week is lower than their own usual", created_at: iso2(1620), respond_by: iso2(180), score: 89, spark: [40, 48, 55, 61, 70, 78, 85, 89] }),
  pr({ student_id: "demo-meera", aug_id: "AUG-3307", stage: "New", tier: "high", consent: "L2", signal: "Hopelessness in their writing this week is higher than their own usual", created_at: iso2(1300), respond_by: iso2(-60), score: 99, spark: [30, 32, 40, 60, 80, 95, 99] }),
  pr({ student_id: "demo-kabir", aug_id: "AUG-5190", stage: "Contacted", tier: "high", signal: "An already-flagged student has stopped checking in", created_at: iso2(900), respond_by: iso2(540), invite: "sent", spark: [50, 52, 58, 56] }),
  pr({ student_id: "demo-ishita", aug_id: "AUG-6032", name: "Ishita", stage: "In care", tier: "improving", consent: "L3", source: "Crisis signal", sessions: 2, plan_done: 6, plan_target: 9, trend: -12, next_session: new Date().toLocaleDateString("en-CA") + "T16:00", spark: [82, 76, 70, 61, 52, 44, 36, 28] }),
  pr({ student_id: "demo-rohan", aug_id: "AUG-2210", name: "Rohan", stage: "In care", tier: "improving", consent: "L3", sessions: 1, plan_done: 4, plan_target: 10, trend: -8, next_session: day(-2) + "T11:30", spark: [74, 70, 66, 58, 50, 41, 33] }),
];
const hist = (a: number, b: number) => Array.from({ length: 19 }, (_, i) => ({ date: day(18 - i), score: Math.round(a + (b - a) * (i / 18) + 4 * Math.sin(i)), tier: "none" }));
const clients: Client[] = [
  { student_id: "demo-ishita", name: "Ishita", since: day(18), status: "active", reason: "crisis alert", sessions: 2, next_session: day(-2) + "T16:00",
    next_followup: day(-5), last_note: "Sent a check-in message. Replied positively.", score_history: hist(82, 28), score_now: 28, score_at_start: 82 },
  { student_id: "demo-rohan", name: "Rohan", since: day(18), status: "active", reason: "referred by Augur", sessions: 1, next_session: day(-2) + "T11:30",
    next_followup: day(0), last_note: "Joined the photography club.", score_history: hist(74, 33), score_now: 33, score_at_start: 74 },
];

export async function mockApi(path: string, init: RequestInit = {}): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 250));
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (path === "/me" && method === "GET") return { ...me, session: sessionReq ? { status: "waiting", requested_at: new Date().toISOString() } : null };
  if (path === "/me/session-request") { sessionReq = true; return { ok: true }; }
  if (path === "/me/exercise") return { ok: true };
  if (path === "/me/alias") { me.name = body.alias; return { ok: true, name: body.alias }; }
  if (path === "/me/reminder") return { ok: true, reminder: body, email: body.email ?? "riya@college.ac.in" };
  if (path === "/me/reminder/test") return { sent: true, email: "riya@college.ac.in" };
  if (path === "/me/summary") return { enough_data: true, days: 21,
    shared: "Feeling overwhelmed, anxiety; mostly about exams and hostel.",
    measured: "Sleep 7.2h before, 5.1h this week; Mood 7.1/10 before, 4.6/10 this week; Time with people 2.4/3 before, 1.1/3 this week.",
    pattern: "Lower than usual: sleep, mood, time with people.", next_step: "A short chat with a counsellor about sleep and how the week has felt." };
  if (path === "/journal") return { saved: true, crisis: false, risk_level: 0 };
  if (path === "/clients") return { clients, followups_due: 1 };
  if (path === "/pipeline") return { students: pipelineRows };
  if (path === "/winter") return { staying_back: 6, watch: [{ student_id: "demo-aarav", aug_id: "AUG-4821", score: 89 }, { student_id: "demo-kabir", aug_id: "AUG-5190", score: 70 }] };
  if (path === "/me/winter") { (me as Me).winter = { staying_back: body.staying_back }; return { ok: true }; }
  if (path === "/invite" || path === "/clients/plan" || path === "/alerts/step" || path === "/me/invite") return { ok: true, protocol: {} };
  if (path === "/clients/note" || path === "/clients/status") return { ok: true };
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
      : { senses: ["anxiety", "overwhelm"], technique: { id: "grounding-54321", title: "5-4-3-2-1 grounding", minutes: 3 },
          reply: "That sounds like a lot of pressure with exams so close. When your mind jumps to \"I'll fail everything\", it can help to look at the worst, best and most likely outcomes. Want to try that together, one step at a time?",
          crisis: false, risk_level: 0, crisis_resources: [] };
  }
  if (path === "/speak") throw new Error("Voice needs the deployed API");
  if (path === "/flags") return { flags };
  if (path.startsWith("/students/demo-ishita") || path.startsWith("/students/demo-rohan")) {
    const c = clients.find((x) => path.endsWith(x.student_id))!;
    return { ...detail, student: { ...detail.student, student_id: c.student_id, name: c.name }, flags: [], score: null, soap: null,
      score_history: c.score_history, care: { status: "active", since: c.since, reason: c.reason, next_session: c.next_session, next_followup: c.next_followup,
        notes: [{ ts: day(16) + "T10:00", by: "demo", kind: "session", text: "First session. Exam anxiety and panic before vivas. Agreed to try slow breathing daily." },
                { ts: day(10) + "T10:00", by: "demo", kind: "session", text: "Breathing helping; still avoiding the lab group. Planned one small step." },
                { ts: day(4) + "T10:00", by: "demo", kind: "note", text: c.last_note ?? "" }] } };
  }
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
