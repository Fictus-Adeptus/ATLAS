"""Download the pinned, quantized official Sentence Transformers ONNX model."""

import hashlib
from pathlib import Path
from urllib.request import urlretrieve

MODEL = Path(__file__).resolve().parents[1] / "model"
REV = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
BASE = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/" + REV


FILES = {
    "onnx/model_quint8_avx2.onnx": (
        "model.onnx",
        "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
    ),
    "tokenizer.json": (
        "tokenizer.json",
        "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
    ),
}

if __name__ == "__main__":
    MODEL.mkdir(exist_ok=True)
    for source, (name, expected) in FILES.items():
        target = MODEL / name
        temporary = target.with_suffix(".tmp")
        urlretrieve(f"{BASE}/{source}", temporary)
        with temporary.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != expected:
            temporary.unlink()
            raise ValueError(f"Unexpected checksum for {name}")
        temporary.replace(target)
        print(f"{name}: {target.stat().st_size:,} bytes")
