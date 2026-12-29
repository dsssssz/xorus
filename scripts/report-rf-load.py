"""Validate and aggregate anonymous samples from scripts/load-rf.ts."""
import collections
import json
import math
import pathlib
import re
import sys


def quantiles(data):
    values = sorted(row[3] for row in data)
    return [round(values[math.ceil(len(values)*q/100)-1]/1000, 3) for q in (50, 95, 99)]


for path in sys.argv[1:] or [".wbuild/rf-full"]:
    root = pathlib.Path(path)
    summary = json.loads((root / "summary.json").read_text())
    samples = []
    duration = 0
    for phase in summary["phases"]:
        data = [json.loads(line) for line in (root / (phase["name"]+".jsonl")).read_text().splitlines()]
        assert all(len(row) == 5 and re.fullmatch("[a-zA-Z]+", row[1]) and
                   all(type(row[i]) is int for i in (0, 2, 3, 4)) for row in data)
        assert len(data) == phase["requests"]
        assert sum(row[2] != 200 for row in data) == phase["errors"]
        assert sum(row[2] == -1 for row in data) == phase["timeouts"]
        assert all(abs(phase[k]-q) <= 0.051 for k, q in zip(("p50", "p95", "p99"), quantiles(data)))
        samples.extend(data)
        duration += phase["ms"]
    print(path, len(samples), "RPS", round(1000*len(samples)/duration, 2),
          "p50/95/99 ms", quantiles(samples), "codes", dict(collections.Counter(s[2] for s in samples)))
    for tag, n in sorted(collections.Counter(s[1] for s in samples).items()):
        print(" ", tag, n, quantiles([s for s in samples if s[1] == tag]))
