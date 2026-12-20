import { fetchAuthSession } from "aws-amplify/auth";
import { MOCK, mockApi, mockRole } from "./mock";

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  if (MOCK) return (await mockApi(path, init)) as T;
  const token = (await fetchAuthSession()).tokens?.idToken?.toString();
  const res = await fetch(BASE + path, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? res.statusText);
  return body as T;
}

export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT", body: JSON.stringify(body) });

export async function myGroups(): Promise<string[]> {
  if (MOCK) return mockRole() === "counsellor" ? ["counsellors"] : ["students"];
  const payload = (await fetchAuthSession()).tokens?.idToken?.payload ?? {};
  const g = payload["cognito:groups"];
  return Array.isArray(g) ? (g as string[]) : [];
}

// ---- types (mirror backend/shared/models.py) ----
export type Consent = {
  companion: boolean;
  trend_analysis: boolean;
  counsellor_flags: boolean;
  counsellor_excerpts: boolean;
  model_improvement: boolean;
};
export type SessionStatus = { status: "waiting" | "seen" | "scheduled"; requested_at?: string; next_session?: string | null };
export type Me = { student_id: string; name: string; institution_id: string; consent: Consent | null; roles: string[]; session?: SessionStatus | null;
  reminder?: { enabled: boolean; time: string } | null; email?: string;
  invite?: { status: string; ts: string; slots: string[]; message: string } | null; plan?: PlanItem[] | null;
  winter?: { staying_back: boolean } | null };
export type Resource = { name: string; phone: string; alt?: string };
export type ChatReply = { reply: string; crisis: boolean; risk_level: number; crisis_resources: Resource[] };
export type Message = { role: "user" | "assistant"; text: string; ts?: string; crisis?: boolean; resources?: Resource[] };
export type CheckInRow = {
  date: string;
  mood?: number;
  sleep_hours?: number;
  stress?: number;
  social_contact?: number;
  energy?: number;
  motivation?: number;
  academic_load?: number;
  emotions?: string[];
  journal?: string;
};
export type Flag = {
  flag_id: string;
  student_id: string;
  student_name?: string;
  kind: "alert" | "trend" | "request";
  tier: "watch" | "elevated" | "high" | "imminent";
  level?: number;
  status: string;
  explanations: string[];
  origin?: string;
  aug_id?: string;
  protocol?: Record<string, string>;
  created_at: string;
  acknowledged_at?: string;
  score?: { score: number; interval_80: [number, number]; confidence: "low" | "medium" | "high" };
};
export type SignalPosterior = {
  recent_mean: number; baseline_mean: number; effect: number; p_worse: number;
  since?: string | null; p_worse_change?: number; n_recent: number; n_baseline: number;
};
export type RiskScore = {
  model: string; score: number; interval_80: [number, number]; confidence: "low" | "medium" | "high"; tier: string;
  drivers: string[]; contributions: Record<string, number>; signals: Record<string, SignalPosterior>;
  engagement: { recent: number; recent_days: number; baseline: number; baseline_days: number; days_since_checkin: number | null };
  model_info: { weights: "prior" | "fitted"; labels?: number; note?: string };
};
export type Soap = { subjective: string; objective: string; assessment: string; plan: string; label: string };
export type StudentDetail = {
  student: { student_id: string; name: string; consent: Consent };
  series: CheckInRow[];
  flags: Flag[];
  rules: { id: string; tier: string; explain: string }[];
  reports: Record<string, Record<string, unknown>> | null;
  soap: Soap | null;
  score?: RiskScore | null;
  care?: Care | null;
  score_history?: ScorePoint[];
  shared?: { summary: { shared?: string; measured?: string; pattern?: string; next_step?: string }; slot?: string; note?: string; consent_level?: string } | null;
  contact?: string | null;
  aug_id?: string; consent_level?: string; plan?: PlanItem[]; invite?: { status: string; ts: string; slots: string[]; replied_at?: string } | null;
};

export type ScorePoint = { date: string; score: number; tier: string };
export type CareNote = { ts: string; by: string; text: string; kind: "note" | "session" };
export type Client = {
  student_id: string; name: string; since?: string; status?: string; reason?: string;
  next_session?: string | null; next_followup?: string | null; last_note?: string | null; sessions: number;
  score_history: ScorePoint[]; score_now?: number | null; score_at_start?: number | null;
};
export type Care = { status: string; since?: string; reason?: string; next_session?: string | null; next_followup?: string | null; notes?: CareNote[] };

export type PipelineRow = {
  student_id: string; aug_id: string; stage: "New" | "Contacted" | "Session booked" | "In care" | "Closed"; consent: "L0" | "L1" | "L2" | "L3" | "Emergency";
  name?: string | null; tier: string; kind?: string; flag_id?: string; flag_status?: string; source: string; signal: string;
  created_at?: string; respond_by?: string | null; score?: number | null; trend?: number | null; spark: number[];
  next_session?: string | null; next_followup?: string | null; sessions: number; plan_done: number; plan_target: number; invite?: string | null;
};
export type PlanItem = { id: string; title: string; target: number; done?: number; assigned?: string };
