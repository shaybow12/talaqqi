# Talaqqī (تلقّي)

Tarteel, men for mutun.

App til at lære mutūn udenad. Du læser digtet op, appen følger med ord for ord og markerer de ord, du misser.

Adresse: https://shaybow12.github.io/talaqqi/

- `index.html`: siden og udseendet
- `app.js`: skærme, mikrofon, resultat og repetition
- `match.js`: sammenligner det hørte med digtet
- `strings.js`: tekster på dansk, engelsk og arabisk
- `texts/`: digtene
- `asr.js`, `asr-worker.js`, `mic-worklet.js`: AI-lytteren. Den optager mikrofonen, deler oplæsningen op ved pauserne og lader Whisper skrive hvert stykke ned, på selve telefonen.
- `models/whisper-base/`: talemodellen Whisper base (int8 ONNX). Den præcise model, Whisper small, hentes fra Hugging Face (Xenova/whisper-small).
- `vendor/`: Transformers.js 4.3.2 og ONNX Runtime Web, som kører modellen i browseren.
- `sw.js`: gemmer appen på telefonen. Ret `CACHE` til et nyt navn ved hver ny version. AI-filerne ligger i `talaqqi-ai-1`.

## Tekster

Teksterne er digitale afskrifter og er ikke læst igennem mod en trykt udgave. Vokaltegnene er ikke kontrolleret.
Kilder: [Shk199/mutoon-api](https://github.com/Shk199/mutoon-api) og [OpenITI](https://github.com/OpenITI) (CC BY-NC-SA 4.0).

## Licenser

Whisper (OpenAI) og ONNX-udgaven fra onnx-community: Apache 2.0. Transformers.js: Apache 2.0. ONNX Runtime Web: MIT. Se `NOTICE`-filerne i `models/` og `vendor/`.
