# Ripple · Learn a New Skill

[Open Ripple in Chrome](https://ripple-voice-tutor.vercel.app) on your phone or desktop. Ask about any topic, interrupt the explanation, then try explaining it back. Ripple keeps practice questions on your device for a later session.

## Try a lesson in one minute

1. Tap the mic, allow access, and ask “Why does food cook faster in a pressure cooker?”
2. While Ripple speaks, interrupt with “But doesn't water always boil at 100 degrees? Hindi mein samjhao.” If a noisy room masks the interruption, tap the mic and speak.
3. Say “Quiz me.” Explain what happens on a mountain. Ask for a hint or an everyday example.
4. End the voice session. Open **My learning** to practise a saved concept. Review questions are due in one day, or five after a correct independent answer.

## How the tutor works

Chrome captures short turns with echo cancellation and silence detection. Starting a new turn pauses playback and cancels the pending browser request. This is turn-based speech with local interruption detection. Each turn can take several seconds to transcribe, plan and speak.

- Saaras v3 transcribes mixed-language speech.
- Sarvam 105B chooses whether to teach, clarify, offer practice, assess an answer or review. It receives recent turns and up to five saved concepts. The app schedules reviews and surfaces a due topic on the home screen.
- Sarvam’s latest TTS model speaks the reply. Use Voice settings to switch language or pace. After hearing a reply, open settings to rate its delivery and copy an observation for the beta feedback form. Timing includes network and playback startup. The app does not submit ratings automatically.

Language choices include English, Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Punjabi and Odia. Test the same lesson in each language before claiming coverage. A model can make mistakes. Verify important answers independently.

## Make it sound like your tutor

Open **Voice settings** and tap **Preview voice** to hear the same line across speakers. Try an energetic speaker with the quiz host at 1.25×, then compare a storyteller at 1×. The speaker changes who you hear. Teaching style changes how the next lesson is written. Choose Natural to disable expression cues. The language selector changes the speaker list. Malayalam and Odia share the English voice selection.

During a lesson, tap the speed chip to cycle from 0.5× to 2×. Playback speed changes in the browser and preserves pitch. Saved preferences are local to each browser. To compare beta delivery, use the same sentence, language and speed, change just the speaker or expression, then record your observation. Previews and lessons use the same synthesis endpoint.

## Run locally

Install Python 3.11+, Node 22+ and the Vercel CLI. Create a virtual environment and run `python -m pip install -r requirements.txt`. The backend uses the pinned preview SDK. Chrome runs the UI, microphone and playback code. From this repository run `vercel dev` with a local `.env.local` containing `SARVAM_API_KEY` set to your own key with beta access and `SARVAM_TTS_MODEL` set to the model identifier supplied in the private beta guide. Use the localhost link printed by Vercel. Phone microphones require HTTPS outside localhost.

For deployment, set both sensitive environment variables for production in Vercel, then run `vercel deploy --prod`. The static app lives in public/ and the Python function in api/tutor.py. No client API key or database is required.

Run `python -m unittest discover -s tests` from the project root for offline tests. They use a mock client.

## Data and pilot limits

Audio and lesson context go through the server to Sarvam. The app keeps recent turns in tab memory and saves concepts and preferences in browser local storage. Use My learning to delete cards. Disable memory in settings to stop recalling and saving cards. End voice session before handing off your phone. Microphone turns are limited to about 25 seconds. Public demo requests use the owner's API credits. The per-instance throttle is best effort.
