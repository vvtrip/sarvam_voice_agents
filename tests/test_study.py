import base64
import unittest
from types import SimpleNamespace as Obj
from unittest.mock import Mock, patch

from api.tutor import respond
from study import StudyError


class PageTests(unittest.TestCase):
    @patch("study.time.sleep")
    def test_scan(self, sleep):
        client = Mock()
        doc = client.doc_ai
        doc.parse.return_value = Obj(job_id="page", status="pending")
        doc.get_status.return_value.status = "completed"
        doc.get_results.return_value.documents = [Obj(pages=[Obj(blocks=[Obj(text=" First "), Obj(text="Second")])])]
        request = dict(op="scan", source="hi-IN", image=base64.b64encode(b"\xff\xd8\xffphoto").decode())
        self.assertEqual(respond(client, request)["text"], "First\n\nSecond")
        self.assertEqual(doc.parse.call_args.kwargs["language"], "hi-IN")
        doc.get_results.assert_called_once_with("page", format="json")
        self.assertEqual(doc.parse.call_args.kwargs["output_format"], "json")
        self.assertRaises(StudyError, respond, client, dict(request, image="invalid"))

    def test_grounded_turn(self):
        client = Mock()
        client.chat.completions.return_value.choices = [Obj(message=Obj(content='{"speech":"Water boils sooner at lower pressure."}'))]
        data = dict(op="think", history=[dict(role="user", content="Why?")], passage="Water on a mountain")
        respond(client, data)
        messages = client.chat.completions.call_args.kwargs["messages"]
        self.assertIn(data["passage"], messages[1]["content"])
        self.assertEqual(messages[-1]["content"], "Why?")
        self.assertRaises(StudyError, respond, client, dict(data, passage="x"*1001))

    def test_compare_uses_the_same_criteria_for_both_tries(self):
        client = Mock()
        client.chat.completions.return_value.choices = [Obj(message=Obj(content='{"ideas":["Steam builds up.","Water gets hotter."]}'))]
        client.decisions.create.return_value.answers = {
            "idea0_try0": Obj(choice="explained", confidence=.9),
            "idea0_try1": Obj(choice="contradicted", confidence=.4),
            "idea1_try0": Obj(choice="missing", confidence=.8),
            "idea1_try1": Obj(choice="explained", confidence=.9),
        }
        data = dict(op="assess", reference="How pressure works", attempts=["Steam", "Steam and heat"])
        checks = respond(client, data)["checks"]
        self.assertEqual(checks[0]["labels"], ["explained", "unclear"])
        self.assertEqual(checks[1]["labels"], ["missing", "explained"])
        questions = client.decisions.create.call_args.kwargs["questions"]
        self.assertEqual(len(questions), 4)
        for i in range(2):
            a, b = questions[f"idea{i}_try0"], questions[f"idea{i}_try1"]
            self.assertEqual(a["criteria"], b["criteria"])
            self.assertIn("Attempt 1", a["instructions"])
            self.assertIn("Attempt 2", b["instructions"])
        self.assertRaises(StudyError, respond, client, dict(data, attempts=["one"]))

    def test_translate(self):
        client = Mock()
        client.text.translate.return_value.translated_text = "पानी"
        data = dict(op="translate", source="en-IN", target="hi-IN", passage="Water")
        self.assertEqual(respond(client, data)["text"], "पानी")
        self.assertEqual(client.text.translate.call_args.kwargs["model"], "mayura:v1")
        self.assertRaises(StudyError, respond, client, dict(data, source="mr-IN"))
        self.assertRaises(StudyError, respond, client, dict(data, target="bad"))
