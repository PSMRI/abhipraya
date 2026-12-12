"""Generate Hindi and English Social Audit question narration MP3s."""

import asyncio
import json
from pathlib import Path

import edge_tts


PROJECT_ROOT = Path(__file__).parents[1]
CONFIG = json.loads(
    (PROJECT_ROOT / "api" / "masters" / "social-audit" / "survey_questions.json").read_text(encoding="utf-8")
)


GUIDANCE = {
    "hi": {
        "yes_no": "हाँ के लिए हरा बटन दबाएं। नहीं के लिए लाल बटन दबाएं।",
        "yes_no_sometimes_dk": "हाँ के लिए हरा बटन दबाएं। नहीं के लिए लाल बटन दबाएं। कभी-कभी के लिए नारंगी बटन दबाएं। पता नहीं के लिए नीला बटन दबाएं।",
    },
    "en": {
        "yes_no": "Press the green button for Yes. Press the red button for No.",
        "yes_no_sometimes_dk": "Press the green button for Yes. Press the red button for No. Press the orange button for Sometimes. Press the blue button for Don't know.",
    },
}


def navigation_guidance(question_id: str, language: str) -> str:
    number = int(question_id.removeprefix("Q"))
    if language == "hi":
        if number == 1:
            return "आगे बढ़ने के लिए बैंगनी बटन दबाएं।"
        if number == 25:
            return "पीछे जाने के लिए पीला बटन दबाएं। सर्वे जमा करने के लिए बैंगनी बटन दबाएं।"
        return "पीछे जाने के लिए पीला बटन दबाएं। आगे बढ़ने के लिए बैंगनी बटन दबाएं।"
    if number == 1:
        return "Press the purple button to continue."
    if number == 25:
        return "Press the yellow button to go back. Press the purple button to submit the survey."
    return "Press the yellow button to go back. Press the purple button to continue."


async def save_question(question: dict, language: str, voice: str) -> None:
    target = PROJECT_ROOT / question["audio"][language]
    target.parent.mkdir(parents=True, exist_ok=True)
    narration = f'{question["text"][language]} {GUIDANCE[language][question["type"]]} {navigation_guidance(question["id"], language)}'
    await edge_tts.Communicate(narration, voice=voice).save(str(target))
    print(target)


async def save_selection(value: str, language: str, voice: str, text: str) -> None:
    target = PROJECT_ROOT / "ui" / "assets" / "audio" / "social-audit" / language / f"selected-{value}.mp3"
    target.parent.mkdir(parents=True, exist_ok=True)
    await edge_tts.Communicate(text, voice=voice).save(str(target))
    print(target)


async def main() -> None:
    tasks = []
    for question in CONFIG["questions"]:
        tasks.append(save_question(question, "hi", "hi-IN-SwaraNeural"))
        tasks.append(save_question(question, "en", "en-IN-NeerjaNeural"))
    selections = {
        "hi": {"yes": "आपने हाँ चुना है। आगे बढ़ने के लिए बैंगनी बटन दबाएं।", "no": "आपने नहीं चुना है। आगे बढ़ने के लिए बैंगनी बटन दबाएं।", "sometimes": "आपने कभी-कभी चुना है। आगे बढ़ने के लिए बैंगनी बटन दबाएं।", "dk": "आपने पता नहीं चुना है। आगे बढ़ने के लिए बैंगनी बटन दबाएं।"},
        "en": {"yes": "You selected Yes. Press the purple button to continue.", "no": "You selected No. Press the purple button to continue.", "sometimes": "You selected Sometimes. Press the purple button to continue.", "dk": "You selected Don't know. Press the purple button to continue."},
    }
    for language, prompts in selections.items():
        voice = "hi-IN-SwaraNeural" if language == "hi" else "en-IN-NeerjaNeural"
        for value, text in prompts.items():
            tasks.append(save_selection(value, language, voice, text))
    await asyncio.gather(*tasks)


if __name__ == "__main__":
    asyncio.run(main())
