---
name: taiwan-company-network
description: Queries the public read-only Taiwan Company Network API for company registration summaries, stock-code aliases, and direct relationship-index links. Use when an agent needs to find a Taiwan company by registered name or TWSE/TPEx stock code, inspect its basic data, enumerate upstream or downstream entities, or provide its interactive graph URL and rendered relationship image.
---

# Taiwan Company Network

## API

Use only HTTP GET requests against:

`https://taiwan-company-network.david888.com/api/v1/`

No authentication is required. Do not attempt POST, PUT, PATCH, DELETE, MCP, or local server connections.

## Workflow

1. GET `index.json`.
2. If the user supplied a stock code, GET the path in `index.aliases`, resolve the code to an exact registered company name, then continue.
3. Take the first Unicode character of the registered company name.
4. Read its relative shard path from `index.companyShards[firstCharacter]`.
5. GET that shard and read `data[exactRegisteredCompanyName]`.
6. For a prefix search, inspect keys in the same first-character shard and ask the user to disambiguate multiple matches.
7. Use `relationships.upstream` and `relationships.downstream` only as direct relationship-index links.
8. Cite `webUrl` when the interactive graph is useful.
9. For an image request, GET the returned `imageUrl` and confirm success and SVG content. Provide it as a linked image or download link. `imageUrl` is `null` when there are no direct relationships. The SVG is a static overview with up to 12 links per direction and explicit omitted counts; use the JSON arrays for full results. Text is at least 16px (12pt) at native image size.
10. Image URLs become available after the updated site build is deployed. A failed image GET must be reported as unavailable; do not claim an image was generated.

## Example

For 中聯油脂股份有限公司:

1. GET `https://taiwan-company-network.david888.com/api/v1/index.json`.
2. Read `companyShards["中"]`, which identifies the shard.
3. GET that shard URL relative to the API base.
4. Read `data["中聯油脂股份有限公司"]`.

## Response rules

- Preserve registered company names exactly as returned.
- Distinguish missing data from zero; render `null` as unavailable.
- Do not infer beneficial ownership, control, investment amount, or current legal status from a graph edge.
- Keep natural-person names masked exactly as supplied by the source data.
- Never download the old monolithic data files when the sharded GET API is available.

## Verification

- Confirm every HTTP response is successful before using it.
- Confirm the selected result matches the intended company.
- State that relationships are index links, not independently verified ownership claims.

## Ecosystem Integration: Government Procurement (`taiwan-tender`)

When corporate group analysis requires government contracting and public procurement intelligence, pair this Skill with `https://taiwan-tender.david888.com/v1/`:
- **Listed Company Tax-ID Mapping**: `GET https://taiwan-company-network.david888.com/api/v1/listed-by-tax-id.json` (8-digit tax IDs for TWSE/TPEx companies and corporate affiliates)
- **Procurement API Gateway**: `https://taiwan-tender.david888.com/v1/awards/today?listed=group`, `/v1/awards/recent-listed`, `/v1/listed-companies` (supports per-device trial API Key via `Authorization: Bearer <API_KEY>`; claim at `https://taiwan-tender.david888.com/?tab=awards`)
- **Multi-Tool Agent Workflow**:
  1. Use this Skill's sharded GET API to uncover an enterprise's 8-digit tax ID and corporate network (parent flagship, operating subsidiaries, joint ventures).
  2. Query `https://taiwan-tender.david888.com/v1/` (and company win-rate profiles on `https://taiwan-tender.david888.com/?tab=intel&company=<8-digit-tax-id>`) to inspect same-day listed awards, historical win rates, single-bid ratios, floor-price ratios, and head-to-head competitors.

