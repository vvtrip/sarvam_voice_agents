# Ripple · A voice tutor for everyday questions

**[Try Ripple in Chrome](https://ripple-voice-tutor.vercel.app)** · Sarvam Year-End Hackathon · Track 04 · Learn a New Skill

**[Watch the 75-second lesson](https://ripple-voice-tutor.vercel.app/demo.mp4)** · [Language test results](docs/language-check.md)

[Watch the full 5-minute feature tour](https://ripple-voice-tutor.vercel.app/ripple-full-tour.mp4) for the narrated walkthrough of onboarding, a spoken lesson, teach-back, voice controls, bilingual reading, notes and review.

[![Ripple lesson replay: can you explain why food cooks faster under pressure?](public/lesson-cover.jpg)](https://ripple-voice-tutor.vercel.app/demo.mp4)

The video replays an actual lesson through the speech and tutor APIs. It uses synthetic voices for the learner and tutor, illustrated screens and abridged replies. To try the same question live, tap **Try the pressure cooker lesson** on the home screen.

Ask a question, interrupt the explanation and try explaining it back. Ripple listens to your reasoning, gives a hint when you get stuck and saves a practice question you can revisit later. Run it in Chrome on a phone or desktop. You can also type every turn.

## Choose a language

On every page load, choose your language in its own script. Ripple highlights your previous choice. The short spoken walkthrough shows how to ask, finish recording and follow up. Tap the globe to switch languages, or open **How to use Ripple** for a replay. Save or cancel changes in the gear menu. Privacy has its own button below the lesson. Choose **Finish lesson** to review the transcript and optionally rate individual spoken replies.

Ripple serves interface translations as static JSON files from public/locales. Sarvam Translate helped prepare these files during development. Language changes use the saved text directly. The first introduction for a language and speaker requests speech. Ripple caches that fixed recording on the device if browser storage is available. Shuffle uses the local deck and requests more topics on demand.

## Try a lesson in 60 seconds

1. Tap the **mic** and allow access. Ask **“Why does food cook faster in a pressure cooker?”** Watch the waveform and timer. Pause to think, then tap **End & send**.
2. Tap the mic while Ripple is talking and say **“Wait, I thought water always boils at 100 degrees.”** Tap **End & send** again. Listen for how the tutor changes its explanation.
3. Tap **Start** beside **Teach it back**. Say “The lid traps steam.” Listen to the hint and explain the link between pressure, boiling point and temperature in a second attempt.
4. Compare your two explanations, then open **My learning** and choose **See both attempts**. With memory on, Ripple keeps the comparison on this browser and schedules the concept for independent review the next day.

### In your own words

Choose **Finish lesson → My note** and explain what you learned. Type directly, or use **Dictate note → Stop recording → Transcribe**. Recording stops locally at 30 seconds. Only the Transcribe button sends the clip to Sarvam. Review the result and tap **Save note**. Open **My learning → My notes** to edit or delete it. A saved note stays in this browser, separate from practice cards. Dictation audio and note text are excluded from LangSmith.

**Want a surprise?** Tap **Shuffle** to explore a new set of questions. Ripple generates suggestions across 30 subjects and skips the 24 most recent titles on this browser. A local question bank keeps Shuffle available when generation is slow.

## Teach it back

A learner can repeat “the cooker traps steam” without understanding why the food cooks faster. Ripple asks what changes between trapped steam and hotter water, then shows the learner’s own two attempts together. The learner can see exactly what they added. A hinted attempt stays due for practice the following day.

## How Ripple chooses what to do

The tutor chooses a teaching action on each turn. Its decision depends on the current question, recent exchanges and relevant concepts due for review.

| What the learner says | Teaching action | What to listen for |
| --- | --- | --- |
| “Why does a pressure cooker work?” | Teach | One concrete example and a short explanation |
| “But doesn't water boil at 100 degrees?” | Clarify | A different example that addresses the assumption |
| “Quiz me.” | Practice | A new situation and a chance to reason independently |
| “Food cooks faster on mountains because water boils sooner.” | Assess | Feedback on the correct observation and a hint about the mistaken conclusion |
| “What did we learn about pressure?” | Review | A question drawn from a saved concept |

The model chooses the teaching action. The browser controls recording, API order and playback. It stores up to 60 practice cards and schedules their next review.

## Make it your own

- **Voice settings** lets you preview speakers, choose a language and change expression. Try Storyteller, Study buddy, Quiz host or Patient coach to change how the tutor explains a concept.
- **Playback speed** changes immediately from 0.5× to 2×. Tap **Replay** to hear the latest reply again.
- **My learning** stores practice cards in this browser. Cards are due after one day, or five days when Ripple judges an answer independently correct. You can practise early or clear cards.
- **Teaching languages** include English, Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Punjabi and Odia. Speaker selection varies by language. Malayalam and Odia use the English speaker list.

## Learn from a page

Choose **Learn from a page** and set the printed language before selecting a photo. Ripple resizes one image in the browser and sends the JPEG to Sarvam Document AI for parsing. Check the text, highlight a section or paste up to 1,000 characters. The selected passage accompanies follow-ups until New topic or reload. The browser keeps the passage in session memory. Lesson replies and saved practice cards can contain details from it.

## Sarvam models used in Ripple

Ripple combines voice, language and document processing. All calls run on the Python server through the pinned `sarvamai==0.1.54a1` SDK. The [API handler](api/tutor.py) contains the model calls, and the [lesson prompt](api/lesson.txt) defines how the tutor chooses its next move.

| Task | Sarvam model | What Ripple uses it for |
| --- | --- | --- |
| Compare attempts | Sarvam Prism · `sarvam-prism` | Sarvam 105B proposes two claims from the last explanation. Prism classifies both attempts against each claim. Confidence below 0.6 displays as unclear. If the check fails, the transcript and spoken feedback remain available. |
| Read bilingually | Mayura · `mayura:v1` | Translate a sentence or the passage on demand between English and an Indian language. Repeat requests for the same text and language pair share an in-memory result for the current passage, up to 64 entries. Changing the reading language leaves the teaching voice alone. |
| Read a page | Document AI · Sarvam Vision | Parses a photo into editable text blocks for the learner to select. |
| Recognise speech | Saaras v3 · `saaras:v3` | Transcribes a recorded question, including mixed-language speech. Typed questions skip this step. |
| Teach and assess | Sarvam 105B · `sarvam-105b` | Chooses a teaching action, writes the spoken answer and proposes a practice card. |
| Recover a failed turn | Sarvam 105B Conversations · `sarvam-105b-conversations` | Answers the same question in plain speech if the main lesson fails validation or encounters a retryable server error. |
| Generate topics | Sarvam 105B · `sarvam-105b` | Writes eight new questions across eight randomly selected subjects for Shuffle. |
| Personal voice | Content Studio · Voice Cloning | Plays a fixed sample and lesson replies with a saved voice. The server resolves the studio alias via SARVAM_VOICE_ID. |
| Dictate a study note | [Sarvam Dictate](https://docs.sarvam.ai/api-reference/dictate/clip) · clip API | One optional 30-second clip with code-mixing and the clean writing preset. Returns editable text. Ordinary lesson questions and assessed attempts continue to use the existing transcription path. |
| Speak and preview | **Sarvam’s latest TTS model** · `SARVAM_TTS_MODEL` | Voices lesson replies, replays and speaker previews. The server reads the private beta identifier from its environment. |

<details>
<summary><strong>Model parameters, language handling and fallback logic</strong></summary>

### Speech recognition

`listen` calls `speech_to_text.transcribe` with a mono WAV file, `mode="codemix"` and `language_code="unknown"`. Chrome records at 16 kHz and encodes 16-bit PCM. After **End & send**, Ripple transcribes long recordings in clips of up to 24 seconds and joins the transcripts into a single learner message. The selected teaching language controls the reply.

### Lesson generation

Use the depth menu to choose Auto, Brief, Standard or In depth. Asking “explain in detail” or “briefly” overrides the setting for that turn. The first teach-back hint stays short. Standard explanations target 55–90 words and detailed ones target 110–190. Simple replies can be shorter.

`think` sends up to 14 recent messages alongside the original goal, six recent takeaways, the running example, difficulty and pending question. New topic or a reload clears this working memory. With memory enabled, up to three related saved cards can also inform the answer.

JSON generation allows 1,050 tokens or 1,500 for detailed replies. Ripple checks the spoken field, language and exact repetition, and trims oversized answers at sentence boundaries within 360, 900 or 1,800 characters depending on depth. A conversational retry uses 360 or 680 tokens. A final fallback uses the latest three messages. Retries reuse the transcript.

### Question generation

`topics` makes a separate JSON-mode call with thinking disabled and a 650-token output budget. It samples eight subjects, supplies up to 20 recent titles to avoid and requests eight questions. The browser shuffles them into four-card sets and excludes recently shown titles.

### Speech synthesis

`speak` calls `text_to_speech.convert` with the selected language and speaker. It allows one optional expression cue per clip and enforces the 500-character limit including the cue. The first clip can play while the next is being prepared. Longer replies play in sequence, with up to 480 characters of lesson text per clip. Browser playback speed is independent of the synthesis request.

The [voice catalogue](public/voices.json) lists 32 speaker presets across nine language-specific groups. Malayalam and Odia use the English speaker list while retaining their selected language code. All eleven languages support the preset synthesis path. The server sets synthesis pace to 1.0 by default and accepts 0.85 for slower clips. Speaker presets, expressions and teaching styles are configuration choices.

</details>

<details>
<summary><strong>Run locally and deploy to Vercel</strong></summary>

### Prerequisites

Use Python 3.11+, Node.js 22+, the Vercel CLI and a Sarvam API key with access to the preview speech model. The Python SDK version is pinned in [requirements.txt](requirements.txt).

From the repository root in PowerShell, run

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Create a local `.env.local` in the repository root. Supply both values from your account.

```dotenv
SARVAM_API_KEY=your_server_key
SARVAM_TTS_MODEL=identifier_from_your_beta_guide
```

Optionally set **SARVAM_VOICE_ID** on the server to a saved Content Studio clone. Open **Voice settings → Speaker → Vaibhav**, then choose **Preview voice**. The choice is saved per language. Anyone using a configured deployment can hear the synthetic voice. The server accepts a fixed preview or clips from a signed tutor response and keeps the ID out of public assets and feedback. Clones use natural delivery with the selected playback speed. Teaching style still controls wording.

Run `vercel dev` and open the localhost URL in Chrome. Use HTTPS when testing microphone access on another device. For production, add the two variables in Vercel’s production environment, then run `vercel deploy --prod`. Keep keys and local environment files out of Git.

### Project layout

| File | Responsibility |
| --- | --- |
| [api/tutor.py](api/tutor.py) | Python request handler, transcription, lesson generation, synthesis and feedback |
| [api/lesson.txt](api/lesson.txt) | Teaching decisions and spoken-answer instructions |
| [public/app.js](public/app.js) | Conversation, playback, review scheduling and settings |
| [public/voice.js](public/voice.js) and [mic-worklet.js](public/mic-worklet.js) | Audio capture, input levels and WAV encoding |
| [public/voices.json](public/voices.json) | Available voices and teaching styles |
| [observability.py](observability.py) | LangSmith traces and signed voice feedback |

</details>

<details>
<summary><strong>Test the tutor and troubleshoot voice input</strong></summary>

After installing dependencies, run these commands from the repository root. The tests use simulated audio and mock API clients.

```sh
python -m unittest discover -s tests
node --test tests/*.cjs tests/*.mjs
```

For a live check, ask the same question by text and voice. Pause for five seconds during recording and confirm it waits for **End & send**. Check that your question appears in the conversation before the spoken response starts.

| Symptom | What to check |
| --- | --- |
| Flat waveform | Check Chrome site permissions and the selected input device. |
| Stuck on Transcribing | Check the microphone level, connection and recognition request status. |
| Answer appears but is silent | Tap Replay, check device audio and try Preview voice in settings. |
| Slow reply | Open Voice settings after playback to compare transcription, thinking and time to first audio. |

</details>

<details>
<summary><strong>Privacy, tracing and batch feedback</strong></summary>

Chrome holds the recording locally until **End & send**. The server sends lesson context and audio to Sarvam for processing. Recent conversation turns live in tab memory. Preferences and saved concepts use browser local storage. Disable memory in Voice settings to stop saving and recalling cards. Clear existing cards from My learning.

### Optional LangSmith tracing

Set `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` and `LANGSMITH_TRACING=true` on the server. A spoken trace groups transcription, the teaching decision and speech generation. It records stage timings, status, response lengths and the teaching action. 

When server-side tracing is enabled, new typed questions, spoken transcripts and lesson replies are traced by default. The opening question titles the turns until New topic. The root input shows the opening and current questions. Open the root run’s **Outputs → answer** for the tutor’s complete spoken text (up to 1,800 characters). The teaching span retains the reply even if playback stops. A signed copy of the lesson accompanies the final speech clip so multi-clip and replay traces retain the whole answer. No text from arbitrary synthesis requests, previews or introductions is logged as a tutor answer. Internal lesson state and signatures are excluded from the answer. Raw audio, saved cards and the full history are excluded. Masking of email addresses, long numbers and token-like strings is best effort. Set LANGSMITH_TRACING=false on the server to disable tracing.

### Collect beta observations

Choose **Finish lesson** to stop the tutor and keep the transcript on screen. Expand **Feedback** under a spoken reply, rate its opening clip and tap **Save feedback**. **New topic** clears the transcript and its ratings from the screen. Submitting a rating is optional. Each entry contains the rating, speech request ID, voice settings and timing. The creator can review the batch before sharing it with Sarvam.

Create a private LangSmith dataset named after the project followed by ` - Voice feedback`. Set `LANGSMITH_FEEDBACK_DATASET` to its ID on the server. To export ratings, load the same LangSmith environment variables in your local shell and run `python scripts/export_feedback.py`. The resulting private CSV is ignored by Git.

</details>
