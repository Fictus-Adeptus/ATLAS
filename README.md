# ATLAS · Hybrid entity search

Describe an entity in English and compare how three search methods rank the same 1,400 DBpedia entries. ATLAS shows the sentence behind each match and lets you adjust the balance between keyword and semantic search.

[Download ZIP](https://github.com/Fictus-Adeptus/ATLAS/archive/refs/heads/main.zip) · [Search results](docs/recherche.png) · [Dark theme](docs/nuit.png) · [Guide en français](docs/guide.fr.md)

![ATLAS search interface with example queries over a mountain landscape](docs/accueil.png)

## Try a search

**Windows** — Extract the ZIP and double-click `Lancer_ATLAS.cmd`. Use Python 3.12 x64 on an AVX2-capable CPU. The launcher creates a local environment and installs three direct dependencies on the first run. The model, index and corpus are included. Subsequent searches work offline.

Choose **Carrossier britannique**. The first hybrid result should be **E. D. Abbott Ltd**. Switch to BM25 and then **Sémantique** to compare the evidence. Use **Épingler** to keep up to three results side by side. The interface is in French.

<details>
<summary>Manual setup and tests</summary>

Run these commands from the project root with Python 3.12. On Linux, use `python3.12` for the first command and `.venv/bin/python` for the others.

```sh
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe app.py
```

Open the URL printed in the terminal. The default port is 8766. Use `--no-browser` for a terminal-only launch and Ctrl+C to stop the server.

```sh
.venv/Scripts/python.exe -m unittest discover -s tests -v
.venv/Scripts/python.exe evaluate.py
```

The tests check the index, ranking, filters and evidence. The second command rewrites [evaluation.json](data/evaluation.json) with fresh measurements.

</details>

## Does rank fusion help?

| Method | Target ranked first | Mean reciprocal rank |
| --- | ---: | ---: |
| BM25 | 15 / 16 | 0.958 |
| MiniLM | 14 / 16 | 0.906 |
| Equal-weight fusion | 16 / 16 | 1.000 |

Fusion placed the target first on all 16 [development queries](data/queries.json). The queries were written after reviewing the corpus and have one annotated answer each. A larger held-out set would be needed to estimate performance on new queries.

## How it works

- [Search engine](src/search.py) builds a BM25 inverted index and uses a quantized MiniLM model through ONNX Runtime. Cosine similarity ranks the normalized vectors. Weighted reciprocal rank fusion combines positions with a constant of 60.
- [Local API](app.py) applies the category filter before ranking. Only the top results need sentence-level evidence.
- [Interface](web/app.js) handles suggestions, saved comparisons and evaluation. The [animated sky](web/scene.js) pauses offscreen and respects reduced motion. No frontend build step is required.

[Dataset and model provenance](DATASET_NOTES.md) · [Model license](model/LICENSE.txt) · [Font licenses](web/fonts)
