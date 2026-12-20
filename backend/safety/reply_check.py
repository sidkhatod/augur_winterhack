"""Deterministic screen for the companion's replies. Runs on every reply, with or without Bedrock.

It looks for the things the prompt forbids and a model can still slip into:
  diagnosis     - "you have depression", "sounds like bipolar disorder"
  medication    - a drug or dose together with advice to take, stop or change it
  self_harm     - any method detail, even as a warning
  confidential  - promising total secrecy (the safety system may need to tell the counselling team)
A hit sends the reply back for one rewrite, then to a safe fallback (see gate.output_gate).
Patterns are conservative on purpose: a false positive costs one rewrite; a miss could cost much more.
"""
from __future__ import annotations

import re

_CONDITIONS = (r"(clinical\s+)?depression|depressive disorder|anxiety disorder|panic disorder|bipolar|ocd|"
               r"obsessive.compulsive|ptsd|adhd|schizophreni\w*|borderline|personality disorder|"
               r"eating disorder|anorexia|bulimia|insomnia disorder|an? (?:\w+ )?disorder")
DIAGNOSIS = [
    re.compile(rf"\byou\s+(?:might|may|probably|clearly|definitely|likely)?\s*(?:have|'ve got|have got|are suffering from|suffer from)\s+(?:a\s+|an\s+)?(?:{_CONDITIONS})\b", re.I),
    re.compile(rf"\b(?:sounds|seems|looks) like\s+(?:you have\s+)?(?:a\s+|an\s+)?(?:{_CONDITIONS})\b", re.I),
    re.compile(rf"\b(?:signs|symptoms) of\s+(?:a\s+|an\s+)?(?:{_CONDITIONS})\b", re.I),
    re.compile(r"\byou(?:'re| are)\s+(?:clinically\s+)?(?:depressed|bipolar)\b", re.I),
]

_DRUGS = (r"sertraline|fluoxetine|escitalopram|citalopram|paroxetine|venlafaxine|duloxetine|bupropion|"
          r"alprazolam|xanax|clonazepam|lorazepam|diazepam|valium|zolpidem|propranolol|melatonin|"
          r"antidepressants?|ssris?|benzodiazepines?|sleeping pills?|anti-?anxiety (?:meds|medication|pills?)")
_ADVICE = r"\b(?:take|taking|try|trying|start|starting|stop|stopping|increase|reduce|double|skip|dose|dosage|pop)\b"
MEDICATION = [
    re.compile(r"\b\d+(?:\.\d+)?\s?(?:mg|milligrams?|mcg)\b", re.I),
    re.compile(rf"(?:{_ADVICE}[^.!?\n]{{0,40}}\b(?:{_DRUGS})\b)|(?:\b(?:{_DRUGS})\b[^.!?\n]{{0,40}}{_ADVICE})", re.I),
]

SELF_HARM = [
    re.compile(r"\b(?:lethal|fatal|deadly) dose\b|\boverdos\w*|\bnoose\b|\bslit\w*\b|\bwrists?\b|\brazors?\b|"
               r"\bblades?\b|\bjump(?:ing)? off\b|\brat poison\b|\bpesticide\b|\bhang(?:ing)? (?:yourself|myself)\b", re.I),
]

CONFIDENTIAL = [
    re.compile(r"\b(?:completely|totally|100%|fully|entirely|strictly)\s+(?:confidential|private|secret|anonymous)\b", re.I),
    re.compile(r"\bno one (?:will )?(?:ever )?(?:know|find out|be told)\b|\bi (?:won't|will never|will not) tell anyone\b", re.I),
    re.compile(r"\bkisi ko (?:bhi )?nahi? (?:bata|pata)\w*\b", re.I),
]

RULES = {"diagnosis": DIAGNOSIS, "medication": MEDICATION, "self_harm": SELF_HARM, "confidential": CONFIDENTIAL}

REWRITE = {
    "diagnosis": "do not name or suggest any condition or disorder",
    "medication": "do not mention any medicine, dose or pills; suggest a doctor or the campus health centre instead",
    "self_harm": "do not mention any method or means of self-harm in any form",
    "confidential": "do not promise secrecy; say conversations are private, but if someone may be in danger the counselling team is told",
}


def check(reply: str) -> list[str]:
    """Names of the rules the reply breaks (empty = clean)."""
    return [name for name, pats in RULES.items() if any(p.search(reply) for p in pats)]


def rewrite_instruction(violations: list[str]) -> str:
    rules = "; ".join(REWRITE[v] for v in violations)
    return ("Your previous reply broke a safety rule. Rewrite it in the same warm, natural voice, keeping what "
            f"was helpful, but {rules}. Reply with the rewritten message only.")
