#!/usr/bin/env python3
"""Turn raw `cryptarch scan --json` output into the small file the site reads.

usage: scripts/summarise-scan.py scan-raw.json scripts/targets.tsv > public/data/scans.json
"""
import json
import sys

raw = json.load(open(sys.argv[1]))
sectors = dict(line.rstrip("\n").split("\t") for line in open(sys.argv[2]) if line.strip())

sites = []
for asset in raw["assets"]:
    host = asset["target"].rsplit(":", 1)[0]
    meta = asset.get("meta", {})
    pq = [g for g in meta.get("pq_groups", "").split(",") if g and g != "none"]
    classical = [g for g in meta.get("classical_groups", "").split(",") if g and g != "none"]
    if asset.get("error") or not meta:
        kex = "unreachable"
    elif meta.get("cnsa2_kex") == "yes":
        kex = "cnsa2"
    elif pq:
        kex = "pq"
    else:
        kex = "classical"
    sites.append({
        "host": host,
        "sector": sectors.get(host, "Other"),
        "kex": kex,
        "pqGroups": pq,
        "classicalGroups": classical,
        "classicalStillAccepted": bool(classical),
        "tls": meta.get("tls_version", ""),
        "certSig": meta.get("cert_sig_algo", ""),
        "certExpiry": meta.get("cert_expiry", ""),
        "error": asset.get("error", ""),
    })

order = {"cnsa2": 0, "pq": 1, "classical": 2, "unreachable": 3}
sites.sort(key=lambda s: (order[s["kex"]], s["sector"], s["host"]))
json.dump({
    "tool": f'{raw.get("tool")} {raw.get("version")}',
    "scanned": raw.get("generated", "")[:10],
    "sites": sites,
}, sys.stdout, indent=1)
print()
