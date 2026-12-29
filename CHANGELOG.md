# Changelog

All notable changes to this project are documented in this file.

## 2026-12-29

- **每週上游相依套件自動更新 (Weekly Upstream Update)**:
  - NPM 相依更新：`react` (`19.2.7` → `19.3.1`), `react-dom` (`19.2.7` → `19.3.1`), `tailwindcss` (`4.3.3` → `4.3.5`), `@tailwindcss/vite` (`4.3.3` → `4.3.5`), `@base-ui/react` (`1.6.0` → `1.10.0`), `lucide-react` (`1.25.0` → `1.96.0`), `react-router-dom` (`7.18.5` → `7.18.8`), `tailwind-merge` (`3.6.0` → `3.7.3`), `tw-animate-css` (`1.4.0` → `1.5.0`), `@types/react` (`19.2.17` → `19.3.4`), `@types/react-dom` (`19.2.3` → `19.3.0`), `shadcn` (`4.23.0` → `4.24.1`), `vite` (`8.4.4` → `8.4.6`), `postcss-selector-parser` (`7.1.8` → `7.2.1`)
  - Python `requirements.txt` 更新：`Flask` (`3.0.0` → `3.1.3`), `flask-cors` (`4.0.0` → `4.0.2`), `gevent` (`24.2.1` → `24.11.1`)

## 2026-10-15

- **ToBid 政府標案與採購歷程整合 (Government Procurement Intelligence)**:
  - 於 `/graph` 關係圖的節點資訊抽屜新增 `EntityTenderIntelligence` 卡片，點擊即可無縫穿透至 ToBid 查詢臺灣政府標案、歷年決標金額、主要承辦機關與投標對手。
  - 於 `/skill` 頁面新增「生態夥伴聯動：ToBid 政府標案 MCP」專區，提供 Claude Code 一鍵安裝指令（`claude mcp add --transport http tobid https://api.tobid.tw/mcp`）與跨工具 Prompt 範本。
  - 更新公開 `SKILL.md` 與 `references/api.md`，納入企業股權網絡與政府採購法第 101 條停權排查的聯合情資工作流。
  - 更新 `README.md` 說明標案查詢功能與 MCP 協同作業場景。
- **結構角色洞察整合 (Corporate Role Inference)**:
  - 於節點點擊時自動分析集團戰略角色（母公司、合資、子公司、控股載體等）與網絡戰略等級（Lv.0 - Lv.4）。
  - 建立雙端點自動容錯機制與完備單元測試。


- Conducted comprehensive 7-layer security audit across repository and runtime containers.
- Upgraded Dockerfile container base from deprecated Python 3.6 to `python:3.12-slim` to eliminate legacy OS vulnerabilities.
- Updated dependencies to resolve high and moderate CVE advisories in transitive packages.
- Added HTTP security headers middleware (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) in backend server.
- Strengthened `.gitignore` rules against environment secrets, certificates, and private keys.
- Established `.agents/skills/security-audit/SKILL.md` security review standard.

## 2026-08-25


- Fixed SVG relationship graph arrow rendering: reordered layer painting so the focus node's accent halo is drawn beneath edges, ensuring directional arrowheads pointing to the root company remain fully visible.
- Integrated `888box` media hosting API (`https://box.david888.com/api.php?action=upload`) for relationship graph sharing. Captured snapshots automatically upload to 888box CDN to generate hosted WebP image URLs, share preview pages, and metadata with the company name and canonical site URL.
- Added `GraphShareDialog` interactive share modal with live image preview, one-click share copy formatting, 888box CDN image URL copying, direct 888box view opening, PNG image download, and native system share fallback.
- Added comprehensive unit tests for `boxShare` helper covering canonical URL generation, share copy formatting, and multipart upload error resilience.

## 2026-08-24

- Enhanced Chrome WebMCP implementation with full imperative and declarative tool support according to the official specification.
- Added `open_company_network` tool with UI state navigation synchronization via React Router.
- Added Declarative WebMCP form annotations (`toolname`, `tooldescription`, `toolparamdescription`) to directory search (`/index`), navbar quick search, and relationship graph view controls (`/graph`).
- Added in-page WebMCP Live Test Runner and interactive tools explorer on `/skill`.
- Added strict character budget compliance checks (tool names ≤ 30 chars, parameter names ≤ 30 chars, parameter descriptions ≤ 150 chars, tool descriptions ≤ 500 chars, output ≤ 1500 chars).
- Supported `toolchange` event listeners on `document.modelContext` with AbortController lifecycle cleanup.
- Supported Chrome 150 `document.modelContext` with Chrome 149 `navigator.modelContext` fallback.
- Added comprehensive unit test suite covering tool registration, execution, navigation, and budget constraints.

## 2026-07-24

- Added bundled Gen Jyuu Gothic Medium and JetBrains Mono Medium fonts for the site's default Chinese and English typography.
- Updated the global CSS and SVG graph labels to use the bundled font stack without relying on an external font service.
- Documented the default font assets and usage in the README.

## 2026-07-20

- Added company-specific browser titles in the format `{company} - 888台灣的公司關係網`.
- Added mobile graph gestures: drag nodes, pan the canvas with one pointer, and pinch to zoom around the gesture midpoint.
- Added a low-opacity, repeating `DAVID888` SVG text watermark behind graph nodes and links.
- Installed Google Analytics with measurement ID `G-VSJ3K6F4BF`.
- Added desktop and mobile relationship-map screenshots to the README.
- Added unit coverage for page-title generation and graph viewport zoom calculations.
- Updated compatible transitive dependencies to resolve the current npm security advisories.
- Added complete search and social metadata, canonical URL, Open Graph and Twitter Card tags, JSON-LD structured data, static crawler-visible H1 content, SVG/32px favicons, and a 1200×630 social preview image.
- Added a public GET-only static company API and an Agent Skill that teaches LLMs how to resolve company shards, stock-code aliases, details, and relationships.
- Added an in-site Skill page with readable instructions plus copy and download actions.
- Documented that Agent Skill consumers receive structured JSON company data and interactive graph URLs, not PNG or SVG output.
- Removed the MCP and local dynamic API implementation; the supported integration surface is now the public GET-only static JSON API.
- Fixed the custom-domain deployment to build from `/`, restoring React assets, company routes, Skill URLs, and API URLs on `taiwan-company-network.david888.com`.
- Added a single-pass 404 route repair for legacy project-path and corrupted `~and~` graph URLs.
- Added bilingual AI-agent installation instructions with required files, public API verification, GET-only constraints, and explicit completion criteria.
- Corrected page titles, descriptions, structured data, and social-preview copy so they describe company registration fields and company/legal-entity relationship indexes without claiming director relationship exploration.
- Added PNG graph sharing: supported mobile browsers open the system share sheet; other browsers download the generated image.
- Added a data-semantics notice to graph cards and exported images to avoid implying verified ownership, control, or investment relationships.
- Fixed social sharing on Threads and X by excluding the page URL from file-share text, preventing an OG preview from appearing beside the generated PNG.
- Fixed SVG relationship-node taps so pointer capture and small pointer jitter no longer prevent the expanded-entity details panel from appearing.

## 2026-07-19

- Simplified the relationship controls from six two-hop permutations to three useful views: all direct relationships, upstream, and downstream. Small relationship maps now use a deterministic SVG fallback so focus companies such as TSMC remain visible with their direct links; large expansions continue to use G6.
- Connected zoom, reset, hover, and click-to-expand controls to the small-map SVG fallback.
- Made node expansion toggleable: clicking an expanded node now collapses its branch and hides descendants that are no longer connected to the focus path.
- Made directional edges explicit in the SVG relationship map with visible arrowheads ending at node boundaries.
- Enlarged graph nodes and added upstream/downstream relationship-count badges to show which nodes can be expanded.
- Added persistent recent-company history in the sidebar, graph breadcrumbs, and listed-company-first index ordering with stock-code badges.
- Added an expanded-entity panel that keeps the focus company fixed while showing the upstream and downstream entities opened from the last clicked node.
- Moved the three relationship controls above the graph, replaced the utility navbar with breadcrumbs and a company search box, and refreshed graph colours with a warm high-contrast palette.
- Renamed the product to 888台灣的公司關係網, added draggable SVG nodes and auto-fit after graph updates, and removed the duplicate right-side focus panel.
- Added david888.com to the footer and installed the WebTalk origin-scoped chat widget site-wide.
- Migrated the client build from Create React App to Vite and updated the React/Tailwind/shadcn UI stack.
- Replaced `react-force-graph-2d` with AntV G6 for the relationship explorer. The graph now has bounded native zoom, force layout, stable labels, and click-to-expand next-hop relationships.
- Fixed the two-hop relationship lens so first-hop links are retained and clicking a node expands it in place.
- Rebuilt the company and relationship datasets from the public source snapshots (885,755 approved records). The updater now supports both legacy `公司狀況` and current `登記現況` source fields, restoring recently registered companies such as 創造智能科技股份有限公司. Company detail data is split into two Pages-friendly files to remain below GitHub's 100 MB per-file limit.
- Added TWSE/TPEx company-alias index generation for listed-company abbreviations and stock codes (for example, 台積電 and 2330).
- Made data file writes atomic and raw-source downloads resumable.
- Relicensed project modifications under AGPL-3.0-or-later, retained upstream notices, and documented attribution to voidful and Creative Tim.
