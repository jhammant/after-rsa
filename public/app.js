/* After RSA: board, worry list, scan table and cryptarch helpers. No dependencies. */
(() => {
  "use strict";

  const LEVELS = {
    worry: { label: "Worry", hex: "#ff5d4f", rank: 0, blurb: "Old maths, and either recordings or stuck hardware make it urgent" },
    watch: { label: "Watch", hex: "#f6b443", rank: 1, blurb: "Old maths, but fixable in time by whoever runs it" },
    fine: { label: "Fine", hex: "#3fd18f", rank: 2, blurb: "Moved already, or nothing worth recording" },
    safe: { label: "Not affected", hex: "#6ea8ff", rank: 3, blurb: "Never used RSA or elliptic curves" },
  };
  const THREATS = {
    secrets: "Secrets: recorded today, read later",
    signatures: "Signatures: forged later",
    both: "Secrets and signatures",
    none: "Not built on RSA or curves",
  };
  const STATUS = {
    old: "Still on the old maths",
    partial: "Partly moved",
    moved: "Moved to post-quantum",
    never: "Never used it",
  };
  const FIX = {
    auto: "Fixes itself with updates",
    you: "Needs you to act",
    vendor: "Up to the company that runs it",
    stuck: "Can't be updated",
  };
  const CATS = {
    all: "All",
    messaging: "Messaging and calls",
    web: "Web and sign-in",
    money: "Money",
    home: "Home and devices",
    work: "Work and IT",
    files: "Files",
    everything: "Everything",
  };
  const PROFILES = {
    everyday: { label: "Everyday phone user", ids: ["saved-data", "whatsapp", "imessage", "https", "certs", "passkeys", "google-signin", "passwords", "totp", "sms", "cards", "cash", "wifi-wpa2", "bluetooth", "disk", "passport", "sim"] },
    crypto: { label: "Crypto holder", ids: ["saved-data", "bitcoin", "satoshi", "ethereum", "hardware-wallet", "monero", "https", "passkeys", "totp", "sms"] },
    site: { label: "I run a website", ids: ["saved-data", "https", "certs", "dnssec", "dkim", "google-signin", "passkeys", "passwords", "code-signing"] },
    it: { label: "IT / security team", ids: ["saved-data", "ssh", "wireguard", "kerberos", "code-signing", "firmware", "certs", "https", "dnssec", "dkim", "disk", "zoom", "passkeys"] },
    none: { label: "Start empty", ids: [] },
  };
  const NSA_STEPS = [
    ["Inventory every use of cryptography", "TLS, IPsec, SSH, PKI, code signing. Flag anything in neither CNSA 2.0 nor CNSA 1.0.", "cryptarch scan --cbom estate.cbom.json @targets.txt"],
    ["Move TLS to 1.3 with post-quantum key exchange", "Use an RFC 10024 hybrid if you need one. Remove weaker curves and DH groups.", "cryptarch scan @targets.txt   # lists each curve to remove"],
    ["Stand up post-quantum CAs and roots of trust", "Meanwhile, base new roots on RSA-3072 or P-384.", ""],
    ["Reissue certificates and re-sign firmware", "Long-lived certificates and firmware first: they can't be fixed once fielded.", "cryptarch scan --certs /etc/ssl/certs"],
    ["Update software and firmware to turn post-quantum on", "Ask every vendor for dates. Put CNSA 2.0 in new contracts.", ""],
    ["Isolate what can't be upgraded, and keep watching", "Plan replacements, and detect the weak cryptography that's left.", "cryptarch scan --require-cnsa 1.0 @targets.txt   # in CI"],
  ];
  const SITE = "https://crypto.hammantlabs.com/";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (msg) => {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("on"), 1800);
  };
  const download = (name, text, type = "text/plain") => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copy = async (text, msg = "Copied") => {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast("Copy failed: select and copy by hand");
    }
  };

  let ITEMS = [];
  let BY_ID = {};
  const state = { cat: "all", q: "", mine: new Set() };

  /* ---------- board ---------- */
  function renderLegend() {
    $("#legend").innerHTML = Object.values(LEVELS)
      .map((l) => `<span style="--c:${l.hex}" title="${esc(l.blurb)}">${l.label}</span>`)
      .join("");
  }

  function renderCatChips() {
    $("#cat-chips").innerHTML = Object.entries(CATS)
      .map(([k, v]) => `<button class="chip" data-cat="${k}" aria-pressed="${state.cat === k}">${v}</button>`)
      .join("");
    $$("#cat-chips .chip").forEach((b) =>
      b.addEventListener("click", () => {
        state.cat = b.dataset.cat;
        renderCatChips();
        applyFilter();
      })
    );
  }

  function tile(it) {
    const lv = LEVELS[it.level];
    return `<button class="tile" data-id="${it.id}" style="--c:${lv.hex}" aria-label="${esc(it.name)}: ${lv.label}">
      <span class="ic" aria-hidden="true">${it.icon}</span>
      <span><span class="nm">${esc(it.name)}</span>${it.threat === "both" ? '<span class="both">+SIG</span>' : ""}<span class="sh">${esc(it.short)}</span></span>
    </button>`;
  }

  function renderBoard() {
    const rows = [
      ["secrets", "Secrets", "Recorded today, read later", (i) => i.threat === "secrets" || i.threat === "both"],
      ["signatures", "Signatures", "Forged later", (i) => i.threat === "signatures"],
    ];
    const cols = [
      ["old", "Still old maths", "RSA or curves only"],
      ["partial", "Partly moved", "optional, or half the job"],
      ["moved", "Moved", "post-quantum by default"],
    ];
    const sortFn = (a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank || a.name.localeCompare(b.name);
    let html = `<div class="colhead corner"></div>` + cols.map(([, t, e]) => `<div class="colhead">${t} <em>${e}</em></div>`).join("");
    for (const [, title, sub, pred] of rows) {
      html += `<div class="rowhead"><b>${title}</b>${sub}</div>`;
      for (const [status, t] of cols) {
        const items = ITEMS.filter((i) => pred(i) && i.status === status).sort(sortFn);
        html += `<div class="cell ${status}" data-label="${title} · ${t}">${items.map(tile).join("")}</div>`;
      }
    }
    const never = ITEMS.filter((i) => i.threat === "none").sort((a, b) => a.name.localeCompare(b.name));
    html += `<div class="rowhead"><b>Neither</b>Never used RSA or curves</div><div class="cell never-row" data-label="Never used RSA or curves">${never.map(tile).join("")}</div>`;
    $("#board-grid").innerHTML = html;
    $$("#board-grid .tile").forEach((b) => b.addEventListener("click", () => openDrawer(b.dataset.id)));
    applyFilter();
  }

  function matches(it) {
    const catOk = state.cat === "all" || it.cat === state.cat;
    const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const q = norm(state.q);
    const qOk = !q || norm([it.name, it.short, it.why, CATS[it.cat]].join(" ")).includes(q);
    return catOk && qOk;
  }

  function applyFilter() {
    $$("#board-grid .tile").forEach((b) => {
      const it = BY_ID[b.dataset.id];
      b.classList.toggle("dim", !matches(it));
    });
  }

  function openDrawer(id) {
    const it = BY_ID[id];
    const lv = LEVELS[it.level];
    const inList = state.mine.has(id);
    $("#d-body").innerHTML = `
      <div class="big" aria-hidden="true">${it.icon}</div>
      <h3 id="d-title">${esc(it.name)}</h3>
      <div class="badges">
        <span class="badge lv" style="--c:${lv.hex}">${lv.label}</span>
        <span class="badge">${THREATS[it.threat]}</span>
        <span class="badge">${STATUS[it.status]}</span>
        <span class="badge">${FIX[it.fix]}</span>
      </div>
      <h4>Why it's here</h4><p>${esc(it.why)}</p>
      <h4>What to do</h4><p>${esc(it.todo)}</p>
      ${it.sources.length ? `<h4>Sources</h4><ul>${it.sources.map((s) => `<li><a href="${esc(s.u)}" ${s.u.startsWith("#") ? "" : 'target="_blank" rel="noopener"'}>${esc(s.t)}</a></li>`).join("")}</ul>` : ""}
      <div class="exports" style="margin-top:22px"><button class="btn small" id="d-toggle">${inList ? "Remove from my list" : "Add to my list"}</button></div>`;
    $("#d-toggle").addEventListener("click", () => {
      toggleMine(id);
      openDrawer(id);
    });
    $$("#d-body a[href^='#']").forEach((a) => a.addEventListener("click", () => $("#drawer").close()));
    const d = $("#drawer");
    if (!d.open) d.showModal();
  }

  /* ---------- worry list ---------- */
  function renderProfiles() {
    $("#profiles").innerHTML = Object.entries(PROFILES)
      .map(([k, p]) => `<button class="chip" data-profile="${k}">${p.label}</button>`)
      .join("");
    $$("#profiles .chip").forEach((b) =>
      b.addEventListener("click", () => {
        state.mine = new Set(PROFILES[b.dataset.profile].ids);
        $$("#profiles .chip").forEach((x) => x.setAttribute("aria-pressed", x === b));
        syncMine();
      })
    );
  }

  function renderPicker() {
    const groups = Object.keys(CATS).filter((c) => c !== "all");
    $("#picker").innerHTML = groups
      .map((c) => {
        const items = ITEMS.filter((i) => i.cat === c);
        if (!items.length) return "";
        return `<div><h4>${CATS[c]}</h4><div class="chips">${items
          .map((i) => `<button class="chip" data-pick="${i.id}" style="--c:${LEVELS[i.level].hex}" aria-pressed="false">${i.icon} ${esc(i.name)}</button>`)
          .join("")}</div></div>`;
      })
      .join("");
    $$("#picker .chip").forEach((b) => b.addEventListener("click", () => toggleMine(b.dataset.pick)));
  }

  function toggleMine(id) {
    state.mine.has(id) ? state.mine.delete(id) : state.mine.add(id);
    $$("#profiles .chip").forEach((x) => x.setAttribute("aria-pressed", "false"));
    syncMine();
  }

  function mineSorted() {
    const threatRank = { both: 0, secrets: 1, signatures: 2, none: 3 };
    return [...state.mine]
      .map((id) => BY_ID[id])
      .filter(Boolean)
      .sort((a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank || threatRank[a.threat] - threatRank[b.threat] || a.name.localeCompare(b.name));
  }

  function syncMine(updateHash = true) {
    $$("#picker .chip").forEach((b) => b.setAttribute("aria-pressed", state.mine.has(b.dataset.pick)));
    const list = mineSorted();
    const counts = Object.fromEntries(Object.keys(LEVELS).map((k) => [k, list.filter((i) => i.level === k).length]));
    $("#counts").innerHTML = Object.entries(LEVELS)
      .map(([k, l]) => `<div class="count" style="--c:${l.hex}"><b>${counts[k]}</b><span>${k === "safe" ? "not affected" : l.label.toLowerCase()}</span></div>`)
      .join("");
    $("#worries").innerHTML = list.length
      ? list
          .map((i) => {
            const l = LEVELS[i.level];
            return `<li style="--c:${l.hex}"><div class="t"><span aria-hidden="true">${i.icon}</span>${esc(i.name)}<small>${l.label}</small></div><p>${esc(i.todo)}</p></li>`;
          })
          .join("")
      : `<li class="empty" style="border:0;background:none">Pick a starting point or tap the things you use.</li>`;
    const hash = list.length ? "#mine=" + list.map((i) => i.id).join(",") : "";
    if (updateHash) history.replaceState(null, "", hash || location.pathname);
    applyFilter();
  }

  function mineMarkdown() {
    const list = mineSorted();
    let md = `# My After RSA worry list\n\nChecked 3 December 2026 against what each one runs on. Assumes RSA and elliptic curves fall and post-quantum maths holds.\nSource: ${SITE}\n`;
    for (const [k, l] of Object.entries(LEVELS)) {
      const g = list.filter((i) => i.level === k);
      if (!g.length) continue;
      md += `\n## ${l.label} (${g.length})\n\n`;
      for (const i of g) {
        md += `- **${i.name}**: ${i.short}.\n  - Why: ${i.why}\n  - What to do: ${i.todo}\n`;
        const src = i.sources.filter((s) => s.u.startsWith("http"));
        if (src.length) md += `  - Source: ${src.map((s) => `[${s.t}](${s.u})`).join(", ")}\n`;
      }
    }
    return md;
  }

  function mineCsv() {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [["Item", "Level", "How it hurts", "Status", "Who fixes it", "What to do", "Source"]];
    for (const i of mineSorted()) {
      rows.push([i.name, LEVELS[i.level].label, THREATS[i.threat], STATUS[i.status], FIX[i.fix], i.todo, (i.sources.find((s) => s.u.startsWith("http")) || {}).u || ""]);
    }
    return rows.map((r) => r.map(q).join(",")).join("\n") + "\n";
  }

  function drawCard() {
    const c = $("#card");
    const g = c.getContext("2d");
    const W = c.width, H = c.height;
    const list = mineSorted();
    g.fillStyle = "#0a0c11";
    g.fillRect(0, 0, W, H);
    const grad = g.createRadialGradient(W, 0, 40, W, 0, 900);
    grad.addColorStop(0, "rgba(255,93,79,0.22)");
    grad.addColorStop(1, "rgba(255,93,79,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const font = (w, s) => `${w} ${s}px -apple-system, "Segoe UI", Roboto, sans-serif`;
    g.fillStyle = "#ff5d4f";
    g.font = font(700, 28);
    g.fillText("MY WORRY LIST", 72, 110);
    g.fillStyle = "#e9ecf2";
    g.font = font(850, 120);
    g.fillText("After", 72, 230);
    const w = g.measureText("After ").width;
    g.fillStyle = "#ff5d4f";
    g.fillText("RSA", 72 + w, 230);
    const rw = g.measureText("RSA").width;
    g.fillStyle = "#e9ecf2";
    g.fillRect(72 + w, 186, rw, 9);
    // counts
    const keys = Object.keys(LEVELS);
    keys.forEach((k, n) => {
      const x = 72 + n * 240, y = 290;
      g.fillStyle = "#171b26";
      g.fillRect(x, y, 220, 120);
      g.fillStyle = LEVELS[k].hex;
      g.fillRect(x, y, 220, 6);
      g.fillStyle = "#e9ecf2";
      g.font = font(800, 56);
      g.fillText(String(list.filter((i) => i.level === k).length), x + 20, y + 72);
      g.fillStyle = "#9ba4b6";
      g.font = font(500, 24);
      g.fillText(k === "safe" ? "not affected" : LEVELS[k].label.toLowerCase(), x + 20, y + 106);
    });
    // items
    const shown = list.filter((i) => i.level !== "safe").slice(0, 8);
    let y = 470;
    g.font = font(600, 34);
    for (const i of shown) {
      g.fillStyle = "#171b26";
      g.fillRect(72, y, W - 144, 74);
      g.fillStyle = LEVELS[i.level].hex;
      g.fillRect(72, y, 8, 74);
      g.fillStyle = "#e9ecf2";
      g.font = font(600, 32);
      g.fillText(`${i.icon}  ${i.name}`.slice(0, 44), 100, y + 48);
      g.fillStyle = LEVELS[i.level].hex;
      g.font = font(700, 22);
      const lab = LEVELS[i.level].label.toUpperCase();
      g.fillText(lab, W - 100 - g.measureText(lab).width, y + 46);
      y += 86;
    }
    if (!shown.length) {
      g.fillStyle = "#3fd18f";
      g.font = font(700, 40);
      g.fillText("Nothing to worry about. Nice.", 72, y + 50);
    }
    const more = list.filter((i) => i.level !== "safe").length - shown.length;
    if (more > 0) {
      g.fillStyle = "#9ba4b6";
      g.font = font(500, 26);
      g.fillText(`+ ${more} more`, 72, y + 30);
    }
    g.fillStyle = "#9ba4b6";
    g.font = font(500, 28);
    g.fillText("Make yours: crypto.hammantlabs.com", 72, H - 72);
    return new Promise((r) => c.toBlob(r, "image/png"));
  }

  function bindExports() {
    $$("[data-export]").forEach((b) =>
      b.addEventListener("click", async () => {
        const kind = b.dataset.export;
        if (!state.mine.size && kind !== "print") return toast("Pick something first");
        if (kind === "link") copy(SITE + location.hash, "Link copied");
        if (kind === "md") download("after-rsa-worry-list.md", mineMarkdown(), "text/markdown");
        if (kind === "csv") download("after-rsa-worry-list.csv", mineCsv(), "text/csv");
        if (kind === "png") {
          const blob = await drawCard();
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "after-rsa-worry-list.png";
          a.click();
        }
        if (kind === "print") window.print();
      })
    );
  }

  /* ---------- scan ---------- */
  let SCAN = null;
  let sector = "All";
  const isOldCert = (s) => /RSA|ECDSA/i.test(s.certSig);

  function statTile(n, of, text, cls) {
    return `<div class="stat ${cls}"><b>${n}<span style="font-size:18px;color:var(--muted)"> / ${of}</span></b><span>${text}</span></div>`;
  }

  function renderScan() {
    const s = SCAN.sites.filter((x) => x.kex !== "unreachable");
    const n = s.length;
    const pq = s.filter((x) => x.kex === "pq" || x.kex === "cnsa2").length;
    const cnsa = s.filter((x) => x.kex === "cnsa2").length;
    const classical = s.filter((x) => x.classicalStillAccepted).length;
    const oldCert = s.filter(isOldCert).length;
    const tiles =
      statTile(pq, n, "offer post-quantum key exchange", "good") +
      statTile(cnsa, n, "offer the hybrid NSA's CNSA 2.0 asks for", "bad") +
      statTile(classical, n, "still accept the old key exchange too", "warn") +
      statTile(oldCert, n, "use RSA or elliptic-curve certificates", "bad");
    $("#hero-stats").innerHTML = tiles;
    $("#scan-stats").innerHTML = tiles;
    $("#hero-note").textContent = `cryptarch scan of ${n} well-known websites, ${SCAN.scanned}. Details below.`;
    const sectors = [...new Set(s.map((x) => x.sector))];
    $("#scan-bars").innerHTML = sectors
      .map((sec) => {
        const g = s.filter((x) => x.sector === sec);
        const p = g.filter((x) => x.kex !== "classical").length;
        return `<div class="bar"><span>${esc(sec)}</span><i><b style="width:${(100 * p) / g.length}%"></b></i><span>${p}/${g.length}</span></div>`;
      })
      .join("");
    $("#sector-chips").innerHTML = ["All", ...sectors]
      .map((x) => `<button class="chip" data-sector="${esc(x)}" aria-pressed="${x === sector}">${esc(x)}</button>`)
      .join("");
    $$("#sector-chips .chip").forEach((b) =>
      b.addEventListener("click", () => {
        sector = b.dataset.sector;
        renderScan();
      })
    );
    $("#scan-rows").innerHTML = s
      .filter((x) => sector === "All" || x.sector === sector)
      .map((x) => {
        const pqCell = x.kex === "classical" ? `<span class="no">✗ old maths only</span>` : `<span class="yes">✓ ${esc(x.pqGroups.join(", "))}</span>`;
        const cnsaCell = x.kex === "cnsa2" ? `<span class="yes">✓</span>` : `<span class="no">✗</span>`;
        return `<tr><td class="host">${esc(x.host)}</td><td>${esc(x.sector)}</td><td>${pqCell}</td><td>${cnsaCell}</td><td>${esc(x.tls)}</td><td>${esc(x.certSig.replace("SHA256-", "").replace("SHA384-", ""))}</td></tr>`;
      })
      .join("");
  }

  /* ---------- test ---------- */
  function hosts() {
    return $("#domains")
      .value.split(/\s+/)
      .map((h) => h.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
      .filter((h) => /^[a-z0-9.-]+(:\d{1,5})?$/i.test(h));
  }
  function ciYaml() {
    return `# .github/workflows/cryptarch.yml: weekly inventory of your public crypto, results in the Security tab
name: cryptarch
on:
  schedule: [{ cron: "0 6 * * 1" }]
  workflow_dispatch:
permissions:
  contents: read
  security-events: write
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with: { go-version: "1.26" }
      - run: go install github.com/jhammant/cryptarch/cmd/cryptarch@latest
      - run: cryptarch scan --sarif cryptarch.sarif --cbom cryptarch.cbom.json @targets.txt
      - uses: github/codeql-action/upload-sarif@v3
        with: { sarif_file: cryptarch.sarif }
      # When you're ready to enforce it, add a gate:
      # - run: cryptarch scan --require-cnsa 1.0 @targets.txt
`;
  }
  function renderCmds() {
    const h = hosts();
    $("#gen-cmds").textContent = h.length
      ? `cat > targets.txt <<'EOF'\n${h.join("\n")}\nEOF\ncryptarch scan @targets.txt\ncryptarch scan --cbom estate.cbom.json @targets.txt\ncryptarch scan --require-cnsa 1.0 @targets.txt   # fail if below NSA's CNSA 1.0`
      : "Add a domain above.";
  }
  function renderSteps() {
    const done = JSON.parse(localStorage.getItem("after-rsa-steps") || "[]");
    $("#nsa-steps").innerHTML = NSA_STEPS.map(
      ([t, d, cmd], n) => `<li><label><input type="checkbox" data-step="${n}" ${done.includes(n) ? "checked" : ""}><span><strong>${esc(t)}</strong><small>${esc(d)}</small>${cmd ? `<small><code>${esc(cmd)}</code></small>` : ""}</span></label></li>`
    ).join("");
    $$("#nsa-steps input").forEach((c) =>
      c.addEventListener("change", () => {
        const on = $$("#nsa-steps input").filter((x) => x.checked).map((x) => +x.dataset.step);
        localStorage.setItem("after-rsa-steps", JSON.stringify(on));
      })
    );
  }
  function planMarkdown() {
    const done = $$("#nsa-steps input").filter((x) => x.checked).map((x) => +x.dataset.step);
    let md = `# Post-quantum plan\n\nBased on NSA advisory PP-26-4956, Immediate Actions to Push Toward Post-Quantum (2 December 2026).\nMade with ${SITE}\n\n`;
    NSA_STEPS.forEach(([t, d, cmd], n) => {
      md += `- [${done.includes(n) ? "x" : " "}] **${t}**. ${d}${cmd ? `\n  \`${cmd}\`` : ""}\n`;
    });
    const h = hosts();
    if (h.length) md += `\n## Targets\n\n\`\`\`text\n${h.join("\n")}\n\`\`\`\n\nInstall: \`go install github.com/jhammant/cryptarch/cmd/cryptarch@latest\`\n`;
    return md;
  }
  function bindTest() {
    $("#domains").addEventListener("input", renderCmds);
    renderCmds();
    renderSteps();
    $("#dl-targets").addEventListener("click", () => (hosts().length ? download("targets.txt", hosts().join("\n") + "\n") : toast("Add a domain first")));
    $("#dl-ci").addEventListener("click", () => download("cryptarch.yml", ciYaml(), "text/yaml"));
    $("#dl-plan").addEventListener("click", () => download("post-quantum-plan.md", planMarkdown(), "text/markdown"));
    $$("[data-copy]").forEach((b) => b.addEventListener("click", () => copy(b.parentElement.textContent.replace(/^Copy/, "").trim())));
  }

  /* ---------- boot ---------- */
  async function boot() {
    const [items, scans] = await Promise.all([
      fetch("./data/items.json").then((r) => r.json()),
      fetch("./data/scans.json").then((r) => r.json()),
    ]);
    ITEMS = items.items;
    BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
    SCAN = scans;
    renderLegend();
    renderCatChips();
    renderBoard();
    renderProfiles();
    renderPicker();
    const fromHash = location.hash.startsWith("#mine=") ? location.hash.slice(6).split(",").filter((id) => BY_ID[id]) : null;
    state.mine = new Set(fromHash && fromHash.length ? fromHash : PROFILES.everyday.ids);
    if (!fromHash) $('#profiles [data-profile="everyday"]').setAttribute("aria-pressed", "true");
    syncMine(false);
    if (fromHash) $("#mine").scrollIntoView();
    renderScan();
    bindExports();
    bindTest();
    $("#search").addEventListener("input", (e) => {
      state.q = e.target.value;
      applyFilter();
    });
    $("#d-close").addEventListener("click", () => $("#drawer").close());
    $("#drawer").addEventListener("click", (e) => {
      if (e.target.id === "drawer") $("#drawer").close();
    });
  }
  boot().catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML("afterbegin", `<p style="padding:20px;color:#ff5d4f">Couldn't load the data: ${esc(e.message)}</p>`);
  });
})();
