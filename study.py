"""Page-based study tools. Keep the provider job identifier on the server."""
import base64
import binascii
import time


class StudyError(Exception):
    """Safe, actionable error for the learner."""


def scan(client, data):
    try:
        image = base64.b64decode(data["image"], validate=True)
    except (KeyError, TypeError, binascii.Error):
        raise StudyError("Choose a clear photo of a page.")
    if not image.startswith(b"\xff\xd8\xff") or len(image) > 2000000:
        raise StudyError("Choose a smaller JPEG page.")
    job = client.doc_ai.parse(file=[("page.jpg", image, "image/jpeg")],
                              language=data["source"], output_format="md", auto_orient=True)
    deadline = time.monotonic() + 46
    status = job.status
    while status.lower() in ("pending", "processing", "running", "queued", "in_progress", "started"):
        if time.monotonic() >= deadline:
            raise StudyError("This page is taking too long. Paste the paragraph below.")
        time.sleep(1.5)
        status = client.doc_ai.get_status(job.job_id).status
    if status.lower() not in ("completed", "partially_completed"):
        raise StudyError("Couldn’t read this page. Try a clearer photo or paste the text.")
    result = client.doc_ai.get_results(job.job_id, format="md")
    paragraphs = [block.text.strip() for doc in result.documents for page in doc.pages or []
                  for block in page.blocks or [] if block.text and block.text.strip()]
    if not paragraphs:
        raise StudyError("No text found. Try a closer photo or paste the passage.")
    return {"text": "\n\n".join(paragraphs)[:12000]}


def excerpt(data):
    text = data.get("passage", "")
    if not isinstance(text, str) or len(text) > 1000:
        raise StudyError("Choose a passage of up to 1,000 characters.")
    return text.strip()
