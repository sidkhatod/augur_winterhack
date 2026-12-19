import os
import sys

import boto3
import pytest

ROOT = os.path.dirname(os.path.dirname(__file__))
sys.path.insert(0, os.path.join(ROOT, "backend"))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

os.environ.update({
    "AWS_REGION": "ap-south-1", "AWS_DEFAULT_REGION": "ap-south-1",
    "AWS_ACCESS_KEY_ID": "testing", "AWS_SECRET_ACCESS_KEY": "testing",
    "GUARDRAIL_ID": "", "ALERT_TOPIC_ARN": "", "FEATURES_FUNCTION": "",
    "LLM_API": "hf", "LLM_API_KEY": "hf_test_dummy",
})


@pytest.fixture
def tables():
    from moto import mock_aws

    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="ap-south-1")
        specs = {
            "augur-students": [("student_id", "HASH")],
            "augur-checkins": [("student_id", "HASH"), ("date", "RANGE")],
            "augur-flags": [("institution_id", "HASH"), ("flag_id", "RANGE")],
            "augur-messages": [("student_id", "HASH"), ("ts", "RANGE")],
            "augur-audit": [("audit_id", "HASH")],
        }
        for name, keys in specs.items():
            ddb.create_table(
                TableName=name, BillingMode="PAY_PER_REQUEST",
                KeySchema=[{"AttributeName": k, "KeyType": t} for k, t in keys],
                AttributeDefinitions=[{"AttributeName": k, "AttributeType": "S"} for k, _ in keys],
            )
        from shared import db
        db._ddb = None
        yield ddb
        db._ddb = None


def api_event(route, sub="stu-1", groups="students", body=None, path=None, query=None, institution="demo-campus"):
    import json
    return {
        "routeKey": route,
        "body": json.dumps(body) if body is not None else None,
        "pathParameters": path or {},
        "queryStringParameters": query,
        "requestContext": {"authorizer": {"jwt": {"claims": {
            "sub": sub, "given_name": "Riya", "cognito:groups": f"[{groups}]",
            "custom:institution": institution}}}},
    }
