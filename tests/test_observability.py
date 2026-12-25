import json
import unittest
from unittest.mock import patch
from uuid import uuid4

from observability import build_runs, publish


class TracingTests(unittest.TestCase):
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
            result = {"action":"clarify", "speech":"PRIVATE", "text":"PRIVATE", "audio":"PRIVATE"}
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
