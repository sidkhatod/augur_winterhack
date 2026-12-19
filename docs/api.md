# Augur API

Base: `ApiUrl` from the stack outputs. Every route needs `Authorization: Bearer <Cognito ID token>`.

## Student

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/me` | none | `{student_id, name, institution_id, consent, roles}` |
| DELETE | `/me` | none | `{erased, checkins, messages, flags}`: deletes all the student's data; the audit log keeps only counts |
| PUT | `/me/consent` | `{trend_analysis, counsellor_flags, counsellor_excerpts, model_improvement}` (booleans) | same as `/me` |
| POST | `/checkins` | `{mood 1-10, sleep_hours 0-16, stress 1-10, social_contact 0-3, journal?}` | `201 {checkin, crisis: null or {message, resources, risk_level}}` |
| GET | `/checkins?days=14` | none | `{checkins: [...]}` oldest first |
| POST | `/chat` | `{message}` | `{reply, crisis, risk_level, crisis_resources}` |
| GET | `/chat/history` | none | `{messages: [{role, text, ts, crisis}]}` |
| POST | `/speak` | `{text, lang?: en/hi}` | `{audio_base64, format: mp3, lang}`: Amazon Polly (Kajal, en-IN/hi-IN) |

`POST /checkins` and `POST /chat` return `409` until the student has saved consent.

## Counsellor (`counsellors` group, own institution only)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/flags` | none | `{flags: [...]}` open alerts first, then by tier |
| GET | `/students/{studentId}` | none | `{student, series, flags, rules, reports, soap}` |
| POST | `/flags/ack` | `{flag_id}` | `{ok}` |
| POST | `/flags/outcome` | `{flag_id, outcome: confirmed / not_a_concern / already_in_care, note?}` | `{ok}` |
| POST | `/admin/run-insights` | `{}` | `{evaluated, flagged}` |
| GET | `/analytics` | none | `{k_min, enrolled, weekly[], funnel, by_tier}`; weeks with fewer than 10 students are suppressed |

## Flag object

`{flag_id, student_id, student_name, kind: alert/trend/request, tier: watch/elevated/high/imminent, status: open/acknowledged/closed, explanations[], origin, created_at}`
