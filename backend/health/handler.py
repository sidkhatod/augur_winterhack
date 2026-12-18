from shared.http import handle, respond, user_id


@handle
def lambda_handler(event, context):
    return respond(200, {"ok": True, "user": user_id(event)})
