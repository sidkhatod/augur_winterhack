"""Wipe and re-seed the synthetic demo cohort into the deployed tables. Idempotent: run it before every take.

    python scripts/seed_demo.py --stack augur          # reads table names from the stack outputs
"""
import argparse
import os
import sys
from datetime import date, datetime, timedelta, timezone

import boto3
from boto3.dynamodb.conditions import Key

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from demo_data import generate  # noqa: E402
from shared.db import to_ddb  # noqa: E402


def outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    out = cfn.describe_stacks(StackName=stack)["Stacks"][0]["Outputs"]
    return {o["OutputKey"]: o["OutputValue"] for o in out}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", default="augur")
    ap.add_argument("--region", default="ap-south-1")
    a = ap.parse_args()

    o = outputs(a.stack, a.region)
    ddb = boto3.resource("dynamodb", region_name=a.region)
    students, checkins, flags = (ddb.Table(o["StudentsTable"]), ddb.Table(o["CheckInsTable"]),
                                 ddb.Table(o["FlagsTable"]))
    today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    data = generate(today)
    ids = {s["student_id"] for s in data["students"]}

    # wipe previous demo rows
    for sid in ids:
        for r in checkins.query(KeyConditionExpression=Key("student_id").eq(sid))["Items"]:
            checkins.delete_item(Key={"student_id": sid, "date": r["date"]})
    for f in flags.query(KeyConditionExpression=Key("institution_id").eq(data["institution_id"]))["Items"]:
        if f.get("student_id") in ids:
            flags.delete_item(Key={"institution_id": f["institution_id"], "flag_id": f["flag_id"]})

    with students.batch_writer() as b:
        for s in data["students"]:
            b.put_item(Item=to_ddb(s))
    with checkins.batch_writer() as b:
        for r in data["checkins"]:
            b.put_item(Item=to_ddb(r))
    for i, f in enumerate(data["flags"]):
        created = (datetime.now(timezone.utc) - timedelta(days=6)).isoformat(timespec="microseconds")
        flags.put_item(Item=to_ddb({"institution_id": data["institution_id"], "flag_id": f"{created}#seed{i}",
                                    "status": "open", "created_at": created, **f}))
    print(f"seeded {len(data['students'])} students, {len(data['checkins'])} check-ins, "
          f"{len(data['flags'])} prior flags for {data['institution_id']} (as of {date.isoformat(today)})")
    print("Now press 'Run insights now' in the counsellor dashboard.")


if __name__ == "__main__":
    main()
