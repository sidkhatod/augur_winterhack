"""GET /me, PUT /me/consent and DELETE /me (erase all of the student's data)."""
from shared import db
from shared.http import claims, groups, handle, parse, respond, user_id
from shared.models import ConsentUpdate


@handle
def lambda_handler(event, context):
    sid = user_id(event)
    student = db.ensure_student(sid, claims(event))
    route = event.get("routeKey", "")

    if route == "DELETE /me":
        counts = db.erase_student(sid, student["institution_id"])
        db.audit("student_erased", sid, sid, counts)  # counts only, no content
        return respond(200, {"erased": True, **counts})

    if route == "PUT /me/consent":
        consent = parse(event, ConsentUpdate).model_dump()
        consent["companion"] = True  # required to use the app; escalation is a condition of use
        db.update_student(sid, consent=consent, consent_at=db.now_iso())
        db.audit("consent_updated", sid, sid, consent)
        student["consent"] = consent

    return respond(200, {
        "student_id": sid,
        "name": student.get("name"),
        "institution_id": student.get("institution_id"),
        "consent": student.get("consent"),
        "roles": sorted(groups(event)),
    })
