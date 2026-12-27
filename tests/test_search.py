"""Regression checks using the bundled model and data, with no network access."""

import json
import unittest
from unittest.mock import patch

import numpy as np
from evaluate import evaluate
from src.search import BASE, BM25, DenseEncoder, SearchEngine, tokens


class RetrievalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.queries = json.loads((BASE / "data/queries.json").read_text(encoding="utf-8"))
        # A clean checkout must not need to encode all 1,400 documents.
        with patch.object(DenseEncoder, "encode", side_effect=AssertionError("Index cache miss")):
            cls.engine = SearchEngine()

    def test_vocabulary(self):
        self.assertEqual(tokens("The well-known Artist"), ["well-known", "artist"])
        scores = BM25(["red blue", "blue"]).scores("red")
        self.assertGreater(scores[0], 0)
        self.assertEqual(scores[1], 0)

    def test_index_shape_and_normalization(self):
        vectors = self.engine.embeddings
        self.assertEqual(vectors.shape, (1400, 384))
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5)

    def test_reference_rankings(self):
        report = json.loads((BASE / "data/evaluation.json").read_text(encoding="utf-8"))
        for method in ("bm25", "dense", "hybrid"):
            with self.subTest(method=method):
                actual = evaluate(self.engine, method, self.queries)
                self.assertEqual(actual["cases"], report["methods"][method]["cases"])

    def test_weight_endpoints(self):
        def ids(method, weight):
            rows = self.engine.search(
                self.queries[0]["query"], method, semantic_weight=weight, include_evidence=False
            )
            return [row["entity_id"] for row in rows]

        self.assertEqual(ids("hybrid", 0), ids("bm25", 0))
        self.assertEqual(ids("hybrid", 1), ids("dense", 1))

    def test_filter_and_evidence(self):
        rows = self.engine.search("author of The Night Circus", category="Artist", limit=5)
        self.assertEqual(rows[0]["title"], "Erin Morgenstern")
        self.assertEqual(len(rows), 5)
        for row in rows:
            self.assertEqual(row["category_name"], "Artist")
            self.assertIn(row["evidence"], row["description"])

    def test_validation(self):
        self.assertEqual(self.engine.search("   "), [])
        self.assertEqual(self.engine.suggest("a"), [])
        self.assertEqual(self.engine.search("zzzzxyzz", "bm25"), [])
        with self.assertRaises(ValueError):
            self.engine.search("test", semantic_weight=1.1)
        with self.assertRaises(ValueError):
            self.engine.search("test", method="unknown")
