// Checks the data the site is built from: every card is complete and sourced, and the scan
// summary is consistent. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const items = JSON.parse(readFileSync(new URL("../public/data/items.json", import.meta.url))).items;
const scans = JSON.parse(readFileSync(new URL("../public/data/scans.json", import.meta.url)));

const ENUMS = {
  threat: ["secrets", "signatures", "both", "none"],
  status: ["old", "partial", "moved", "never"],
  fix: ["auto", "you", "vendor", "stuck"],
  level: ["worry", "watch", "fine", "safe"],
  cat: ["messaging", "web", "money", "home", "work", "files", "everything"],
};

test("every item is complete and uses known values", () => {
  const ids = new Set();
  for (const it of items) {
    assert.ok(!ids.has(it.id), `duplicate id ${it.id}`);
    ids.add(it.id);
    for (const k of ["name", "icon", "short", "why", "todo"]) assert.ok(it[k]?.length, `${it.id}.${k} empty`);
    for (const [k, allowed] of Object.entries(ENUMS)) assert.ok(allowed.includes(it[k]), `${it.id}.${k}=${it[k]}`);
  }
});

test("every item but cash cites a source", () => {
  for (const it of items) {
    if (it.id === "cash") continue;
    assert.ok(it.sources.length > 0, `${it.id} has no source`);
    for (const s of it.sources) assert.match(s.u, /^(https:\/\/|#)/, `${it.id} source ${s.u}`);
  }
});

test("status and threat agree", () => {
  for (const it of items) {
    assert.equal(it.threat === "none", it.status === "never", `${it.id}: 'never' status goes with no RSA/curves`);
    if (it.threat === "none") assert.equal(it.level, "safe", `${it.id} is unaffected so should be 'safe'`);
    if (it.status === "moved") assert.ok(["fine", "safe"].includes(it.level), `${it.id} has moved but is ${it.level}`);
  }
});

test("scan summary is consistent", () => {
  assert.ok(scans.sites.length >= 40);
  for (const s of scans.sites) {
    assert.ok(["pq", "cnsa2", "classical", "unreachable"].includes(s.kex), s.host);
    assert.ok(!s.pqGroups.includes("none"), `${s.host}: 'none' leaked into pqGroups`);
    assert.equal(s.kex === "classical", s.pqGroups.length === 0, `${s.host}: kex and pqGroups disagree`);
  }
});

test("summarise-scan drops cryptarch's 'none' placeholder", () => {
  const dir = mkdtempSync(join(tmpdir(), "after-rsa-"));
  const raw = {
    tool: "cryptarch", version: "0.2.0", generated: "2026-12-03T00:00:00Z",
    assets: [
      { target: "a.example:443", meta: { pq_groups: "none", classical_groups: "X25519,P-256", cnsa2_kex: "no", tls_version: "TLS 1.2", cert_sig_algo: "SHA256-RSA" } },
      { target: "b.example:443", meta: { pq_groups: "X25519MLKEM768", classical_groups: "X25519", cnsa2_kex: "no", tls_version: "TLS 1.3", cert_sig_algo: "ECDSA-SHA256" } },
    ],
  };
  writeFileSync(join(dir, "raw.json"), JSON.stringify(raw));
  writeFileSync(join(dir, "t.tsv"), "a.example\tTest\nb.example\tTest\n");
  const out = JSON.parse(execFileSync("python3", [new URL("../scripts/summarise-scan.py", import.meta.url).pathname, join(dir, "raw.json"), join(dir, "t.tsv")]));
  const byHost = Object.fromEntries(out.sites.map((s) => [s.host, s]));
  assert.equal(byHost["a.example"].kex, "classical");
  assert.deepEqual(byHost["a.example"].pqGroups, []);
  assert.equal(byHost["b.example"].kex, "pq");
});
