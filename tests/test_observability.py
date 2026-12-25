import json
import unittest
from unittest.mock import patch
from uuid import uuid4

from observability import build_runs, publish


class TracingTests(unittest.TestCase):
    def test_browser_clock_ahead_preserves_root_order_on_speech_completion(self):
        trace = {"id":str(uuid4()),"start":1700000000046,"first":True,"last":False}
        root = build_runs({"op":"think","trace":trace},{},1700000000,1700000001,200,"test")["post"][0]
        partial = build_runs({"op":"think","trace":trace},{},1700000000,1700000001,200,"test")
        self.assertFalse(any("end_time" in update for update in partial["patch"]))
        trace.update(first=False,last=True)
        patch = build_runs({"op":"speak","trace":trace},{},1700000003,1700000004,200,"test")["patch"][0]
        self.assertEqual(root["dotted_order"],patch["dotted_order"])
        self.assertTrue(patch["outputs"]["complete"])
        self.assertEqual(root["start_time"],1700000000)

    def test_default_lessons_use_question_title_and_current_input(self):
        initial = "How do fireflies glow?"
        for op in ("think","listen"):
            data = {"op":op, "trace":{},
                    "history":[{"role":"user","content":initial}],"audio":"PRIVATE"}
            batch = build_runs(data, {"text":initial}, 1700000000, 1700000001, 200, "test")
            self.assertEqual(batch["post"][0]["name"], initial)
            self.assertEqual(batch["post"][0]["inputs"]["question"], initial)
            self.assertNotIn("PRIVATE",json.dumps(batch))

        data = {"op":"think","trace":{"opening":initial},
                "history":[{"role":"assistant","content":"PRIVATE"},
                           {"role":"user","content":"How about in winter?"}]}
        batch = build_runs(data, {}, 1700000000,1700000001,200,"test")
        self.assertEqual(batch["post"][0]["name"],initial)
        self.assertEqual(batch["post"][0]["inputs"]["question"],"How about in winter?")
        self.assertNotIn("PRIVATE",json.dumps(batch))

    def test_private_values_are_masked_when_logging_a_turn(self):
        question="Please explain sales to jane@example.com or +91 1234567890"
        data={"op":"think", "history":[{"role":"user","content":question}]}
        batch=build_runs(data,{"speech":"Email jane@example.com for details."},1,2,200,"test")
        self.assertNotIn("jane@example.com",json.dumps(batch))
        self.assertNotIn("1234567890",json.dumps(batch))
        self.assertIn("[email]",batch["post"][-1]["outputs"]["answer"])

    def test_linked_operations_only_include_safe_metadata(self):
        trace_id = str(uuid4())
        spans = []
        for i, op in enumerate(["listen", "think", "speak", "speak"]):
            data = {
                "op": op, "language":"en-IN", "audio":"PRIVATE", "speech":"PRIVATE",
                "trace":{"id":trace_id,"start":1700000000000,"first":i==0,"last":i==3},
                "history":[{"content":"PRIVATE"}],
                "memories":{"cards":["PRIVATE"]},
            }
            result = {"action":"clarify", "speech":"A spoken answer", "text":"A voice question", "audio":"PRIVATE"}
            batch = build_runs(data, result, 1700000000+i, 1700000001+i, 200, "test")
            self.assertNotIn("PRIVATE", json.dumps(batch))
            spans.append(batch["post"][-1])
        self.assertEqual(len({s["trace_id"] for s in spans}), 1)
        self.assertEqual(spans[1]["outputs"]["action"],"clarify")
        self.assertEqual(batch["patch"][0]["id"], spans[0]["parent_run_id"])

    @patch.dict("os.environ", {"LANGSMITH_API_KEY":"test", "LANGSMITH_TRACING":"true"})
    @patch("observability.urlopen", side_effect=TimeoutError)
    def test_langsmith_failure_does_not_break_a_lesson(self, send):
        publish({"op":"think"}, {}, 1700000000, 502)
        send.assert_called_once()
        self.assertNotIn("test", send.call_args.args[0].data.decode())


    @patch.dict("os.environ", {"LANGSMITH_API_KEY":"test", "LANGSMITH_FEEDBACK_DATASET":"private"})
    @patch("observability.urlopen")
    def test_batch_ratings_exclude_lesson_and_block_modified_receipts(self, send):
        from observability import receipt, save_feedback
        token = receipt({"speaker":"test-voice","language":"en-IN","characters":42})
        data = {"receipt":token,"rating":"Too fast","speed":1.25,"wait_ms":1300,
                "text":"PRIVATE","audio":"PRIVATE","dataset_id":"untrusted"}
        self.assertTrue(save_feedback(data)["saved"])
        content = send.call_args.args[0].data.decode()
        self.assertNotIn("PRIVATE", content)
        self.assertEqual(json.loads(content)["dataset_id"], "private")
        self.assertEqual(json.loads(content)["outputs"]["rating"], "Too fast")
        data["receipt"] = "AAAA"+token[4:]
        with self.assertRaises(ValueError):
            save_feedback(data)
        send.assert_called_once()
