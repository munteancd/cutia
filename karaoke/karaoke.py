"""Pregătește o piesă pentru pagina Karaoke din Cutia, pe laptop, fără cloud plătit.

    Karaoke.cmd <link sau fișier> [--titlu T] [--artist A] [--versuri fisier.txt] [--limba ro]

Pași: ia piesa, desparte vocea de negativ (Demucs), caută versurile pe LRCLIB (sau le ia din fișier, sau le scrie după
auz), potrivește fiecare cuvânt cu vocea (Whisper), face negativul în toate tonurile și urcă totul pe server2.
Piesele stau în data/karaoke (nu ajung pe GitHub).
"""
import argparse
import json
import os
import re
import statistics
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "karaoke"
KEYS = range(-6, 5)  # semitonuri
SERVER, REMOTE = "cristi@192.168.0.106", "cutia/data/karaoke"
SSH = Path(os.environ.get("SystemRoot", "C:/Windows")) / "System32/OpenSSH"


def run(*cmd, **kw):
    return subprocess.run([str(c) for c in cmd], check=True, **kw)


def norm(word: str) -> str:
    plain = unicodedata.normalize("NFKD", word.lower())
    return "".join(c for c in plain if c.isalnum())


def slug(text: str) -> str:
    plain = "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:60] or "piesa"


def clean_title(title: str) -> str:
    """„X - Y (Official Video) [HD]" -> „X - Y"."""
    return re.sub(r"\s*[(\[][^)\]]*(official|video|audio|lyric|hd|hq|4k|remaster|versuri|karaoke)[^)\]]*[)\]]", "", title, flags=re.I).strip()


def fetch(src: str, tmp: Path) -> tuple[Path, str, str]:
    if not re.match(r"https?://", src):
        p = Path(src)
        return p, p.stem, ""
    import yt_dlp
    opts = {"format": "bestaudio/best", "outtmpl": str(tmp / "sursa.%(ext)s"), "noplaylist": True, "quiet": True, "no_warnings": True}
    with yt_dlp.YoutubeDL(opts) as y:
        info = y.extract_info(src, download=True)
        path = Path(y.prepare_filename(info))
    title = clean_title(info.get("track") or info["title"])
    artist = info.get("artist") or ""
    if not artist and " - " in title:
        artist, title = (s.strip() for s in title.split(" - ", 1))
    return path, title, artist


def parse_lrc(text: str) -> list[tuple[float, str]]:
    out = []
    for row in text.splitlines():
        stamps = re.findall(r"\[(\d+):(\d+(?:\.\d+)?)\]", row)
        words = re.sub(r"\[[^\]]*\]|<[^>]*>", "", row).strip()
        out += [(int(m) * 60 + float(s), words) for m, s in stamps if words]
    return sorted(out)


def lrclib(title: str, artist: str, dur: float) -> tuple[list, str]:
    """Versurile de pe LRCLIB: întâi cele cu timpi, de la varianta cu durata cea mai apropiată."""
    q = urllib.parse.urlencode({"track_name": title, "artist_name": artist} if artist else {"q": title})
    req = urllib.request.Request(f"https://lrclib.net/api/search?{q}", headers={"User-Agent": "karaoke-acasa/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            hits = json.load(r)
    except (OSError, ValueError) as e:
        print("  LRCLIB nu răspunde:", e)
        return [], "nimic"
    hits = [h for h in hits if abs((h.get("duration") or 0) - dur) < 12]
    hits.sort(key=lambda h: (not h.get("syncedLyrics"), abs(h["duration"] - dur)))
    for h in hits:
        if h.get("syncedLyrics"):
            return parse_lrc(h["syncedLyrics"]), "LRCLIB, cu timpi"
        if h.get("plainLyrics"):
            return [(None, s.strip()) for s in h["plainLyrics"].splitlines() if s.strip()], "LRCLIB, fără timpi"
    return [], "nimic"


def hear(voice: Path, lang: str | None) -> tuple[list, str]:
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
    from faster_whisper import WhisperModel
    model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", cpu_threads=6)
    segs, info = model.transcribe(str(voice), language=lang, word_timestamps=True, vad_filter=True, condition_on_previous_text=False)
    return onsets([(w.word.strip(), w.start, w.end) for s in segs for w in s.words if norm(w.word)], loudness(voice)), info.language


def loudness(path: Path) -> list[float]:
    """Cât de tare e vocea, la fiecare 20 ms, față de părțile ei tari."""
    import numpy as np
    raw = run("ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "f32le", "-", capture_output=True).stdout
    x = np.frombuffer(raw, dtype="<f4")
    x = np.sqrt((x[: len(x) // 160 * 160].reshape(-1, 160) ** 2).mean(1))
    return (x / (np.percentile(x, 95) or 1)).tolist()


def onsets(heard: list, loud: list[float]) -> list:
    """Whisper lipește pauza de cuvântul de după ea. Un cuvânt prea lung începe unde pornește vocea, după ultima ei tăcere."""
    out = []
    for w, s, e in heard:
        if e - s > 0.6:
            a, b = int(s * 50), int((e - 0.12) * 50)
            n = 0
            for i in range(a, min(b, len(loud))):
                n = n + 1 if loud[i] < 0.12 else 0
                if n >= 12:  # un sfert de secundă de liniște, nu doar o consoană
                    s = (i + 1) / 50
        out.append((w, s, e))
    return out


def lines_from_ear(heard: list) -> list[dict]:
    lines, row = [], []
    for k, (w, s, e) in enumerate(heard):
        row.append([w, round(s, 2), round(e, 2)])
        nxt = heard[k + 1] if k + 1 < len(heard) else None
        size = sum(len(r[0]) + 1 for r in row)
        if not nxt or nxt[1] - e > 0.7 or size > 38 or (size > 16 and w[-1] in ".,!?;"):
            lines.append({"t": row[0][1], "end": row[-1][2], "words": [r[:2] for r in row]})
            row = []
    return lines


def align(lyrics: list, heard: list) -> tuple[list[dict], float, float]:
    """Pune timp pe fiecare cuvânt din versuri. lyrics = [(secunda sau None, rândul)], heard = [(cuvânt, început, sfârșit)].

    Întoarce rândurile, cât era decalat fișierul de versuri și ce parte din cuvinte a fost chiar auzită."""
    toks = [(i, w) for i, (_, row) in enumerate(lyrics) for w in row.split()]
    real = [k for k, (_, w) in enumerate(toks) if norm(w)]
    synced = bool(lyrics) and all(t is not None for t, _ in lyrics)

    def match(ok) -> dict:
        found = {}
        blocks = SequenceMatcher(None, [norm(toks[k][1]) for k in real], [norm(h[0]) for h in heard], autojunk=False).get_matching_blocks()
        for a, b, n in blocks:
            for j in range(n):
                if ok(toks[real[a + j]][0], heard[b + j][1]):
                    found[real[a + j]] = heard[b + j]
        return found
    off = 0.0
    if synced:
        firsts = {}
        for k, (i, _) in enumerate(toks):
            firsts.setdefault(i, k)
        # fiecare rând votează: când l-am auzit minus când scrie în fișier
        votes = [h[1] - lyrics[i][0] for i, k in firsts.items() for w, h in [(norm(toks[k][1]), h) for h in heard]
                 if w == norm(h[0]) and len(w) > 1 and abs(h[1] - lyrics[i][0]) < 15]
        if votes:
            off = max(votes, key=lambda v: sum(abs(v - o) < 0.4 for o in votes))
            off = statistics.median(o for o in votes if abs(o - off) < 0.4)
        # refrenele se repetă, deci căutăm fiecare rând doar în jurul locului lui
        found = {}
        for i, k0 in firsts.items():
            start = lyrics[i][0] + off
            stop = lyrics[i + 1][0] + off if i + 1 < len(lyrics) else start + 8
            near = [h for h in heard if start - 1 < h[1] < stop + 0.5]
            ks = [k for k in real if toks[k][0] == i]
            for a, b, n in SequenceMatcher(None, [norm(toks[k][1]) for k in ks], [norm(h[0]) for h in near], autojunk=False).get_matching_blocks():
                for j in range(n):
                    found[ks[a + j]] = near[b + j]
    else:
        found = match(lambda i, t: True)

    # cuvintele neauzite primesc timp între vecinii lor
    times = [found[k][1] if k in found else None for k in range(len(toks))]
    first = {}
    for k, (i, _) in enumerate(toks):
        first.setdefault(i, k)
    if synced:
        for i, k in first.items():
            if times[k] is None:
                times[k] = lyrics[i][0] + off
    known = [k for k, t in enumerate(times) if t is not None]
    if not known:
        return [], 0.0, 0.0
    for k in range(len(times)):
        if times[k] is None:
            a = max((x for x in known if x < k), default=None)
            b = min((x for x in known if x > k), default=None)
            if a is None:
                times[k] = max(0.0, times[b] - 0.35 * (b - k))
            elif b is None:
                times[k] = times[a] + 0.35 * (k - a)
            else:
                times[k] = times[a] + min((times[b] - times[a]) / (b - a), 0.5) * (k - a)
    for k in range(1, len(times)):
        times[k] = max(times[k], times[k - 1])
    out = []
    for i, k in first.items():
        ks = [x for x in range(k, len(toks)) if toks[x][0] == i]
        last = found[ks[-1]][2] if ks[-1] in found else times[ks[-1]] + 0.5
        out.append({"t": round(times[k], 2), "end": round(max(last, times[ks[-1]] + 0.15), 2), "words": [[toks[x][1], round(times[x], 2)] for x in ks]})
    for a, b in zip(out, out[1:]):
        a["end"] = round(max(a["t"] + 0.1, min(a["end"], b["t"])), 2)
    return out, off, len(found) / max(1, len(real))


def envelope(path: Path):
    import numpy as np
    raw = run("ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "f32le", "-", capture_output=True).stdout
    x = np.abs(np.frombuffer(raw, dtype="<f4"))
    x = x[: len(x) // 40 * 40].reshape(-1, 40).mean(1)  # câte 5 ms
    return x - x.mean()


def delay_ms(ref: Path, other: Path) -> int:
    """Cu cât întârzie other față de ref (schimbarea tonului poate împinge sunetul)."""
    import numpy as np
    a, b = envelope(ref), envelope(other)
    n = min(len(a), len(b)) - 100
    score = [float(np.dot(a[50:n], b[50 + k:n + k])) for k in range(-50, 51)]
    return (int(np.argmax(score)) - 50) * 5


def encode(src: Path, dst: Path, key: int, voice: bool, trim: float = 0) -> None:
    f = [f"rubberband=pitch={2 ** (key / 12):.6f}:pitchq=quality:formant={'preserved' if voice else 'shifted'}"] if key else []
    if trim:
        f.append(f"atrim=start={trim},asetpts=PTS-STARTPTS" if trim > 0 else f"adelay={round(-trim * 1000)}:all=1")
    run("ffmpeg", "-v", "error", "-y", "-i", src, *(["-af", ",".join(f)] if f else []), "-ac", 1 if voice else 2, "-ar", 44100,
        "-c:a", "aac", "-b:a", "96k" if voice else "160k", "-movflags", "+faststart", dst)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("sursa")
    for a in ("--titlu", "--artist", "--versuri", "--limba"):
        p.add_argument(a)
    p.add_argument("--local", action="store_true", help="nu urca pe server2")
    a = p.parse_args()
    t0 = time.time()

    def step(s):
        print(f"[{time.time() - t0:4.0f} s] {s}", flush=True)
    with tempfile.TemporaryDirectory(prefix="karaoke-") as d:
        tmp = Path(d)
        step("Iau piesa")
        src, title, artist = fetch(a.sursa, tmp)
        title, artist = a.titlu or title, a.artist if a.artist is not None else artist
        wav = tmp / "piesa.wav"
        run("ffmpeg", "-v", "error", "-y", "-i", src, "-ac", 2, "-ar", 44100, wav)
        dur = (wav.stat().st_size - 44) / (44100 * 4)
        step(f"{artist + ' - ' if artist else ''}{title}, {dur / 60:.1f} min. Despart vocea")
        run(sys.executable, "-m", "demucs", "--two-stems", "vocals", "-n", "htdemucs", "-o", tmp / "out", wav, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        voice, back = (tmp / "out" / "htdemucs" / "piesa" / n for n in ("vocals.wav", "no_vocals.wav"))
        step("Caut versurile")
        if a.versuri:
            lyrics, source = [(None, s.strip()) for s in Path(a.versuri).read_text(encoding="utf-8").splitlines() if s.strip() and not s.startswith("[")], "fișierul tău"
        else:
            lyrics, source = lrclib(title, artist, dur)
        step(f"Versuri: {source}. Ascult vocea")
        heard, lang = hear(voice, a.limba)
        lines, off, share = align(lyrics, heard)
        if not lyrics:
            lines, source = lines_from_ear(heard), "scrise după auz"
        elif share < 0.35:
            print(f"  ATENȚIE: doar {share:.0%} din cuvinte se potrivesc; verifică dacă sunt versurile piesei ăsteia")
        step(f"{len(lines)} rânduri, {share:.0%} din cuvinte potrivite, decalaj {off:+.2f} s. Fac tonurile")
        name = slug(f"{artist} {title}")
        dst = OUT / name
        dst.mkdir(parents=True, exist_ok=True)
        encode(back, dst / "negativ_0.m4a", 0, False)
        encode(voice, dst / "voce_0.m4a", 0, True)
        encode(wav, tmp / "ton.m4a", -3, False)
        late = delay_ms(wav, tmp / "ton.m4a") / 1000
        jobs = [(s, dst / f"{n}_{k}.m4a", k, v, late) for k in KEYS if k for s, n, v in ((back, "negativ", False), (voice, "voce", True))]
        with ThreadPoolExecutor(5) as pool:
            list(pool.map(lambda j: encode(*j), jobs))
        (dst / "piesa.json").write_text(json.dumps({"title": title, "artist": artist, "dur": round(dur, 2), "lang": lang, "source": source,
                                                   "match": round(share, 2), "keys": list(KEYS), "lines": lines}, ensure_ascii=False), encoding="utf-8")
        step(f"Gata în {dst} ({sum(f.stat().st_size for f in dst.iterdir()) / 1e6:.0f} MB, ton corectat cu {late * 1000:.0f} ms)")
        if not a.local:
            run(SSH / "ssh.exe", "-o", "BatchMode=yes", SERVER, f"mkdir -p {REMOTE}")
            run(SSH / "scp.exe", "-q", "-r", "-o", "BatchMode=yes", dst, f"{SERVER}:{REMOTE}/")
            step("Urcată pe server2")


if __name__ == "__main__":
    main()
