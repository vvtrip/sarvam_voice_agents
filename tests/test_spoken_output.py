import json
import os
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from api.tutor import InvalidLesson, parse_lesson, respond, handler
from observability import build_runs, publish
from study import StudyError

# The quoted thread is a model continuation, not a second part of the lesson.
HINDI = "महँगाई बढ़ने पर उतने ही पैसों में पहले से कम चीज़ें मिलती हैं।"
LEAK = '","thread":{"takeaway":"हर नोट की purchasing power कम हो जाती है।","difficulty":"inflation mechanism","anchor":"रोटी","switched":false}}'


class SpeechBoundaryTests(unittest.TestCase):
    def test_plain_retry_does_not_read_lesson_state_aloud(self):
        for tail in (LEAK, LEAK.replace('"',r'\"'), ', thread: {takeaway: "internal"}',
                     '\n“difficulty”: “inflation mechanism”'):
            with self.subTest(tail=tail):
                self.assertEqual(parse_lesson(HINDI+tail, plain=True)["speech"], HINDI)

    def test_nested_and_broken_json_only_expose_the_explanation(self):
        clean = json.dumps({"speech": HINDI, "thread":{"anchor":"रोटी"}},ensure_ascii=False)
        self.assertEqual(parse_lesson(clean)["thread"]["anchor"],"रोटी")
        for raw in (json.dumps({"speech":HINDI+LEAK}),json.dumps({"reply":HINDI+LEAK}),
                    '{"action":"teach","speech":"'+HINDI+'","thread":{"switched":',
                    json.dumps(clean), '\x60\x60\x60json\n'+clean+'\n\x60\x60\x60'):
            turn = parse_lesson(raw)
            self.assertEqual(turn["speech"],HINDI)
            self.assertNotIn("inflation mechanism",str(turn))
        for raw in ('"thread":{"takeaway":"hidden"}', '{"memory":{"answer":"hidden"}}',
                    '{"speech":"unfinished', '{"speech":"{\\"action\\":\\"teach\\"}"}'):
            with self.assertRaises(InvalidLesson):
                parse_lesson(raw,plain=True)

    def test_programming_terms_and_normal_quotes_are_preserved(self):
        speech='A thread is like a worker. The word "memory" means storage. Use {"key": 3}.'
        self.assertEqual(parse_lesson(speech,plain=True)["speech"],speech)

    @patch.dict(os.environ, {"SARVAM_TTS_MODEL":"test","SARVAM_API_KEY":"test"})
    def test_failed_json_then_hindi_fallback_is_clean_in_chat_and_voice(self):
        client=Mock()
        def answer(s):
            return Mock(choices=[Mock(message=Mock(content=s))])
        client.chat.completions.side_effect=[answer('{"action":"teach"}'),answer(HINDI+LEAK)]
        res=respond(client,{"op":"think","language":"hi-IN","history":[{"role":"user","content":"महँगाई क्या है?"}]})
        self.assertEqual(res["speech"],HINDI)
        self.assertEqual(len(client.chat.completions.call_args_list),2)
        client.text_to_speech.convert.return_value=Mock(audios=["wav"],warnings=[],request_id="test")
        respond(client,{"op":"speak","speech":res["speech"],"language":"hi-IN"})
        self.assertEqual(client.text_to_speech.convert.call_args.kwargs["text"],HINDI)
        with self.assertRaises(StudyError):
            respond(client,{"op":"speak","speech":HINDI+LEAK,"language":"hi-IN"})
        client.text_to_speech.convert.assert_called_once()


class LessonOutputTests(unittest.TestCase):
    def test_partial_thinking_and_final_speech_both_have_the_full_masked_answer(self):
        answer = ("The wind pushes the sail. "*45)+"Email user@example.com to ask. End."
        ctx = dict(id=str(uuid4()),start=1700000000000,first=False,last=False)
        batch = build_runs(dict(op="think",trace=ctx),dict(speech=answer,thread={"anchor":"PRIVATE"}),
                           1700000001,1700000002,200,"test")
        root = batch["patch"][0]
        self.assertNotIn("end_time",root)
        self.assertIn("[email]",root["outputs"]["answer"])
        self.assertTrue(root["outputs"]["answer"].endswith("End."))
        self.assertNotIn("PRIVATE",json.dumps(batch))
        ctx.update(last=True)
        final = build_runs(dict(op="speak",trace=ctx),dict(audio="PRIVATE",answer=answer),
                           1700000004,1700000005,200,"test")
        self.assertEqual(final["patch"][0]["id"],root["id"])
        self.assertEqual(final["patch"][0]["outputs"]["answer"],root["outputs"]["answer"])
        self.assertTrue(final["patch"][0]["outputs"]["complete"])
        self.assertNotIn("user@example.com",json.dumps(final))
        self.assertNotIn("PRIVATE",json.dumps(final))

    @patch.dict(os.environ,{"LANGSMITH_API_KEY":"test","LANGSMITH_TRACING":"true"})
    @patch("observability.urlopen")
    def test_batches_only_close_completed_runs_and_preserve_answer_on_voice_turns(self,send):
        def sent(index):
            request=send.call_args_list[index].args[0]
            return request.get_method(),json.loads(request.data)
        trace=dict(id=str(uuid4()),start=1700000000000,first=True,last=False)
        publish(dict(op="think",trace=trace),dict(speech=HINDI),1700000000,200)
        method,batch=sent(0)
        self.assertEqual(method,"POST")
        self.assertEqual(batch["post"][0]["outputs"]["answer"],HINDI)
        self.assertEqual(batch["patch"],[])
        self.assertNotIn("end_time",batch["post"][0])
        trace.update(first=False)
        publish(dict(op="think",trace=trace),dict(speech=HINDI),1700000000,200)
        self.assertEqual(sent(1)[1]["patch"],[])
        method,update=sent(2)
        self.assertEqual(method,"PATCH")
        self.assertNotIn("end_time",update)
        self.assertEqual(update["outputs"]["answer"],HINDI)
        trace.update(last=True)
        publish(dict(op="speak",trace=trace),dict(answer=HINDI),1700000000,200)
        method,batch=sent(3)
        self.assertEqual(method,"POST")
        self.assertIn("end_time",batch["patch"][0])
        self.assertEqual(batch["patch"][0]["outputs"]["answer"],HINDI)

    @patch.dict(os.environ,{"SARVAM_API_KEY":"test"})
    @patch("api.tutor.publish")
    def test_signed_replay_is_traceable_but_preview_and_unsigned_input_are_private(self,publish):
        from api.tutor import lesson_signature
        server=Mock(trace_start=1)
        replay=dict(op="speak",speech=HINDI,lesson=HINDI,signature=lesson_signature(HINDI),
                    trace={"id":str(uuid4()),"first":False,"last":True})
        for extra in ({},{"signature":"fake"},{"lesson":"PRIVATE"},{"preview":True},{"intro":True}):
            server.trace_data=dict(replay,**extra)
            handler.reply(server,200,{"audio":"wav"})
            traced=publish.call_args.args[1]
            self.assertEqual(traced.get("answer"),None if extra else HINDI)
            self.assertNotIn(b'answer',server.wfile.write.call_args.args[0])
