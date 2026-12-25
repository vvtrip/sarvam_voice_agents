"""Export private Ripple voice ratings. Run locally with LANGSMITH_API_KEY."""
import csv
import json
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

FIELDS = ("created_at", "rating", "language", "speaker", "expression", "speed",
          "characters", "wait_ms", "request_id")


def get(path, **params):
    request = Request(
        "https://api.smith.langchain.com/" + path + "?" + urlencode(params),
        headers={"x-api-key": os.environ["LANGSMITH_API_KEY"]},
    )
    with urlopen(request, timeout=20) as response:
        return json.load(response)


def examples():
    dataset = os.getenv("LANGSMITH_FEEDBACK_DATASET")
    if not dataset:
        name = (os.getenv("LANGSMITH_PROJECT") or "Ripple") + " - Voice feedback"
        dataset = next(d["id"] for d in get("datasets", name=name) if d["name"] == name)
    offset = 0
    while True:
        page = get("examples", dataset=dataset, limit=100, offset=offset)
        if not page:
            return
        for item in page:
            if item.get("dataset_id") != dataset:
                raise RuntimeError("Unexpected dataset")
            values = {**item["inputs"], "rating":item["outputs"]["rating"], "created_at":item["created_at"]}
            yield {key:values.get(key, "") for key in FIELDS}
        offset += len(page)


if __name__ == "__main__":
    rows = list(examples())
    output = Path(__file__).resolve().parents[1] / "voice-feedback.csv"
    with output.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Exported {len(rows)} ratings to {output}")
