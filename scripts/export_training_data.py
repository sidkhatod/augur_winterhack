"""Export counsellor-labelled flags as a training set for the Phase 3 learned risk model.

Only students who opted in to "model_improvement" are included. Student IDs are replaced by a
salted hash, and no free text (journals, chat) is exported: only numeric signals and labels.

    python scripts/export_training_data.py --stack augur --salt "<random string>" --out training-data.csv
"""
import argparse
import csv
import hashlib
import os
import sys
from datetime import date, timedelta

import boto3
from boto3.dynamodb.conditions import Key

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from insights.trend import SIGNALS, build_reports  # noqa: E402
from shared.db import from_ddb  # noqa: E402

LABEL = {"confirmed": 1, "already_in_care": 1, "not_a_concern": 0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", default="augur")
    ap.add_argument("--region", default="ap-south-1")
    ap.add_argument("--institution", default="demo-campus")
    ap.add_argument("--salt", required=True)
    ap.add_argument("--out", default="training-data.csv")
    a = ap.parse_args()

    cfn = boto3.client("cloudformation", region_name=a.region)
    o = {x["OutputKey"]: x["OutputValue"] for x in cfn.describe_stacks(StackName=a.stack)["Stacks"][0]["Outputs"]}
    ddb = boto3.resource("dynamodb", region_name=a.region)
    students, checkins, flags = (ddb.Table(o["StudentsTable"]), ddb.Table(o["CheckInsTable"]),
                                 ddb.Table(o["FlagsTable"]))

    rows = []
    for f in map(from_ddb, flags.query(KeyConditionExpression=Key("institution_id").eq(a.institution))["Items"]):
        if f.get("status") != "closed" or f.get("outcome") not in LABEL:
            continue
        s = from_ddb(students.get_item(Key={"student_id": f["student_id"]}).get("Item") or {})
        if not (s.get("consent") or {}).get("model_improvement"):
            continue
        at = date.fromisoformat((f.get("evaluated_on") or f["created_at"])[:10])
        hist = [from_ddb(i) for i in checkins.query(
            KeyConditionExpression=Key("student_id").eq(f["student_id"])
            & Key("date").between((at - timedelta(days=20)).isoformat(), at.isoformat()))["Items"]]
        rep = build_reports(hist, at)
        row = {"pid": hashlib.sha256((a.salt + f["student_id"]).encode()).hexdigest()[:16],
               "as_of": at.isoformat(), "flag_kind": f.get("kind"), "flag_tier": f.get("tier"),
               "label": LABEL[f["outcome"]], "checkins_21d": rep["engagement"]["checkins_21d"],
               "days_since_checkin": rep["engagement"]["days_since_checkin"]}
        for sig in SIGNALS:
            r = rep[sig]
            row.update({f"{sig}_recent": r.get("recent_mean"), f"{sig}_baseline": r.get("baseline_mean"),
                        f"{sig}_slope": r.get("slope"), f"{sig}_mw_lower_p": r.get("mw_lower_p")})
        rows.append(row)

    if not rows:
        print("No consented, labelled flags yet. Close flags with an outcome in the dashboard first.")
        return
    with open(a.out, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {len(rows)} labelled examples to {a.out}")


if __name__ == "__main__":
    main()
