"""Server-only LangSmith telemetry. Send numeric metrics and fixed labels only."""
import base64
import hashlib
import hmac
import json
import logging
import os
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
        root_time = min(started, max(started-300, float(context["start"])/1000))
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
                      start_time=root_time, inputs={"language":language}, tags=["ripple",op] if op in STAGES else ["ripple"])
        if op == "listen":
            parent["name"]="Ripple · Spoken lesson"
        elif op == "think":
            parent["name"]="Ripple · Typed lesson"
        batch["post"].append(parent)
    batch["post"].append(span)
    if status>=400 or context.get("last",True) or op in ("listen", "think"):
        # A browser can stop mid-turn. Later stages extend the end time.
        end["outputs"]["complete"] = status>=400 or context.get("last",True)
        batch["patch"].append(dict(end,id=str(root),trace_id=str(root),dotted_order=root_order))
    return batch


def publish(data, result, started, status):
    key = os.getenv("LANGSMITH_API_KEY")
    if not key or os.getenv("LANGSMITH_TRACING","").lower() != "true":
        return
    try:
        batch = build_runs(data,result,started,time.time(),status,key)
        request = Request(
            "https://api.smith.langchain.com/runs/batch",
            data=json.dumps(batch).encode(),
            headers={"x-api-key":key,"Content-Type":"application/json"},
        )
        with urlopen(request,timeout=3) as response:
            response.read()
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
