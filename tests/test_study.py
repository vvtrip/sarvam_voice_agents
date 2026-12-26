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
