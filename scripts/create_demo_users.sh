#!/usr/bin/env bash
# Create the two demo logins judges can use: one student, one counsellor.
# Usage: scripts/create_demo_users.sh <student-email> <counsellor-email> '<password>' [stack] [region]
set -euo pipefail
STUDENT_EMAIL=${1:?student email}
COUNSELLOR_EMAIL=${2:?counsellor email}
PASSWORD=${3:?password, 8+ chars with a number and lowercase letter}
STACK=${4:-augur}
REGION=${5:-ap-south-1}

POOL=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" --output text)

make_user () {
  local email=$1 name=$2 group=$3
  aws cognito-idp admin-create-user --region "$REGION" --user-pool-id "$POOL" --username "$email" \
    --user-attributes Name=email,Value="$email" Name=email_verified,Value=true \
      Name=given_name,Value="$name" Name=custom:institution,Value=demo-campus \
    --message-action SUPPRESS >/dev/null || echo "($email already exists)"
  aws cognito-idp admin-set-user-password --region "$REGION" --user-pool-id "$POOL" \
    --username "$email" --password "$PASSWORD" --permanent
  aws cognito-idp admin-add-user-to-group --region "$REGION" --user-pool-id "$POOL" \
    --username "$email" --group-name "$group"
  echo "ready: $email ($group)"
}

make_user "$STUDENT_EMAIL" "Riya" students
make_user "$COUNSELLOR_EMAIL" "Dr. Sen" counsellors
