"""Evaluate a fixed manually written query set against the entire shipped corpus."""

import argparse
import json
from pathlib import Path
from statistics import mean

from src.search import SearchEngine

BASE = Path(__file__).resolve().parent


def evaluate(engine, method, queries):
    ranks, timings, cases = [], [], []
    for query in queries:
        results = engine.search(
            query["query"], method=method, limit=len(engine.entities), include_evidence=False
        )
        rank = next(
            (i for i, row in enumerate(results, 1) if row["entity_id"] == query["entity_id"]), None
        )
        ranks.append(rank)
        timings.append(engine.last_ms)
        cases.append({"query": query["query"], "expected_id": query["entity_id"], "rank": rank})
    return {
        **{
            f"Recall@{k}": mean(rank is not None and rank <= k for rank in ranks)
            for k in (1, 5, 10)
        },
        "MRR": mean(1 / rank if rank else 0 for rank in ranks),
        "mean_ms": mean(timings),
        "cases": cases,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--bm25-only", action="store_true")
    options = parser.parse_args()
    engine = SearchEngine(dense=not options.bm25_only)
    queries = json.loads((BASE / "data" / "queries.json").read_text(encoding="utf-8"))
    identifiers = {e["entity_id"] for e in engine.entities}
    assert all(q["entity_id"] in identifiers for q in queries)
    methods = ["bm25"] if options.bm25_only else ["bm25", "dense", "hybrid"]
    output = {
        "corpus_size": len(engine.entities),
        "query_count": len(queries),
        "methods": {m: evaluate(engine, m, queries) for m in methods},
    }
    (
        BASE / "data" / ("evaluation_bm25.json" if options.bm25_only else "evaluation.json")
    ).write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    for method, stats in output["methods"].items():
        print(method, {k: round(v, 4) for k, v in stats.items() if isinstance(v, (float, int))})
