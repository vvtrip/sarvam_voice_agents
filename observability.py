"""Server-only lesson traces and signed voice feedback."""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import time
import uuid
from datetime import datetime, timezone
from urllib.request import Request, urlopen

STAGES = {
    "listen": "Transcribe microphone",
    "think": "Choose teaching action",
    "speak": "Generate speech",
    "topics": "Suggest questions",
}
ACTIONS = ("teach", "assess", "clarify", "practice", "review")


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")


def question_text(value, limit=900):
    if not isinstance(value, str):
        return ""
    text = " ".join(value[:limit+256].split())
    text = re.sub(r"[^\s@]+@[^\s@]+", "[email]", text)
    text = re.sub(r"(?<!\w)\+?\d[\d ()-]{7,}\d", "[number]", text)
    return re.sub(r"(?i)\b(?:sk-|lsv2_|Bearer\s+)\S+", "[secret]", text)[:limit]


def build_runs(data, result, started, ended, status, secret):
    op = data.get("op")
    name = STAGES.get(op, "Invalid request")
    context = data.get("trace") or {}
    root_time = started
    root = uuid.uuid4()
    if isinstance(context, dict) and context.get("id"):
        # Namespace browser IDs so a visitor cannot update arbitrary LangSmith runs.
        seed = uuid.UUID(context["id"]).bytes
        digest = hmac.digest(secret.encode(), seed, hashlib.sha256)
        root = uuid.UUID(bytes=digest[:16], version=4)
        # Child requests must use exactly the same parent dotted order even if
        # the browser clock is slightly ahead of the first function instance.
        browser_start = float(context["start"])/1000
        if abs(browser_start-started) <= 300:
            root_time = browser_start
    root_order = stamp(root_time)+str(root)
    child = uuid.uuid4()
    language = data.get("language", "en-IN")
    if language not in ('en-IN','hi-IN','mr-IN','ta-IN','te-IN','bn-IN','gu-IN','kn-IN','ml-IN','pa-IN','od-IN'):
        language = "unknown"
    metrics = {"language":language}
    outputs = {"status":status, "duration_ms":round((ended-started)*1000)}
    if op == "think":
        metrics["history_turns"] = len(data.get("history") or [])
        action = result.get("action")
        outputs["action"] = action if action in ACTIONS else "unknown"
        outputs["review_card"] = bool(result.get("memory"))
        outputs["reply_chars"] = len(result.get("speech", ""))
    if op == "listen":
        metrics["audio_bytes"] = len(data.get("audio", ""))*3//4
        outputs["transcript_chars"] = len(result.get("text",""))
    if op == "speak":
        metrics["characters"] = len(data.get("speech",""))
        outputs["audio_bytes"] = len(result.get("audio",""))*3//4
    if op == "topics":
        outputs["questions"] = len(result.get("questions",[]))
    # Trace each new turn once. No audio, previous lesson history or saved cards.
    current = ""
    opening = question_text(context.get("opening"))
    if op == "listen":
        current = question_text(result.get("text"))
        if current:
            outputs["transcript"] = current
    elif op == "think":
        history = data.get("history") or []
        if isinstance(history,list) and history and isinstance(history[-1],dict) and history[-1].get("role")=="user":
            current = question_text(history[-1].get("content"))
            metrics["question"] = current
        if status < 400 and result.get("speech"):
            outputs["answer"] = question_text(result["speech"], limit=1800)
    elif op == "speak" and result.get("answer"):
        # Verified by the API handler. No raw client text or audio belongs in outputs.
        outputs["answer"] = question_text(result["answer"], limit=1800)
    opening = opening or current
    title = (opening[:92]+"…") if len(opening)>96 else opening
    details = {"language":language}
    if opening and op in ("listen","think"):
        details["first_question"] = opening
        details["question"] = current or opening
    project = os.getenv("LANGSMITH_PROJECT") or "Ripple"
    common = {"session_name":project, "trace_id":str(root), "run_type":"chain"}
    span = dict(common, id=str(child), name=name, parent_run_id=str(root),
                dotted_order=root_order+"."+stamp(started)+str(child),
                start_time=started, end_time=ended, inputs=metrics, outputs=outputs)
    end = {"end_time":ended,"outputs":{"last_stage":name,"status":status}}
    if status>=400:
        span["error"]=end["error"]=f"{name} failed (HTTP {status})"
    batch = {"post":[],"patch":[]}
    if context.get("first",True):
        parent = dict(common, id=str(root), name="Ripple · "+name, dotted_order=root_order,
                      start_time=started, inputs=details, tags=["ripple",op] if op in STAGES else ["ripple"])
        if op == "listen":
            parent["name"]="Ripple · Spoken lesson"
        elif op == "think":
            parent["name"]="Ripple · Typed lesson"
        if title:
            parent["name"]=title
        batch["post"].append(parent)
    batch["post"].append(span)
    # LangSmith can retain the first end_time; only close a trace once.
    final = status>=400 or context.get("last",True) or (op=="listen" and not result.get("text"))
    patch = {}
    # Keep the full answer when the final TTS patch replaces the root outputs.
    # Also record it before playback in case the learner interrupts the tutor.
    if outputs.get("answer"):
        end["outputs"]["answer"] = outputs["answer"]
        if not final:
            if context.get("first",True):
                parent["outputs"] = {"answer":outputs["answer"]}
            else:
                patch["outputs"] = {"answer":outputs["answer"]}
    if final:
        end["outputs"]["complete"] = True
        patch.update(end)
    if title and op in ("think","listen") and not context.get("first",True):
        patch.update(name=title,inputs=details)
    if patch:
        batch["patch"].append(dict(patch,id=str(root),trace_id=str(root),dotted_order=root_order))
    return batch


def send_trace(key, method, route, payload):
    request = Request(
        "https://api.smith.langchain.com/runs"+route, method=method,
        data=json.dumps(payload).encode(),
        headers={"x-api-key":key,"Content-Type":"application/json"},
    )
    with urlopen(request,timeout=3) as response:
        response.read()


def publish(data, result, started, status):
    key = os.getenv("LANGSMITH_API_KEY")
    if not key or os.getenv("LANGSMITH_TRACING","").lower() != "true":
        return
    try:
        batch = build_runs(data,result,started,time.time(),status,key)
        # The batch endpoint rejects the entire batch if a PATCH has no
        # end_time. Only the single-run endpoint accepts open-turn updates.
        partial = [update for update in batch["patch"] if "end_time" not in update]
        batch["patch"] = [update for update in batch["patch"] if "end_time" in update]
        send_trace(key,"POST","/batch",batch)
        for update in partial:
            send_trace(key,"PATCH","/"+update["id"],update)
    except Exception as exc:
        logging.warning("Trace unavailable: %s %s",type(exc).__name__,getattr(exc,"code",""))

RATINGS = ("Clear and natural", "Awkward pauses", "Pronunciation issue", "Too fast")


def receipt(metadata):
    """Only sign metadata chosen by the server for this generated clip."""
    key = os.getenv("LANGSMITH_API_KEY")
    if not key or not os.getenv("LANGSMITH_FEEDBACK_DATASET"):
        return None
    body = json.dumps(dict(metadata, issued=int(time.time()), clip=str(uuid.uuid4()))).encode()
    signature = hmac.digest(key.encode(), b"feedback:"+body, "sha256")
    return base64.urlsafe_b64encode(signature+body).decode()


def save_feedback(data):
    # Never accept arbitrary comments, lesson text, or a destination from the client.
    token = data.get("receipt")
    if not isinstance(token, str) or len(token)>1600:
        raise ValueError("Missing voice receipt")
    raw = base64.urlsafe_b64decode(token)
    signature, body = raw[:32], raw[32:]
    expected = hmac.digest(os.environ["LANGSMITH_API_KEY"].encode(), b"feedback:"+body, "sha256")
    if not hmac.compare_digest(signature, expected):
        raise ValueError("Invalid voice sample.")
    details = json.loads(body)
    rating = data.get("rating")
    if rating not in RATINGS or not 0 <= time.time()-details.pop("issued") < 86400:
        raise ValueError("Invalid rating or expired clip.")
    for field, maximum in (("speed",2),("wait_ms",120000)):
        value = data.get(field)
        if type(value) not in (int, float) or not 0 < value <= maximum:
            raise ValueError("Invalid timing.")
        details[field] = value
    example = {
        "id": details.pop("clip"),
        "dataset_id":os.environ["LANGSMITH_FEEDBACK_DATASET"],
        "inputs":details,
        "outputs":{"rating":rating},
    }
    request = Request("https://api.smith.langchain.com/examples",
                      data=json.dumps(example).encode(),
                      headers={"x-api-key":os.environ["LANGSMITH_API_KEY"],"Content-Type":"application/json"})
    with urlopen(request,timeout=8) as response:
        response.read()
    return {"saved":True}
