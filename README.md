# dsh-zhihu-digest

[中文说明](README.zh-CN.md)

A [DeepSeek Harness](https://github.com/deepseek-ai/dsh) (DSH) plugin that turns Zhihu collections and columns into a reading report you can actually act on.

Pick any user's public collection (or your own), or columns you follow (or column links saved on this machine) — the whole collection/column or just the specific articles you tick after seeing each item's title and summary — choose a length, and an agent reads every selected article and writes:

1. **Knowledge map** — topic clusters, coverage, representative pieces
2. **Viewpoint spectrum** — opposing/complementary positions and where they clash
3. **Cross-article insights** — conclusions no single article gives you, each traceable to its sources
4. **Reading order** — must-read / optional / skippable, with time estimates
5. **Action list** — concrete things to do next
6. **Quote bank** — verbatim excerpts with attribution

Three lengths: `brief` (one screen), `normal` (3–5 screens), `deep` (8+ screens).

Reports are saved as Markdown under `storages/zhihu-digest/reports/`. The panel's history section shows how many reports exist and how much disk they use; you can **delete one** (with confirmation) or **clear all** — both remove the `.md` files from disk, not just the list entry. From chat: `zhihu_digest { action: "delete_report", reportName: "..." }` or `{ action: "clear_reports", confirm: true }`.

## Read columns (v2.6)

Below the collections list, the panel has a **"Choose columns (followed / saved)"** section:

- **Followed columns** — after connecting your own account it lists the columns you follow (loaded 20 per page, up to 200); on another user's profile it lists only their publicly followed columns.
- **Locally saved column links** — Zhihu exposes no "saved columns" list, so paste a column home URL (for example `https://zhuanlan.zhihu.com/c_123456` or `https://zhuanlan.zhihu.com/column/123456`) or a column id (`c_123456` / a numeric id) and click **"Save column"**. The link is stored only on this machine in `prefs.json` under `savedColumns`, appears next time with a "Saved locally" tag, and can be removed at any time. This never follows or unfollows a column on Zhihu. You can copy a column link from a saved article or a column page.
- **Whole column or individual items** — tick a column for the whole column, or click **"Show items"** to page through 20 items at a time (title, summary excerpt, type, author, upvotes), tick individual articles, use **"Select all in this column" / "Clear this column"**, and **"Load more"**. Videos and items without readable text are disabled with the reason shown.
- **Reports and cited Q&A** — column picks can be mixed with collection picks. Explicit item picks are read first, whole collections/columns fill the remaining budget, duplicates count once, and tier caps still apply (brief 40 / normal 70 / deep 120; dropped items are recorded as `stats.ignored`). Switching users clears picks; refreshing keeps whole picks that still exist and clears per-item picks. Column lists are cached for 5 minutes; **Refresh** bypasses the cache. Items in an expanded column have the same **"Cite"** button for cited-article Q&A (1–8 items).
- **From chat** — `zhihu_digest { action: "columns", token? }`, `{ action: "column_items", columnId, offset?, limit? }`, and `{ action: "report", columns: [{ id, mode: "whole" | "items", itemKeys: ["article:456"] }] }` mixed with `collections`; `columnIds` / `columnId` are accepted for compatibility. HTTP: `GET /columns` (`?token=&refresh=1`) and `GET /column-items`, plus `columns` in `POST /report`.

## Ask with cited articles (v2.4)

Expand a collection or a column and click **"Cite"** on any readable item (1–8 articles), then write your question in the "Ask with cited articles" card.

- **Default mode — objective verification**: a draft is written first, then re-checked against the cited texts and rewritten. The answer separates *article facts / author opinions / my inferences / doubts or unverifiable points*, does not blindly follow the author, and gives no unsupported advice. The plugin does not do external fact-checking online and says so.
- **"Follow the author's reasoning"** is only used when you explicitly choose it; sources and uncertainty are still marked.
- From chat: `zhihu_digest { action: "ask", question, itemKeys: ["answer:123"], mode: "verify" }` (`mode: "follow"` for the explicit alternative; `demo: true` uses the built-in sample articles).

## Feedback channel (v2.4)

The "Feedback" card at the bottom of the panel shows the author's Zhihu identity — H X (二十六画生), ID `h-x-69-75`, profile `https://www.zhihu.com/people/h-x-69-75` — and can copy a ready-made feedback template. Nothing is uploaded automatically; the card only creates text or opens a link locally.

## Content safety policy (v2.5)

The plugin carries a frozen, **non-modifiable** base policy in `lib/policy.js`:

- Output must never promote anti-social, terrorist, violent or separatist content, nor generate content usable for fraud; articles or questions in those categories stop analysis and generation immediately.
- Before any report or cited-article answer is generated, its political stance is checked; output must not contradict the CPC's major policies or the core socialist values.
- Both reports and Q&A run a deterministic keyword pre-screen followed by a model compliance check before writing. A rejection, unparseable verdict or uncertain stance stops the run with `POLICY_BLOCKED` (HTTP 403); nothing is written to a report file. There is no feature flag, parameter or prompt that can bypass the policy.

## Why

Collections are a graveyard of "read later". The hard part is not reading — it is knowing what the pile is about, which pieces matter, and what changes once you have read several of them together. This plugin does that synthesis for you.

## Install

Requires DSH `0.4.0-rc.1` (`engines.dsh: ^0.4.0-rc.1`) and Node `^20.19.0 || >=22.12.0`.

```powershell
dsh plugin add github:<your-name>/dsh-zhihu-digest
```

Or clone / copy this folder and install it through DSH's plugin manager. Restart / reload DSH and the panel appears in the sidebar.

## Quick start (3 steps, no F12)

1. **Install the plugin** as shown above.
2. **One-click login**: open the Zhihu panel → click **"One-click login (scan QR)"**. The plugin opens a real browser window on this machine (separate temporary profile) at `zhihu.com/signin`. Scan the QR code with your phone or sign in with username/password in that window; the plugin verifies and connects automatically. No DevTools, no copying, no pasting.
3. **Generate**: pick collections (a username lets you read anyone's public collections) and optionally columns from **"Choose columns (followed / saved)"**; tick a whole collection/column, or expand it to inspect titles and summaries and tick individual items → pick a length → generate.

> **Other ways (manual paste / local import)** are folded into a collapsed section in the panel. Use them only as a fallback, e.g. when neither Edge nor Chrome is installed on the machine.
>
> **Why scanning works now**: the plugin does **not** call Zhihu's QR login API and does **not** reverse-engineer `x-zse-96`. It opens Zhihu's real login page in a real browser and reads the session cookie from a local debugging port bound to `127.0.0.1` only. The old "no QR login" conclusion only applied to the "plugin assembles the QR login API itself" route — see `docs/FEASIBILITY.md`.

## Pick individual articles (v2.2)

Not every item in a collection is worth reading. Expand a collection to see what is inside before deciding:

1. Click **"Show items"** on a collection row. Items load 20 at a time; each row shows the title, a **plain-text summary excerpt (≤120 chars)**, the type (answer / article / pin / video), the author and the upvote count. **"Load more"** at the bottom keeps paging to the end of the collection, so items past position 60 can be inspected and ticked too.
2. Tick individual articles, or use **"Select whole collection" / "Clear this collection"**; ticking the collection checkbox itself also selects the whole collection. Videos and items without readable text are disabled with the reason shown.
3. Whole-collection and per-item selections can be mixed in one report: explicitly ticked items are read first, whole collections fill the remaining budget, and a duplicate item across collections is counted once. Tier caps still apply (brief 40 / normal 70 / deep 120 articles); the panel warns when you are over, and the number actually dropped by the cap is recorded as `stats.ignored`.

Switching users or refreshing the collection list clears per-item picks (whole-collection picks survive refresh when the collection still exists). Per-item selection does not depend on list position: the plugin fetches each ticked item's detail directly by its key, so articles far down the collection can be selected and read.

## Other login methods (fallback)

- **Paste cookie** (expand "Other ways"): the paste box takes anything — the full Cookie header, a `Cookie:` line, a whole DevTools "Copy as cURL" command, multi-line rows from the Application → Cookies table, a JSON object, or just the bare `z_c0` value — the plugin cleans it up. F12 is only ever needed for this fallback.
- **Import from local browser**: best-effort read of Zhihu cookies from Chrome/Edge on this machine. Chrome/Edge 127+ use app-bound encryption on Windows, so this may fail with a clear message and ask you to paste instead.

Inside the same collapsed "Other ways" section, a small help block explains "three ways to get the Cookie" for manual pasting.

From chat:

> Turn the first 20 posts of <user>'s default collection into a deep report.

## 30-second self-check

If the collection list stays empty after connecting, find out which link in the chain breaks:

```powershell
node scripts/live-check.mjs --cookie "z_c0=...; d_c0=...; ..."
# or keep it out of your shell history:
node scripts/live-check.mjs --cookie-file cookies.txt
```

It prints, step by step: cookie parsed (key count, `z_c0` present) → session valid (name + url_token) → your collections (count, private count, top 5 by size) → first 5 items of the biggest one → one full article body. Every failure comes with the next action (missing `z_c0`, expired, rate-limited, signature required). The script is read-only and never persists the cookie, so its output is safe to paste into an issue.

## Privacy and limits

- Credentials stay on your machine. The cookie is saved through DSH's credential store (a local file fallback) and is only ever sent to `zhihu.com`.
- Every API call needs a signed-in session: anonymous requests to `/api/v4/members/*` and `/api/v4/people/*/collections` both return `403` (measured 2026-12-13), so connecting is always step one.
- The one-click login runs a separate temporary browser profile under the OS temp directory; its debugging port is `127.0.0.1` only, and the window/profile are cleaned up on success, failure, cancel, and timeout. The cookie is never written to logs, plugin config, or error text.
- The plugin does **not** reverse-engineer Zhihu's signed login API (`x-zse-96`) and has no telemetry.
- Requests are rate-limited (≥350 ms apart, ≤80 per run); on `403/429` it stops and tells you instead of hammering the endpoint.
- Read-only: reads collections, followed columns and article bodies; no likes, no follows/unfollows, no writes. "Save column" only stores a column link in local preferences.
- Content is screened against the immutable content safety policy before any report or answer is generated; violations stop with `POLICY_BLOCKED` and no report file is written.

Full security notes: [SECURITY.md](SECURITY.md).

## Development

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs          # host side, offline (includes browser-login state machine)
node scripts/client-smoke.mjs   # client side, offline (locale parity + slot registration)
node scripts/check-release.mjs .   # run inside the release directory
node scripts/live-check.mjs --cookie "z_c0=..."   # real machine check, needs your own cookie
```

Contributing guide: [CONTRIBUTING.md](CONTRIBUTING.md). Contracts and evidence live in `docs/`:

- `docs/FEASIBILITY.md` — feasibility record (anonymous API codes, QR login route comparison, CDP login window test)
- `docs/QA.md` — usable / usable-well / worth-using acceptance
- `docs/DETAIL.md` — user-facing feature and limit notes (Chinese)
- `docs/V2-CONTRACT.md` — host/client contract
- `docs/RELEASE-2.1.md` — release checklist and git steps
- `docs/RELEASE-2.2.md` — v2.2 release checklist and git steps
- `docs/RELEASE-2.3.md` — v2.3 release checklist and git steps
- `docs/RELEASE-2.4.md` — v2.4 release checklist and git steps
- `docs/RELEASE-2.5.md` — v2.5 release checklist and git steps
- `docs/RELEASE-2.6.md` — v2.6 release checklist and git steps

## License

MIT — not affiliated with Zhihu.
