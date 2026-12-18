"""Cognito post-confirmation trigger: every self-registered user joins the students group.

Counsellor accounts are created by an admin with scripts/create_counsellor.sh.
"""
import boto3

_cognito = boto3.client("cognito-idp")


def lambda_handler(event, context):
    if event.get("triggerSource") == "PostConfirmation_ConfirmSignUp":
        _cognito.admin_add_user_to_group(
            UserPoolId=event["userPoolId"], Username=event["userName"], GroupName="students"
        )
    return event
