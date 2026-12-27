"""ATLAS retrieval: BM25, real MiniLM sentence embeddings, and rank fusion."""

import hashlib
import json
import math
import re
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

BASE = Path(__file__).resolve().parents[1]
MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
TOKEN_PATTERN = re.compile(r"[^\W_]+(?:[-’'][^\W_]+)*", re.UNICODE)
STOPWORDS = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "been",
    "being",
    "by",
    "for",
    "from",
    "has",
    "have",
    "in",
    "is",
    "it",
    "its",
    "of",
    "on",
    "or",
    "that",
    "the",
    "their",
    "them",
    "there",
    "these",
    "they",
    "this",
    "to",
    "was",
    "were",
    "which",
    "who",
    "will",
    "with",
    "would",
}


def tokens(value):
    return [t.lower() for t in TOKEN_PATTERN.findall(value) if t.lower() not in STOPWORDS]


class BM25:
    def __init__(self, documents):
        self.postings = defaultdict(list)
        self.lengths = []
        self.n = len(documents)
        for index, text in enumerate(documents):
            terms = tokens(text)
            self.lengths.append(len(terms))
            for term, count in Counter(terms).items():
                self.postings[term].append((index, count))
        self.lengths = np.array(self.lengths, dtype=np.float64)
        self.average = max(1.0, float(self.lengths.mean()))

    def scores(self, query):
        result = np.zeros(self.n, dtype=np.float64)
        k, b = 1.5, 0.75
        for term in dict.fromkeys(tokens(query)):
            posting = self.postings.get(term, ())
            if not posting:
                continue
            idf = math.log1p((self.n - len(posting) + 0.5) / (len(posting) + 0.5))
            for index, count in posting:
                denominator = count + k * (1 - b + b * self.lengths[index] / self.average)
                result[index] += idf * count * (k + 1) / denominator
        return result


class DenseEncoder:
    """MiniLM Sentence Transformers ONNX export, mean pooling and L2 normalization."""

    def __init__(self, model_dir=BASE / "model"):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        self.tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=256)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(
            str(model_dir / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
        )
        self.inputs = {item.name for item in self.session.get_inputs()}

    def encode(self, texts, batch_size=16):
        result = []
        for offset in range(0, len(texts), batch_size):
            batch = self.tokenizer.encode_batch(texts[offset : offset + batch_size])
            ids = np.array([row.ids for row in batch], dtype=np.int64)
            mask = np.array([row.attention_mask for row in batch], dtype=np.int64)
            types = np.array([row.type_ids for row in batch], dtype=np.int64)
            values = {"input_ids": ids, "attention_mask": mask, "token_type_ids": types}
            hidden = self.session.run(
                None, {name: value for name, value in values.items() if name in self.inputs}
            )[0]
            weights = mask[..., None].astype(np.float32)
            pooled = (hidden * weights).sum(axis=1) / np.maximum(weights.sum(axis=1), 1e-9)
            result.append(pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-9))
        return np.concatenate(result).astype(np.float32)


def score_order(values, candidates):
    return candidates[np.argsort(-values[candidates], kind="stable")]


class SearchEngine:
    """Rank entities within the chosen category, then extract evidence for the top hits."""

    def __init__(self, data_path=BASE / "data" / "corpus.json", dense=True):
        # The distributed index uses LF, regardless of the checkout platform.
        contents = data_path.read_bytes().replace(b"\r\n", b"\n")
        self.entities = json.loads(contents)
        self.documents = [f"{e['title']}. {e['description']}" for e in self.entities]
        self.bm25 = BM25(self.documents)
        self.last_ms = 0.0
        self.encoder = None
        self.embeddings = None
        if dense:
            self.encoder = DenseEncoder()
            checksum = hashlib.sha256(contents + b"\nMiniLM-L6-v2-q8-v1").hexdigest()
            cache = data_path.with_name("embeddings.npz")
            if cache.exists():
                with np.load(cache, allow_pickle=False) as saved:
                    if str(saved["checksum"]) == checksum:
                        self.embeddings = saved["vectors"]
            if self.embeddings is None:
                self.embeddings = self.encoder.encode(self.documents)
                np.savez_compressed(cache, checksum=checksum, vectors=self.embeddings)

    def suggest(self, query, limit=7):
        phrase = query.strip().casefold()
        if len(phrase) < 2:
            return []
        matches = [entity for entity in self.entities if phrase in entity["title"].casefold()]
        matches.sort(
            key=lambda entity: (
                not entity["title"].casefold().startswith(phrase),
                len(entity["title"]),
                entity["title"].casefold(),
            )
        )
        return [
            {key: row[key] for key in ("entity_id", "title", "category_name")}
            for row in matches[:limit]
        ]

    def diagnostics(self, query, category=None):
        terms = list(dict.fromkeys(tokens(query)))
        return {
            "known_terms": [term for term in terms if term in self.bm25.postings],
            "unknown_terms": [term for term in terms if term not in self.bm25.postings],
            "candidate_count": sum(
                category is None or entity["category_name"] == category for entity in self.entities
            ),
        }

    def search(
        self,
        query,
        method="hybrid",
        category=None,
        limit=10,
        include_evidence=True,
        semantic_weight=0.5,
    ):
        if not query.strip():
            return []
        if method not in ("bm25", "dense", "hybrid"):
            raise ValueError("Unknown retrieval method")
        if not 0 <= semantic_weight <= 1:
            raise ValueError("Invalid semantic weight")
        started = time.perf_counter()
        candidates = np.array(
            [
                i
                for i, e in enumerate(self.entities)
                if category is None or e["category_name"] == category
            ],
            dtype=int,
        )
        lexical = self.bm25.scores(query)
        semantic = None
        if method != "bm25":
            if self.encoder is None:
                raise RuntimeError("Semantic model has not been loaded")
            query_vector = self.encoder.encode([query])[0]
            semantic = self.embeddings @ query_vector
        if method == "bm25":
            candidates = candidates[lexical[candidates] > 0]
            value = lexical
        elif method == "dense":
            value = semantic
        else:
            value = np.zeros(len(self.entities), dtype=np.float64)
            # Weighted reciprocal rank fusion. With equal weights each list
            # contributes 1/(60 + rank). Exclude zero-score lexical matches.
            positive = candidates[lexical[candidates] > 0]
            for rank, index in enumerate(score_order(lexical, positive), 1):
                value[index] += 2 * (1 - semantic_weight) / (60 + rank)
            for rank, index in enumerate(score_order(semantic, candidates), 1):
                value[index] += 2 * semantic_weight / (60 + rank)
            if semantic_weight == 0:
                candidates = positive
        order = score_order(value, candidates)[:limit]
        results = []
        evidence_method = "bm25" if method == "hybrid" and semantic_weight == 0 else method
        for index in order:
            entry = dict(self.entities[index])
            entry.update(
                score=float(value[index]),
                bm25=float(lexical[index]),
                dense=None if semantic is None else float(semantic[index]),
                evidence=self.evidence(
                    query,
                    entry["description"],
                    evidence_method,
                    None if semantic is None else query_vector,
                )
                if include_evidence
                else None,
            )
            results.append(entry)
        self.last_ms = (time.perf_counter() - started) * 1000
        return results

    def evidence(self, query, description, method, query_vector=None):
        sentences = re.split(r"(?<=[.!?])\s+", description)
        terms = set(tokens(query))
        if method == "bm25":
            return max(sentences, key=lambda sentence: len(terms.intersection(tokens(sentence))))
        # Dense retrieval also selects the semantically closest sentence.
        if query_vector is None:
            query_vector = self.encoder.encode([query])[0]
        vectors = self.encoder.encode(sentences)
        return sentences[int(np.argmax(vectors @ query_vector))]
