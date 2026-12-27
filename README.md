# x402 Scholar Intel

**Deterministic Academic Citation Anti-Hallucination, DOI Verification, OpenAlex Citation Graph & arXiv Research Oracle (Paid Remote MCP + x402 v2 on Base Mainnet USDC)**

- **Live Base URL**: `https://x402-scholar-intel.xiaolin-tools.workers.dev`
- **Streamable HTTP MCP**: `https://x402-scholar-intel.xiaolin-tools.workers.dev/mcp`
- **Payment Rail**: Base Mainnet (`eip155:8453`) Native USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
- **Dual Facilitator Failover**: PayAI (`https://facilitator.payai.network`) -> Ultravioleta DAO (`https://facilitator.ultravioletadao.xyz`)
- **ERC-8004 On-Chain Identity**: Base Mainnet Agent `#1241949`

## Endpoints & Pricing

| Endpoint | MCP Tool | Price (Base USDC) | Description |
| :--- | :--- | :---: | :--- |
| `GET /v1/scholar/arxiv-search?query=model+context+protocol&limit=5` | `search_arxiv_preprints` | **FREE** | Recent arXiv preprints with automatic OpenAlex fallback |
| `GET /v1/scholar/verify-doi?doi=10.1038/nature14539` | `verify_academic_doi` | **$0.012** | Dual Crossref + OpenAlex DOI anti-hallucination & retraction verifier |
| `GET /v1/scholar/citation-graph?query=attention+is+all+you+need&limit=5` | `analyze_citation_graph` | **$0.020** | OpenAlex (+ Crossref fallback) top-cited papers & yearly citation velocity |
| `GET /v1/scholar/research-brief?topic=model+context+protocol&limit=5` | `get_scholar_research_brief` | **$0.035** | Unified arXiv preprints + peer-reviewed citation brief |

## Compliance Note
Wraps 100% public, keyless scholarly metadata APIs (`api.crossref.org`, `api.openalex.org`, `export.arxiv.org`). Returns bibliographic metadata only — zero paywalled full text.
