"""CBT library retrieval: Bedrock Knowledge Base when configured, bundled markdown otherwise.

The bundled files in agent/library/ are the same files synced to the Knowledge Base's S3 bucket,
so the demo works even before the Knowledge Base exists.
"""
from __future__ import annotations

import logging
import os
import re

import boto3

from shared import config

log = logging.getLogger("augur")
LIB_DIR = os.path.join(os.path.dirname(__file__), "library")
_docs: dict[str, str] | None = None


def _local_docs() -> dict[str, str]:
    global _docs
    if _docs is None:
        _docs = {}
        for name in sorted(os.listdir(LIB_DIR)):
            if name.endswith(".md"):
                with open(os.path.join(LIB_DIR, name), encoding="utf-8") as f:
                    _docs[name] = f.read()
    return _docs


_word = re.compile(r"[a-z]{3,}")
_STOP = set("""the and for you your are was were but not have has had with this that what when which
who how why can could would should will just like feel feeling felt keep kept after before about
into from they them then than there their been being also very really much more some any all
again every thing things get got make made want know think thinking thought today day days""".split())
# map everyday words to the library's vocabulary
_SYN = {"useless": "worthless label", "stupid": "label", "failing": "fail", "failed": "fail",
        "panic": "panic anxious", "anxiety": "anxious", "nervous": "anxious", "racing": "racing anxious",
        "sleep": "sleep", "insomnia": "sleep", "alone": "lonely loneliness", "lonely": "loneliness",
        "motivation": "activation motivated", "bed": "activation room", "worry": "worry", "worried": "worry",
        "calm": "breathing grounding anxious", "relax": "breathing grounding", "tense": "tension muscle", "tension": "tension muscle", "shoulders": "tension muscle", "worst": "worst catastrophising", "disaster": "worst catastrophising", "scared": "worst anxious", "avoid": "experiment avoidance", "avoiding": "experiment avoidance", "awkward": "experiment social", "backlog": "problem assignments", "deadline": "problem deadlines", "breathe": "breathing"}


def _stems(text: str) -> list[str]:
    out = []
    for w in _word.findall(text.lower()):
        if w in _STOP:
            continue
        out.extend(_SYN.get(w, w).split())
    return [w[:5] for w in out]


def _local_search(query: str, k: int) -> list[dict]:
    import math

    q = set(_stems(query))
    scored = []
    for name, text in _local_docs().items():
        head = text[:900]  # title, what it is, when it helps
        body, top = _stems(text), _stems(head) + _stems(name.replace("-", " "))
        score = sum(math.log1p(body.count(w)) + 2 * math.log1p(top.count(w)) for w in q)
        scored.append((score, name, text))
    scored.sort(reverse=True)
    return [{"source": n, "text": t[:3000]} for s, n, t in scored[:k] if s > 0]


def search(query: str, k: int = 3) -> list[dict]:
    if config.KB_ID:
        try:
            resp = boto3.client("bedrock-agent-runtime", region_name=config.REGION).retrieve(
                knowledgeBaseId=config.KB_ID,
                retrievalQuery={"text": query},
                retrievalConfiguration={"vectorSearchConfiguration": {"numberOfResults": k}},
            )
            out = [{"source": r.get("location", {}).get("s3Location", {}).get("uri", "kb"),
                    "text": r["content"]["text"]} for r in resp.get("retrievalResults", [])]
            if out:
                return out
        except Exception:  # noqa: BLE001
            log.warning("knowledge base retrieve failed; using bundled library")
    return _local_search(query, k)


def technique_names() -> list[str]:
    return [n[:-3] for n in _local_docs() if n.startswith("technique-")]


def title_of(source: str) -> str:
    text = _local_docs().get(source, "")
    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return source.replace("technique-", "").replace(".md", "").replace("-", " ").capitalize()
