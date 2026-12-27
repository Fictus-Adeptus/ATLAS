"""Reproduce the balanced development sample from the official dataset viewer."""

import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

DATA = Path(__file__).resolve().parent
SOURCE = "fancyzhx/dbpedia_14"
CATEGORIES = (
    "Company",
    "EducationalInstitution",
    "Artist",
    "Athlete",
    "OfficeHolder",
    "MeanOfTransportation",
    "Building",
    "NaturalPlace",
    "Village",
    "Animal",
    "Plant",
    "Album",
    "Film",
    "WrittenWork",
)
PER_CLASS = 100


def clean(text):
    return re.sub(r"\s+", " ", text).strip()


def fetch(label):
    params = {
        "dataset": SOURCE,
        "config": "dbpedia_14",
        "split": "train",
        "offset": label * 40000,
        "length": PER_CLASS,
    }
    url = "https://datasets-server.huggingface.co/rows?" + urlencode(params)
    for attempt in range(3):
        try:
            with urlopen(url, timeout=15) as response:
                rows = json.load(response)["rows"]
            records = []
            for entry in rows:
                row = entry["row"]
                if row["label"] != label or entry.get("truncated_cells"):
                    raise ValueError("Unexpected label or truncated source row")
                records.append(
                    {
                        "entity_id": entry["row_idx"],
                        "title": clean(row["title"]),
                        "description": clean(row["content"]),
                        "label": label,
                        "category_name": CATEGORIES[label],
                        "source_split": "train",
                    }
                )
            if len(records) != PER_CLASS:
                raise ValueError(f"Expected {PER_CLASS} rows for class {label}")
            return records
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def main():
    with ThreadPoolExecutor(max_workers=7) as executor:
        corpus = [row for records in executor.map(fetch, range(14)) for row in records]
    target = DATA / "corpus.json"
    target.write_text(
        json.dumps(corpus, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n"
    )
    print(f"{len(corpus)} entities from {SOURCE}; {PER_CLASS} per category.")


if __name__ == "__main__":
    main()
