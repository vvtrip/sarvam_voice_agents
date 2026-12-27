"""Check voice routing and lesson context without using any API credits."""
import os
import unittest
from unittest.mock import Mock, patch

from api.tutor import CONFIG, respond


class VoiceTests(unittest.TestCase):
    def setUp(self):
        self.client = Mock()
        self.speak = self.client.text_to_speech.convert
        self.speak.return_value.audios = ["clip"]
        self.speak.return_value.warnings = []

    @patch.dict(os.environ, {"SARVAM_TTS_MODEL": "test"})
    def test_voice_stays_in_its_language_and_tags_are_controlled(self):
        voices = CONFIG["cast"]
        for language in ("en-IN", "hi-IN"):
            with self.subTest(language=language):
                speaker = voices[language][1]
                respond(self.client, {
                    "op": "speak", "speech": "<shout>Hello!", "tone": "happy",
                    "language": language, "speaker": speaker,
                })
                params = self.speak.call_args.kwargs
                self.assertEqual(params["language_code"], language)
                self.assertEqual(params["text"], "<happy>Hello!")
                self.assertEqual(params["speaker"], speaker)

    @patch.dict(os.environ, {"SARVAM_VOICE_ID":"private-clone", "SARVAM_API_KEY":"test-key"})
    @patch("api.tutor.receipt")
    def test_studio_preview_and_signed_lesson(self, receipt):
        clone = self.client.voice_cloning.convert
        clone.return_value.audio_b64 = "encoded-wave"
        receipt.return_value = "token"
        request = dict(op="speak", speaker="studio", language="hi-IN", speech="Untrusted input", tone="happy")
        sample = respond(self.client, dict(request, preview=True))
        self.assertEqual(sample["audio"], "encoded-wave")
        self.assertEqual(clone.call_args.kwargs["voice_id"], "private-clone")
        self.assertEqual(clone.call_args.kwargs["text"], CONFIG["samples"]["hi-IN"])
        self.assertEqual(receipt.call_args.args[0]["speaker"], "studio")
        self.speak.assert_not_called()
        answer = Mock(message=Mock(content='{"speech":"Steam builds up. The pressure rises."}'))
        self.client.chat.completions.return_value.choices = [answer]
        turn = respond(self.client,dict(op="think",history=[dict(role="user",content="Why?")]))
        data = dict(request, lesson=turn["speech"], signature=turn["signature"], speech="The pressure rises.")
        respond(self.client,data)
        self.assertEqual(clone.call_args.kwargs["text"],data["speech"])
        self.assertEqual(clone.call_args.kwargs["language_code"], "hi-IN")
        self.assertNotIn("private-clone",str(turn)+str(sample))
        from study import StudyError
        self.assertRaises(StudyError, respond, self.client, dict(data, speech="Another line"))
        self.assertRaises(StudyError, respond, self.client, dict(data, signature="invalid"))
        self.assertEqual(clone.call_count, 2)

    @patch.dict(os.environ, {"SARVAM_VOICE_ID":""})
    def test_studio_unconfigured(self):
        with self.assertRaises(ValueError):
            respond(self.client,dict(op="speak",speaker="studio",speech="test",preview=True))
        self.client.voice_cloning.convert.assert_not_called()

    @patch.dict(os.environ, {"SARVAM_TTS_MODEL":"test"})
    def test_intro_uses_the_local_guide_and_ignores_arbitrary_text(self):
        for language, copy in CONFIG["welcome"].items():
            with self.subTest(language=language):
                respond(self.client, dict(op="speak",language=language,intro=True,speech="untrusted",tone="happy"))
                params = self.speak.call_args.kwargs
                self.assertEqual(params["language_code"], language)
                self.assertEqual(params["text"], " ".join(copy[k] for k in
                    ("title","purpose","mic","example","send","listen")))
                self.assertLessEqual(len(params["text"]),500)

    def test_rejects_an_unavailable_voice_instead_of_switching(self):
        with self.assertRaises(ValueError):
            respond(self.client, {
                "op":"speak", "language":"en-IN", "speech":"Hello!",
                "speaker":CONFIG["cast"]["hi-IN"][1],
            })
        self.speak.assert_not_called()

    def test_hindi_reply_to_english_question_is_corrected_before_playback(self):
        bad, good = Mock(), Mock()
        bad.message.content = '{"speech":"चाँद सूरज को ढक लेता है।"}'
        good.message.content = '{"speech":"The Moon blocks sunlight."}'
        self.client.chat.completions.side_effect = [Mock(choices=[bad]),Mock(choices=[good])]
        answer = respond(self.client, {
            "op":"think", "language":"en-IN",
            "history":[{"role":"user","content":"How does a solar eclipse happen?"}],
        })
        self.assertEqual(answer["speech"], "The Moon blocks sunlight.")
        self.assertEqual(self.client.chat.completions.call_count, 2)

    def test_expression_counts_towards_clip_length(self):
        with self.assertRaises(ValueError):
            respond(self.client, {"op": "speak", "speech": "a" * 499, "tone": "happy"})
        self.speak.assert_not_called()

    def test_bad_json_shape_then_empty_fallback_recovers_without_audio_replay(self):
        replies = []
        for content in ('{"action":"teach"}', '', "A solar eclipse happens when the Moon blocks sunlight."):
            choice = Mock()
            choice.message.content = content
            replies.append(Mock(choices=[choice]))
        self.client.chat.completions.side_effect = replies
        lesson = respond(self.client, {
            "op":"think", "history":[{"role":"user","content":"What is an eclipse?"}],
        })
        self.assertIn("Moon", lesson["speech"])
        self.assertEqual(self.client.chat.completions.call_count, 3)
        self.client.speech_to_text.transcribe.assert_not_called()

    def test_context_and_answer_depth_are_available_beyond_the_history_window(self):
        reply=Mock()
        reply.message.content='{"speech":"'+('Steam changes the boiling point. '*37)+'","thread":{"takeaway":"Steam raises pressure"}}'
        self.client.chat.completions.return_value.choices=[reply]
        question={"role":"user","content":"Please explain in detail."}
        result=respond(self.client,{"op":"think","history":[question],"thread":{"goal":"Cooking at altitude"}})
        self.assertGreater(len(result["speech"]),900)
        system=self.client.chat.completions.call_args.kwargs["messages"][0]["content"]
        self.assertIn("Cooking at altitude",system)
        self.assertIn("1800",system)
        self.assertEqual(result["thread"]["takeaway"],"Steam raises pressure")

    def test_brief_preference_respects_sentence_boundaries(self):
        choice=Mock()
        choice.message.content='{"speech":"'+'This is a short explanation. '*32+'"}'
        self.client.chat.completions.return_value.choices=[choice]
        result=respond(self.client,{"op":"think","depth":"brief",
                                   "history":[{"role":"user","content":"Why does it happen?"}]})
        self.assertLessEqual(len(result["speech"]),360)
        self.assertTrue(result["speech"].endswith("."))

    def test_oversized_lesson_stops_at_a_complete_sentence(self):
        choice = Mock()
        choice.message.content = '{"speech":"' + 'Light travels in straight lines. '*34 + '"}'
        self.client.chat.completions.return_value.choices = [choice]
        lesson = respond(self.client, {
            "op":"think", "history":[{"role":"user","content":"How do shadows work?"}],
        })
        self.assertGreater(len(lesson["speech"]),480)
        self.assertLessEqual(len(lesson["speech"]),900)
        self.assertTrue(lesson["speech"].endswith("."))
        self.client.chat.completions.assert_called_once()

    def test_missing_speech_retries_with_a_plain_spoken_answer(self):
        first, second = Mock(), Mock()
        first.message.content = '{"topic":"fireflies","action":"teach"}'
        second.message.content = 'Fireflies use a chemical reaction to produce light.'
        self.client.chat.completions.side_effect = [Mock(choices=[first]),Mock(choices=[second])]
        turn = respond(self.client, {
            "op":"think", "history":[{"role":"user","content":"How do fireflies glow?"}],
        })
        self.assertEqual(turn["speech"],second.message.content)
        self.assertNotIn("response_format",self.client.chat.completions.call_args.kwargs)
        self.client.speech_to_text.transcribe.assert_not_called()

    def test_retry_only_the_lesson_once(self):
        bad = Mock()
        bad.message.content = "{broken}"
        good = Mock()
        good.message.content = '{"speech":"A shadow falls.","topic":"Eclipses"}'
        self.client.chat.completions.side_effect = [Mock(choices=[bad]), Mock(choices=[good])]
        result = respond(self.client, {
            "op":"think", "history":[{"role":"user","content":"What is an eclipse?"}],
        })
        self.assertEqual(result["speech"], "A shadow falls.")
        self.assertEqual(self.client.chat.completions.call_count, 2)
        self.client.speech_to_text.transcribe.assert_not_called()

    def test_persona_changes_teaching_prompt_and_saves_review(self):
        choice = Mock()
        choice.message.content = '{"topic":"Orbit","speech":"<happy>Imagine a satellite.","action":"teach"}'
        self.client.chat.completions.return_value.choices = [choice]
        for persona, style in CONFIG["personalities"].items():
            turn = respond(self.client, {
                "op": "think", "persona": persona,
                "history": [{"role": "user", "content": "What is an orbit?"}],
            })
            messages = self.client.chat.completions.call_args.kwargs["messages"]
            self.assertIn(style["direction"], messages[0]["content"])
            self.assertEqual(turn["speech"], "Imagine a satellite.")
            self.assertIn("Orbit", turn["memory"]["question"])


if __name__ == "__main__":
    unittest.main()
