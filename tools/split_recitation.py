#!/usr/bin/env python3
"""Split per-surah Quran recitation MP3s into verse (or thumn/eighth) MP3s with ffmpeg.

Two timing sources are supported:

  1. Exact verse timings (recommended): a JSON file containing
     [{"surah": 1, "ayah": 1, "start": 0.0, "end": 5.2}, ...]
     (seconds). Use `from-verses`.

  2. Thumn / eighth timings from smartmaker-devs/nuralhifz-data
     (data/timings_thumn/jazairi/*.json), which are available for the exact
     Yassine Al-Jazairi (`server11.mp3quran.net/qari`) recording used in
     ___DATA/Yassine_El-Jazaery/. Use `from-thumn`. With --estimate-verses
     verse boundaries inside each thumn are interpolated by word count from
     quran_muhammadi.json (approximate, not exact).

Usage examples:
  python3 tools/split_recitation.py from-verses \\
      --audio-dir ___DATA/Yassine_El-Jazaery --timings verse-timings.json \\
      --out-dir ___DATA/Yassine_El-Jazaery_verses

  python3 tools/split_recitation.py from-thumn \\
      --audio-dir ___DATA/Yassine_El-Jazaery \\
      --thumn-dir /tmp/opencode/nuralhifz-data/data/timings_thumn/jazairi \\
      --quran-json /tmp/opencode/nuralhifz-data/data/quran_muhammadi.json \\
      --out-dir ___DATA/Yassine_El-Jazaery_verses --estimate-verses --surah 1
"""

import argparse
import json
import os
import subprocess
import sys
from collections import defaultdict
from pathlib import Path


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def cut_segment(src: Path, dst: Path, start: float, end: float, accurate: bool = True) -> None:
    """Cut [start, end) seconds from src into dst using ffmpeg."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    duration = max(0.0, end - start)
    cmd = ["ffmpeg", "-y", "-v", "error"]
    if accurate:
        # Accurate seek: decode from keyframe before start, then trim precisely.
        cmd += ["-ss", f"{start:.3f}", "-i", str(src), "-t", f"{duration:.3f}",
                "-c:a", "libmp3lame", "-b:a", "64k"]
    else:
        # Fast keyframe-based stream copy (boundaries may drift by ~0.02-0.1s).
        cmd += ["-ss", f"{start:.3f}", "-i", str(src), "-t", f"{duration:.3f}", "-c", "copy"]
    cmd += [str(dst)]
    subprocess.run(cmd, check=True)


def load_word_counts(quran_json: Path) -> dict[tuple[int, int], int]:
    verses = json.loads(quran_json.read_text(encoding="utf-8"))
    return {(v["sura"], v["aya"]): int(v.get("word_count", 1) or 1) for v in verses}


def interpolate_verses(segments: list[dict], surah: int, word_counts: dict[tuple[int, int], int]):
    """Return [(ayah, start, end)] estimated from thumn segments by word count."""
    result = []
    for seg in segments:
        start_t = float(seg["start"])
        end_t = float(seg["end"])
        first = int(seg["first_verse"])
        last = int(seg["last_verse"])
        weights = [max(1, word_counts.get((surah, a), 1)) for a in range(first, last + 1)]
        total = sum(weights)
        cursor = start_t
        for aya, w in zip(range(first, last + 1), weights):
            nxt = end_t if aya == last else cursor + (end_t - start_t) * w / total
            result.append((aya, cursor, nxt))
            cursor = nxt
    return result


def cmd_from_verses(args) -> None:
    timings = json.loads(Path(args.timings).read_text(encoding="utf-8"))
    by_surah = defaultdict(list)
    for row in timings:
        by_surah[int(row["surah"])].append(
            (int(row["ayah"]), float(row["start"]), float(row["end"]))
        )
    selected = [args.surah] if args.surah else sorted(by_surah)
    for surah in selected:
        src = Path(args.audio_dir) / f"{surah:03d}.mp3"
        if not src.exists():
            print(f"skip {surah}: {src} not found", file=sys.stderr)
            continue
        for aya, start, end in sorted(by_surah[surah]):
            dst = Path(args.out_dir) / f"{surah:03d}{aya:03d}.mp3"
            cut_segment(src, dst, start, end, accurate=not args.fast)
        print(f"surah {surah}: {len(by_surah[surah])} verses")


def cmd_from_thumn(args) -> None:
    thumn_dir = Path(args.thumn_dir)
    word_counts = load_word_counts(Path(args.quran_json)) if args.estimate_verses else {}
    wanted = [args.surah] if args.surah else None
    files = sorted(thumn_dir.glob("*.json"), key=lambda p: int(p.stem))
    for p in files:
        surah = int(p.stem)
        if wanted and surah not in wanted:
            continue
        src = Path(args.audio_dir) / f"{surah:03d}.mp3"
        if not src.exists():
            print(f"skip {surah}: {src} not found", file=sys.stderr)
            continue
        doc = json.loads(p.read_text(encoding="utf-8"))
        segments = [s for s in doc.get("segments", []) if isinstance(s.get("start"), (int, float))
                    and isinstance(s.get("end"), (int, float))]
        if not segments:
            print(f"skip {surah}: no complete thumn segments", file=sys.stderr)
            continue
        if args.estimate_verses:
            verses = interpolate_verses(segments, surah, word_counts)
            for aya, start, end in verses:
                dst = Path(args.out_dir) / f"{surah:03d}{aya:03d}.mp3"
                cut_segment(src, dst, start, end, accurate=not args.fast)
            print(f"surah {surah}: {len(verses)} estimated verse clips")
        else:
            for seg in segments:
                dst = Path(args.out_dir) / "thumn" / f"{surah:03d}_eighth{seg['eighth_id']:03d}.mp3"
                cut_segment(src, dst, float(seg["start"]), float(seg["end"]), accurate=not args.fast)
            print(f"surah {surah}: {len(segments)} thumn clips")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)

    p1 = sub.add_parser("from-verses", help="Split using exact verse start/end timestamps")
    p1.add_argument("--audio-dir", required=True)
    p1.add_argument("--timings", required=True, help="JSON with surah/ayah/start/end (seconds)")
    p1.add_argument("--out-dir", required=True)
    p1.add_argument("--surah", type=int)
    p1.add_argument("--fast", action="store_true", help="Stream copy instead of re-encoding")
    p1.set_defaults(func=cmd_from_verses)

    p2 = sub.add_parser("from-thumn", help="Split using nuralhifz-data thumn timings")
    p2.add_argument("--audio-dir", required=True)
    p2.add_argument("--thumn-dir", required=True)
    p2.add_argument("--quran-json", required=True, help="quran_muhammadi.json for word counts")
    p2.add_argument("--out-dir", required=True)
    p2.add_argument("--surah", type=int)
    p2.add_argument("--estimate-verses", action="store_true",
                    help="Interpolate verse boundaries inside each thumn by word count")
    p2.add_argument("--fast", action="store_true", help="Stream copy instead of re-encoding")
    p2.set_defaults(func=cmd_from_thumn)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
