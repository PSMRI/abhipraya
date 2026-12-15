"""Generate Social Audit MP3 narration without repeated button wording.

Uses Google Translate's public speech endpoint and writes each file atomically so
an unavailable narration service can never leave an empty audio file behind.
"""

import json
import os
import tempfile
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


PROJECT_ROOT = Path(__file__).parents[1]
CONFIG = json.loads((PROJECT_ROOT / "api" / "masters" / "social-audit" / "survey_questions.json").read_text(encoding="utf-8"))
LANGUAGES = {"hi": "hi", "en": "en"}
GUIDANCE = {
    "hi": {
        "yes_no": "हाँ के लिए हरा, ना के लिए लाल बटन दबाएं।",
        "yes_no_sometimes_dk": "हाँ के लिए हरा, ना के लिए लाल, कभी-कभी के लिए नारंगी, पता नहीं के लिए बैंगनी बटन दबाएं।",
    },
    "en": {
        "yes_no": "For Yes, green; for No, press the red button.",
        "yes_no_sometimes_dk": "For Yes, green; for No, red; for Sometimes, orange; for Don't know, press the purple button.",
    },
}


def navigation_guidance(question_id: str, language: str) -> str:
    number = int(question_id.removeprefix("Q"))
    if language == "hi":
        if number == 1:
            return "आगे बढ़ने के लिए नीला दबाएं।"
        if number == 25:
            return "पीछे जाने के लिए पीला दबाएं। सर्वे जमा करने के लिए नीला दबाएं।"
        return "पीछे जाने के लिए पीला दबाएं। आगे बढ़ने के लिए नीला दबाएं।"
    if number == 1:
        return "Press blue to continue."
    if number == 25:
        return "Press yellow to go back. Press blue to submit the survey."
    return "Press yellow to go back. Press blue to continue."


def spoken_question_text(question: dict, language: str) -> str:
    text = question["text"][language]
    if question["id"] == "Q2" and language == "hi":
        return text.replace("CHO", "सी एच ओ")
    if question["id"] == "Q23" and language == "hi":
        return text.replace("(JAS)", "(जैस)")
    return text


def chunks(text: str, limit: int = 180) -> list[str]:
    words = text.split()
    result, current = [], ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and len(candidate) > limit:
            result.append(current)
            current = word
        else:
            current = candidate
    if current:
        result.append(current)
    return result


def speech_bytes(text: str, language: str) -> bytes:
    url = "https://translate.google.com/translate_tts?" + urllib.parse.urlencode({
        "ie": "UTF-8", "client": "tw-ob", "tl": LANGUAGES[language], "q": text,
    })
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = response.read()
    if len(data) < 500:
        raise RuntimeError("Speech endpoint returned an invalid audio response.")
    return data


def save_audio(target: Path, text: str, language: str) -> None:
    payload = b"".join(speech_bytes(part, language) for part in chunks(text))
    if len(payload) < 500:
        raise RuntimeError(f"No audio was produced for {target.name}.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
        temporary.write(payload)
        temporary_name = temporary.name
    os.replace(temporary_name, target)
    print(target)


def main() -> None:
    tasks: list[tuple[Path, str, str]] = []
    for question in CONFIG["questions"]:
        for language in LANGUAGES:
            narration = " ".join((spoken_question_text(question, language), GUIDANCE[language][question["type"]], navigation_guidance(question["id"], language)))
            tasks.append((PROJECT_ROOT / question["audio"][language], narration, language))
    selections = {
        "hi": {"yes": "आपने हाँ चुना है। आगे बढ़ने के लिए नीला बटन दबाएं।", "no": "आपने ना चुना है। आगे बढ़ने के लिए नीला बटन दबाएं।", "sometimes": "आपने कभी-कभी चुना है। आगे बढ़ने के लिए नीला बटन दबाएं।", "dk": "आपने पता नहीं चुना है। आगे बढ़ने के लिए नीला बटन दबाएं।", "required": "कृपया आगे बढ़ने से पहले एक उत्तर चुनें।"},
        "en": {"yes": "You selected Yes. Press the blue button to continue.", "no": "You selected No. Press the blue button to continue.", "sometimes": "You selected Sometimes. Press the blue button to continue.", "dk": "You selected Don't know. Press the blue button to continue.", "required": "Please select an answer before continuing."},
    }
    for language, prompts in selections.items():
        for value, prompt in prompts.items():
            tasks.append((PROJECT_ROOT / "ui" / "assets" / "audio" / "social-audit" / language / f"selected-{value}.mp3", prompt, language))
    with ThreadPoolExecutor(max_workers=10) as executor:
        list(executor.map(lambda task: save_audio(*task), tasks))


if __name__ == "__main__":
    main()
