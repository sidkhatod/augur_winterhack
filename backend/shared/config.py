"""Runtime configuration, read once from environment variables set by the SAM template.

No IDs or ARNs live in code: every one comes from a SAM parameter, so the public
repo never carries account-specific values.
"""
import os

REGION = os.environ.get("AWS_REGION", "ap-south-1")

# Models (Bedrock inference profile IDs)
CHAT_MODEL_ID = os.environ.get("CHAT_MODEL_ID", "openai/gpt-oss-120b:fastest")
FAST_MODEL_ID = os.environ.get("FAST_MODEL_ID", CHAT_MODEL_ID)  # extraction, classifier, SOAP

# Bedrock resources created in the console
KB_ID = os.environ.get("KB_ID", "")
GUARDRAIL_ID = os.environ.get("GUARDRAIL_ID", "")
GUARDRAIL_VERSION = os.environ.get("GUARDRAIL_VERSION", "DRAFT")

# DynamoDB tables
STUDENTS_TABLE = os.environ.get("STUDENTS_TABLE", "augur-students")
CHECKINS_TABLE = os.environ.get("CHECKINS_TABLE", "augur-checkins")
FLAGS_TABLE = os.environ.get("FLAGS_TABLE", "augur-flags")
MESSAGES_TABLE = os.environ.get("MESSAGES_TABLE", "augur-messages")
AUDIT_TABLE = os.environ.get("AUDIT_TABLE", "augur-audit")

# Escalation
ALERT_TOPIC_ARN = os.environ.get("ALERT_TOPIC_ARN", "")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "")     # SES-verified sender for check-in reminders
APP_URL = os.environ.get("APP_URL", "")               # link in reminder emails
CAMPUS_EMERGENCY_NUMBER = os.environ.get("CAMPUS_EMERGENCY_NUMBER", "")  # e.g. the counselling centre's 24x7 line
DEFAULT_INSTITUTION = os.environ.get("DEFAULT_INSTITUTION", "demo-campus")

# Tunables
HISTORY_MESSAGES = int(os.environ.get("HISTORY_MESSAGES", "20"))
MESSAGE_TTL_DAYS = int(os.environ.get("MESSAGE_TTL_DAYS", "30"))
LLM_TIMEOUT_SECONDS = float(os.environ.get("LLM_TIMEOUT_SECONDS", "20"))
LLM_MAX_RETRIES = int(os.environ.get("LLM_MAX_RETRIES", "2"))  # 429s honour retry-after (free tiers)
