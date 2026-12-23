"""Download the pinned, quantized official Sentence Transformers ONNX model."""
from pathlib import Path
from urllib.request import urlretrieve

MODEL = Path(__file__).resolve().parents[1] / 'model'
REV = '1110a243fdf4706b3f48f1d95db1a4f5529b4d41'
BASE = 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/' + REV


if __name__ == '__main__':
    MODEL.mkdir(exist_ok=True)
    for source, name in [('onnx/model_quint8_avx2.onnx', 'model.onnx'), ('tokenizer.json', 'tokenizer.json')]:
        target = MODEL / name
        temporary = target.with_suffix('.tmp')
        urlretrieve(f'{BASE}/{source}', temporary)
        temporary.replace(target)
        print(f'{name}: {target.stat().st_size:,} bytes')
