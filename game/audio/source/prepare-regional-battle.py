#!/usr/bin/env python3
"""Master the 20 original regional WAVs (map01.wav ... map20.wav).
Requires NumPy and FFmpeg/libmp3lame. Does not compose or regenerate music.
The input WAVs are kept outside the repository.
"""
import argparse
import concurrent.futures
import hashlib
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

RATE = 48000
FADE_MS = 64
FADE = RATE * FADE_MS // 1000
TARGET_LUFS = -18.5
MAX_PEAK_DBTP = -2.5
BITRATE = 96


def ffmpeg(*args):
    return subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", *map(str, args)],
        check=True, capture_output=True,
    )


def measure(file):
    report = ffmpeg("-i", file, "-af", "loudnorm=I=-18.5:TP=-2.5:LRA=7:print_format=json",
                    "-f", "null", "-").stderr.decode()
    return json.loads(re.findall(r'\{\s*"input_i"[^}]*\}', report)[-1])


def write_wave(path, frames):
    with wave.open(str(path), "wb") as w:
        w.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        w.writeframes(np.rint(np.clip(frames, -1, 32767 / 32768) * 32768).astype("<i2").tobytes())


def master(region, sources, output):
    source = sources / f"map{region:02d}.wav"
    destination = output / f"battle-map{region:02d}.mp3"
    with wave.open(str(source), "rb") as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (2, 2, RATE), source
        original = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").reshape(-1, 2).astype(np.float32) / 32768
    assert 60 * RATE < len(original) < 91 * RATE, source
    # Circular overlap: the end blends into the opening; the file then begins
    # immediately after the opening samples already heard in that blend.
    # Both boundaries of the overlap follow consecutive original samples.
    ramp = (1 - np.cos(np.linspace(0, np.pi, FADE, dtype=np.float32)))[:, None] / 2
    overlap = original[-FADE:] * (1 - ramp) + original[:FADE] * ramp
    loop = np.concatenate((original[FADE:-FADE], overlap))
    assert len(loop) == len(original) - FADE
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "loop.wav"
        write_wave(wav, loop)
        before = measure(wav)
        gain = min(TARGET_LUFS - float(before["input_i"]), MAX_PEAK_DBTP - float(before["input_tp"]))
        assert np.isfinite(gain)
        ffmpeg("-v", "error", "-n", "-i", wav, "-af", f"volume={gain:.5f}dB", "-c:a", "libmp3lame",
               "-b:a", f"{BITRATE}k", "-ar", str(RATE), "-ac", "2", destination)
    after = measure(destination)
    decoded = np.frombuffer(ffmpeg("-v", "error", "-xerror", "-i", destination, "-f", "f32le",
                                   "-acodec", "pcm_f32le", "-").stdout, dtype="<f4").reshape(-1, 2)
    assert abs(len(decoded) - len(loop)) <= 1152, destination
    assert abs(float(after["input_i"]) - TARGET_LUFS) <= 0.8, destination
    assert float(after["input_tp"]) < -1, destination
    silence = ffmpeg("-i", destination, "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-").stderr.decode()
    assert "silence_start:" not in silence, destination
    # Compare the jump at the seam with the surrounding ordinary sample changes.
    def jump(x):
        return float(np.max(np.abs(x[0] - x[-1])))
    surroundings = np.concatenate((np.diff(decoded[:RATE//10], axis=0),
                                 np.diff(decoded[-RATE//10:], axis=0)))
    seam = jump(decoded)
    local_p99 = float(np.quantile(np.abs(surroundings), .99))
    assert np.isfinite(seam) and seam < max(.02, local_p99 * 3), destination
    return {
        "region": region, "file": destination.name,
        "duration_seconds": round(len(decoded) / RATE, 6),
        "source_duration_seconds": round(len(original) / RATE, 6),
        "loop_crossfade_ms": FADE_MS,
        "master_lufs": float(after["input_i"]), "master_true_peak_dbtp": float(after["input_tp"]),
        "gain_db": round(gain, 3),
        "decoded_seam_jump": round(seam, 6), "decoded_local_p99_step": round(local_p99, 6),
        "bytes": destination.stat().st_size, "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, help="Directory with the 20 original PCM16 WAVs")
    parser.add_argument("output", type=Path, help="Fresh directory for final MP3s and manifest")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        tracks = list(pool.map(lambda r: master(r, args.sources, args.output), range(1, 21)))
    manifest = {"source": "Original Sound-generated instrumental battle themes", "sample_rate": RATE,
                "channels": 2, "bit_rate_kbps": BITRATE, "target_lufs": TARGET_LUFS, "tracks": tracks}
    (args.output / "battle-region-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Mastered {len(tracks)} tracks, {sum(t['bytes'] for t in tracks):,} bytes; "
          f"LUFS {min(t['master_lufs'] for t in tracks)} to {max(t['master_lufs'] for t in tracks)}")


if __name__ == "__main__":
    main()
