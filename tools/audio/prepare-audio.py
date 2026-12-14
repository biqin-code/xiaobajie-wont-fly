"""Generate mobile AAC assets from preserved originals; never deletes input files."""
import array
from contextlib import nullcontext
import json
import math
from pathlib import Path
import subprocess
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[2]
ORIGINALS = ROOT / 'art_source/audio-originals-20261208'
TARGET = ROOT / 'assets/resources/audio'
SPECS = {'flap': 0.24, 'score': 0.65, 'hit': 0.42, 'game_over': 2.0, 'ui_click': 0.18}


def convert(source, destination):
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', '-c', '1',
                    str(source), str(destination)], check=True)


def main():
    report = []
    music = ORIGINALS / 'cloud_flight.mp3'
    output = TARGET / 'music/cloud_flight.m4a'
    convert(music, output)
    report.append({'name': 'bgm', 'inputBytes': music.stat().st_size, 'outputBytes': output.stat().st_size,
                   'note': 'Full-length music preserved; AAC 64kbps mono'})
    # Keep temporary PCM files for review; no recursive/bulk directory deletion.
    with nullcontext(tempfile.mkdtemp(prefix='bajie-audio-')) as temp:
        for name, duration in SPECS.items():
            original = ORIGINALS / (name + '.wav')
            with wave.open(str(original), 'rb') as src:
                assert src.getsampwidth() == 2, 'Expected signed 16-bit PCM source'
                channels, rate = src.getnchannels(), src.getframerate()
                raw = array.array('h', src.readframes(src.getnframes()))
            # Mix to mono, locate the first meaningful sound, retain a short attack lead-in.
            mono = [sum(raw[i:i + channels]) / channels for i in range(0, len(raw), channels)]
            stride = max(1, rate // 100)
            rms = [math.sqrt(sum(v*v for v in mono[i:i + stride]) / len(mono[i:i + stride]))
                   for i in range(0, len(mono), stride)]
            threshold = max(rms) * 0.2
            onset = next((i * stride for i, level in enumerate(rms) if level >= threshold), 0)
            start = max(0, onset - int(rate * 0.015))
            clip = mono[start:start + int(rate * duration)]
            peak = max(1, max(abs(v) for v in clip))
            scale = 0.8 * 32767 / peak
            fade_in, fade_out = int(rate * 0.005), int(rate * 0.035)
            rendered = array.array('h', [int(v * scale * min(1, i/max(1, fade_in),
                        (len(clip)-1-i)/max(1, fade_out))) for i, v in enumerate(clip)])
            pcm = Path(temp) / (name + '.wav')
            with wave.open(str(pcm), 'wb') as dst:
                dst.setnchannels(1); dst.setsampwidth(2); dst.setframerate(rate); dst.writeframes(rendered.tobytes())
            output = TARGET / ('sfx/' + name + '.m4a')
            convert(pcm, output)
            report.append({'name': name, 'startSeconds': start / rate, 'durationSeconds': len(clip) / rate,
                           'inputBytes': original.stat().st_size, 'outputBytes': output.stat().st_size})
    destination = ROOT / 'outputs/qa-fixes-20261208'
    destination.mkdir(parents=True, exist_ok=True)
    (destination / 'audio-conversion.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
