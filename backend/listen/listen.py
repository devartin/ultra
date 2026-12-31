import json
import os
import sys

from faster_whisper import WhisperModel


def say(**message):
    print(json.dumps(message), flush=True)


def main(folder):
    threads = max(2, min(8, (os.cpu_count() or 4) - 2))
    model = WhisperModel(folder, device="cpu", compute_type="int8", cpu_threads=threads, local_files_only=True)
    say(ready=True)
    for line in sys.stdin:
        job = json.loads(line)
        try:
            segments, info = model.transcribe(
                job["path"],
                language=job.get("language") or None,
                beam_size=1 if job.get("quick") else 5,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            for part in segments:
                text = part.text.strip()
                if text:
                    say(
                        id=job["id"],
                        part=dict(start=round(part.start, 2), end=round(part.end, 2), text=text),
                        progress=min(1, part.end / max(info.duration, 0.01)),
                    )
            say(id=job["id"], done=True, language=info.language, duration=round(info.duration, 2))
        except Exception as error:
            say(id=job["id"], error=str(error)[:300] or type(error).__name__)


if __name__ == "__main__":
    main(sys.argv[1])
