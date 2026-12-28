"""Dictation routing and cost limits with a fake Sarvam client."""
import base64
from io import BytesIO
import unittest
from unittest.mock import Mock, patch
import wave

from api.tutor import handler, respond
from study import StudyError


def wav(frames=8000):
    output = BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setparams((1, 2, 16000, 0, "NONE", ""))
        writer.writeframes(bytes(frames * 2))
    return base64.b64encode(output.getvalue()).decode()


class DictationTests(unittest.TestCase):
    def test_clean_note_uses_dictate_once_without_a_tutor_call(self):
        client = Mock()
        client.dictate.transcribe.return_value = Mock(text="Pressure raises the boiling point.", transcript="Uh, pressure...")
        result = respond(client, dict(op="dictate", audio=wav(480000), language="hi-IN"))
        self.assertEqual(result, {"text":"Pressure raises the boiling point."})
        client.dictate.transcribe.assert_called_once()
        params = client.dictate.transcribe.call_args.kwargs
        self.assertEqual(params["mode"], "codemix")
        self.assertEqual(params["style"], {"preset":"clean"})
        self.assertEqual(params["language_code"], "hi-IN")
        self.assertEqual(params["request_options"]["max_retries"], 0)
        self.assertEqual(params["file"][1][:4], b"RIFF")
        client.speech_to_text.transcribe.assert_not_called()
        client.chat.completions.assert_not_called()

    def test_missing_audio_invalid_language_and_long_recordings_never_billed(self):
        client = Mock()
        for clip in ("", "nonsense", wav(0), wav(480001), wav()[:-12]):
            with self.assertRaises(StudyError):
                respond(client, dict(op="dictate",audio=clip))
        with self.assertRaises(StudyError):
            respond(client, dict(op="dictate",audio=wav(),language="bad"))
        client.dictate.transcribe.assert_not_called()

    def test_sdk_serializes_one_clip_without_using_the_network(self):
        import httpx
        from sarvamai import SarvamAI
        requests = []

        def fake(request):
            requests.append(request)
            return httpx.Response(200,json={
                "model":"test", "request_id":"test", "language_code":"en-IN",
                "text":"A note.", "transcript":"a note", "corrections":[], "degraded":None,
                "usage":{"audio_duration_s":0.5,"words":2,"llm_input_tokens":0,"llm_output_tokens":0},
            })

        with httpx.Client(transport=httpx.MockTransport(fake)) as http:
            client = SarvamAI(api_subscription_key="stub",httpx_client=http)
            result = respond(client,dict(op="dictate",audio=wav(),language="en-IN"))
        self.assertEqual(result,{"text":"A note."})
        self.assertEqual(len(requests),1)
        request = requests[0]
        self.assertTrue(request.url.path.endswith("/dictate"))
        self.assertIn(b"RIFF",request.content)
        self.assertIn(b"clean",request.content)
        self.assertIn(b"codemix",request.content)

    def test_odia_mapping_and_raw_fallback(self):
        client = Mock()
        client.dictate.transcribe.return_value = Mock(text="",transcript="My words.")
        result = respond(client,dict(op="dictate",language="od-IN",audio=wav()))
        self.assertEqual(client.dictate.transcribe.call_args.kwargs["language_code"],"or-IN")
        self.assertEqual(result["text"],"My words.")

    @patch("api.tutor.publish")
    def test_private_note_is_not_traced(self, publish):
        server = Mock(trace_data={"op":"dictate","audio":"private"},trace_start=1)
        handler.reply(server,200,{"text":"private"})
        publish.assert_not_called()
