# Eleven spoken lesson checks

I tested the same lesson through the speech and tutor APIs in English and ten Indian languages. All eleven runs returned a transcript, an answer and audio. This checks the pipeline. A native speaker still needs to assess pronunciation, delivery and teaching accuracy.

**Question:** Can a day on Venus be longer than its year?

The test used a synthesised learner reading the [voice preview sentence](../public/app.js) in each language. Each row covers one speech recognition request, one tutor decision and one request to synthesise the complete answer. Timings are wall-clock milliseconds measured by a local Python client, including network time. They exclude recording, browser playback and the initial generation of the test question. The answers varied in length, so these numbers do not rank languages.

| Language | Transcription (ms) | Teaching (ms) | Speech generation (ms) |
| --- | ---: | ---: | ---: |
| English | 391 | 578 | 1735 |
| Hindi | 281 | 594 | 1062 |
| Marathi | 219 | 594 | 1734 |
| Tamil | 235 | 468 | 2219 |
| Telugu | 188 | 390 | 938 |
| Bangla | 203 | 484 | 1328 |
| Gujarati | 204 | 406 | 765 |
| Kannada | 219 | 500 | 1797 |
| Malayalam | 296 | 360 | 859 |
| Punjabi | 203 | 469 | 844 |
| od | 234 | 328 | 891 |
| **Median** | **219** | **469** | **1,062** |

## What the test caught

The Kannada transcript mentioned Venus but one tutor reply switched to Mercury. I changed the teaching instructions to keep the named subject and repeated the text step. The new response mentioned Venus. Some answers still confused rotation and orbit durations. I added a preference for qualitative explanations when exact numbers are unnecessary.

A useful human check is to ask the learner which is longer on Venus, one rotation or one orbit. Venus takes about 243 Earth days to rotate once and about 225 Earth days to complete an orbit. A solar day is a different measurement. [NASA: Venus facts](https://science.nasa.gov/venus/facts/)

## Reproduce on a phone

1. Open [Ripple](https://ripple-voice-tutor.vercel.app), choose a teaching language and preview a voice.
2. Ask the same question in that language. Pause, then tap **End & send**.
3. Check the transcript for Venus and the time comparison. Check the reply's subject, language and explanation before rating the voice.
4. Tap **Quiz me** and answer in your own words. Check whether the hint addresses your reasoning.
5. Record device, language, speaker and whether each stage worked. Exclude audio and identifying information from any public report.

