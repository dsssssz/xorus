"""Pack or verify 30 anonymous windows. No database or request bodies are archived."""
import collections
import hashlib
import json
import lzma
import math
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
pack = len(sys.argv) == 3
target = pathlib.Path(sys.argv[2]) if pack else root
target.mkdir(parents=True, exist_ok=True)
report = json.loads((root / "summary.json").read_text())
assert len(report["phases"]) == 30
assert report["checks"]["paid"] == report["checks"]["deals"] == 1801
assert report["checks"]["invalid"] == report["checks"]["negative"] == report["checks"]["duplicateMessages"] == 0
tags = set("accept chat choose deliver feed file filter login message offer publish reserve respond search services state upload".split())


def percentile(rows, p):
    ordered = sorted(s[3] for s in rows)
    return ordered[math.ceil(len(rows)*p/100)-1] / 1000


def verify(rows, stats):
    for p in [50, 95, 99]:
        assert abs(percentile(rows,p)-stats["p"+str(p)]) <= .051


all_rows = []
for start in range(0, 30, 10):
    path = target / f"windows-{start+1:02}-{start+10:02}.jsonl.xz"
    grouped = collections.defaultdict(list)
    if pack:
        for number in range(start+1, start+11):
            for line in (root/f"window{number}.jsonl").read_text().splitlines():
                grouped[number].append(json.loads(line))
    else:
        with lzma.open(path, "rt") as f:
            for line in f:
                number, *fields = json.loads(line)
                grouped[number].append(fields)
    assert sorted(grouped) == list(range(start+1,start+11))
    for number, rows in grouped.items():
        w = report["phases"][number-1]
        assert w["name"] == f"window{number}" and w["vu"] == 1000 and w["interval"] == 5000 and w["cycles"] == 6
        assert len(rows) == w["requests"] == 6480
        assert w["errors"] == w["timeouts"] == w["failures"] == 0
        assert all(len(s)==5 and s[1] in tags and s[2]==200 and all(type(s[i]) is int for i in (0,2,3,4)) for s in rows)
        verify(rows,w)
        parts = collections.defaultdict(list)
        for s in rows:
            parts[s[1]].append(s)
        assert set(parts)==tags
        for tag, subset in parts.items():
            meta=w["byType"][tag]
            assert len(subset)==meta["n"]
            verify(subset,meta)
        all_rows.extend(rows)
    if pack:
        with lzma.open(path, "wt", preset=3) as f:
            for number, rows in grouped.items():
                for row in rows:
                    print(json.dumps([number,*row],separators=(",",":")),file=f)
    print(path.name, hashlib.sha256(path.read_bytes()).hexdigest())
if pack:
    (target/"summary.json").write_text(json.dumps(report,indent=2)+"\n")
duration=sum(x["ms"] for x in report["phases"])/1000
print(duration, "s", len(all_rows), "requests", round(len(all_rows)/duration,2), "RPS")
for start,length in [(0,30),(0,10),(10,10),(20,10),(0,2),(28,2)]:
    windows=report["phases"][start:start+length]
    selected=all_rows[6480*start:6480*(start+length)]
    print(start+1,start+length,"p50/95/99",*[percentile(selected,n) for n in [50,95,99]],
          "CPU",round(sum(w["cpu"] for w in windows)/length,2),
          "RSS",max(w["rss"] for w in windows),"peak",max(w["peak"] for w in windows),
          "lag95 max",max(w["lag95"] for w in windows))
