# After RSA

**What breaks if RSA and elliptic curves fall, what has already moved, and what to do about the rest.**

Live at **[crypto.hammantlabs.com](https://crypto.hammantlabs.com)**.

On 2 December 2026 the NSA told owners of US national security systems to move to post-quantum
cryptography immediately, and NSA, CISA and the White House's cyber office said AI companies had
disclosed discoveries that "impact the security of some cryptography currently in use". Nobody has
shown RSA or elliptic curves broken. This site is a calm, sourced way to see what's exposed if they are.

- **The board:** 39 everyday things (messaging apps, the padlock, passkeys, Bitcoin, passports, Wi-Fi,
  SSH...) placed by how they'd hurt and how far they've moved. Each card has why, what to do, and a source.
- **Two ways it hurts:** *secrets* can be recorded today and read later; *signatures* can be forged
  after a break. Different clocks, different fixes.
- **My worry list:** pick what you use and get a ranked list. Export it as Markdown, CSV, an image,
  a PDF or a share link.
- **50 big websites:** a [cryptarch](https://github.com/jhammant/cryptarch) scan of well-known sites,
  every result cross-checked with OpenSSL. On 3 December 2026: 38 of 50 offer post-quantum key exchange,
  none offer the CNSA 2.0 hybrid, and all 50 use RSA or elliptic-curve certificates.
- **Test yours:** commands, a targets file and a GitHub Actions check for your own domains, plus NSA's
  six steps from advisory PP-26-4956 as a checklist you can export.

Everything runs in the browser. There's no server and nothing you type leaves the page.

## Run it locally

```bash
npm run serve        # http://127.0.0.1:8931
npm test             # checks every card is complete and sourced, and the scan summary
```

## Refresh the scan

Needs [cryptarch](https://github.com/jhammant/cryptarch) (Go 1.26+).

```bash
go install github.com/jhammant/cryptarch/cmd/cryptarch@latest
cut -f1 scripts/targets.tsv > targets.txt
cryptarch scan --json --concurrency 6 --timeout 10s @targets.txt > scan-raw.json
scripts/summarise-scan.py scan-raw.json scripts/targets.tsv > public/data/scans.json
```

To cross-check a site by hand with OpenSSL 3.5+:

```bash
echo | openssl s_client -connect example.com:443 -servername example.com -groups X25519MLKEM768 2>&1 | grep "Negotiated TLS1.3 group"
```

## Corrections

Every card should trace back to a source. If one is wrong, out of date or missing, open an issue
or a pull request against `public/data/items.json`. Placement (rows and columns) is fact; the
worry colour is a judgement call, and the reasoning is on each card.

## Credit

The idea of mapping everyday things by what they run on comes from *The Cooked Map* by
@imjustnewatai. This is a separate take with its own layout, sources and scan.

## Licence

MIT. See [LICENSE](LICENSE).
