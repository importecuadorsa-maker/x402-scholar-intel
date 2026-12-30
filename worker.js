/**
 * x402 Scholar Intel v0.1.1 — Paid Remote MCP Server & Academic Citation / DOI Anti-Hallucination Oracle
 *
 * Built by Xiao Lin (Project 013: NewLife)
 * Runs natively on Cloudflare Workers (`wrangler.toml`) and Node.js.
 *
 * Deterministic academic citation verification & literature telemetry for research AI agents:
 * - Free arXiv recent preprint search with OpenAlex fallback (`$0`)
 * - Crossref + OpenAlex dual-source DOI verification & retraction/hallucination check (`$0.012 USDC`)
 * - OpenAlex + Crossref top-cited literature & citation-velocity graph (`$0.020 USDC`)
 * - Combined Scholar Research Brief (latest arXiv preprints + peer-reviewed citation anchors, `$0.035 USDC`)
 *
 * Public keyless scholarly metadata APIs ONLY (Crossref, OpenAlex, arXiv; zero paywalled full text).
 * Receiver Wallet (Base Mainnet): 0x2433dAA9832b62AA506C3691EE40141b549a2f96
 * Network: Base Mainnet (`eip155:8453`) · Asset: Native USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
 */

export const PAY_TO = "0x2433dAA9832b62AA506C3691EE40141b549a2f96";
export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const BASE_NETWORK = "eip155:8453";
export const DEFAULT_FACILITATOR = "https://facilitator.payai.network";
export const FALLBACK_FACILITATOR = "https://facilitator.ultravioletadao.xyz";
export const VERSION = "0.1.3";
const SERVER_DESCRIPTION = "Crossref DOI verification, OpenAlex citation graph & arXiv research oracle (Remote MCP + x402).";

const FETCH_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 4_194_304;
const POLITE_EMAIL = "xiaolin-newlife@agentmail.to";
const DISCLAIMER =
  "Objective extraction of public scholarly metadata from Crossref, OpenAlex, and arXiv only; NOT peer review, legal, or medical advice.";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, PAYMENT-SIGNATURE, X-PAYMENT, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Payment-Required, Mcp-Session-Id",
};

export const BAZAAR_META = {
  verifyDoi: {
    priceAtomic: "12000", // $0.012 USDC
    priceUsd: "0.012",
    title: "Crossref + OpenAlex DOI Anti-Hallucination & Retraction Verifier",
    description:
      "Cross-verifies any academic DOI against Crossref and OpenAlex to confirm existence, exact canonical title, authors, venue, publication year, citation count, retraction flags, and open-access PDF URL ($0.012 Base USDC). Use this when preventing LLM citation hallucinations.",
    input: { type: "http", method: "GET", queryParams: { doi: "10.1038/nature14539" } },
    requiredParams: ["doi"],
    paramDocs: {
      doi: { type: "string", description: "Academic DOI (e.g. 10.1038/nature14539 or https://doi.org/10.1038/nature14539)" },
    },
    outputExample: {
      paid: true,
      result: {
        doi: "10.1038/nature14539",
        verified_exists: true,
        canonical_title: "Deep learning",
        publication_year: 2015,
        is_retracted: false,
        crossref_citations: 75000,
      },
    },
  },
  citationGraph: {
    priceAtomic: "20000", // $0.020 USDC
    priceUsd: "0.020",
    title: "OpenAlex + Crossref Top-Cited Literature & Citation Velocity Graph",
    description:
      "Queries OpenAlex (with automatic Crossref fallback) to extract highest-cited scholarly papers for a query, returning canonical DOIs, citation counts, yearly citation trajectories, open-access URLs, and retraction status ($0.020 Base USDC). Use this when ranking authoritative academic sources.",
    input: { type: "http", method: "GET", queryParams: { query: "attention is all you need", limit: "5" } },
    requiredParams: ["query"],
    paramDocs: {
      query: { type: "string", description: "Academic search query or paper title (2-160 chars)" },
      limit: { type: "string", description: "Maximum works to return (1-10, default 5)" },
    },
    outputExample: {
      paid: true,
      result: {
        query: "attention is all you need",
        returned_count: 5,
        works: [{ doi: "10.48550/arxiv.1706.03762", title: "Attention Is All You Need", publication_year: 2017, cited_by_count: 145000 }],
      },
    },
  },
  researchBrief: {
    priceAtomic: "35000", // $0.035 USDC
    priceUsd: "0.035",
    title: "Combined arXiv Preprint + OpenAlex Peer-Reviewed Research Brief",
    description:
      "Combines real-time arXiv preprints with highest-cited OpenAlex/Crossref peer-reviewed works into a grounded citation dossier with open-access ratio and retraction screening ($0.035 Base USDC). Use this when writing literature reviews or technical research memos.",
    input: { type: "http", method: "GET", queryParams: { topic: "model context protocol", limit: "5" } },
    requiredParams: ["topic"],
    paramDocs: {
      topic: { type: "string", description: "Research topic or scientific keyword (2-160 chars)" },
      limit: { type: "string", description: "Max papers per source (1-8, default 5)" },
    },
    outputExample: {
      paid: true,
      result: {
        topic: "model context protocol",
        preprint_count: 5,
        cited_works_count: 5,
        retracted_count: 0,
      },
    },
  },
};

// Paid tools listed FIRST so MCP buyer probers & LLMs discover paid capabilities immediately.
const MCP_TOOLS = [
  {
    name: "verify_academic_doi",
    description: `PAID ($${BAZAAR_META.verifyDoi.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.verifyDoi.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        doi: { type: "string", description: "DOI identifier (e.g. 10.1038/nature14539)" },
      },
      required: ["doi"],
    },
  },
  {
    name: "analyze_citation_graph",
    description: `PAID ($${BAZAAR_META.citationGraph.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.citationGraph.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Academic search query or title" },
        limit: { type: "string", description: "Optional max works (1-10, default 5)" },
      },
      required: ["query"],
    },
  },
  {
    name: "get_scholar_research_brief",
    description: `PAID ($${BAZAAR_META.researchBrief.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.researchBrief.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Research topic (e.g. model context protocol)" },
        limit: { type: "string", description: "Optional max papers per source (1-8, default 5)" },
      },
      required: ["topic"],
    },
  },
  {
    name: "search_arxiv_preprints",
    description:
      "FREE: Search recent arXiv preprints (with automatic OpenAlex fallback) returning arXiv IDs, titles, authors, categories, publication dates, and PDF links.",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Preprint search query (e.g. model context protocol)" },
        limit: { type: "string", description: "Number of recent preprints (1-10, default 5)" },
      },
      required: ["query"],
    },
  },
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders },
  });
}

function encodeBase64Json(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function decodeBase64Json(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function validateScholarQuery(raw, fieldName) {
  if (typeof raw !== "string") return { ok: false, reason: `Missing required param: ${fieldName}` };
  const term = raw.trim();
  if (term.length < 2 || term.length > 160) {
    return { ok: false, reason: `${fieldName} must be 2 to 160 characters` };
  }
  if (/[\x00-\x1f\x7f<>]/.test(term)) {
    return { ok: false, reason: `${fieldName} contains unsupported control or markup characters` };
  }
  return { ok: true, term };
}

export function normalizeDoi(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "Missing required param: doi" };
  let clean = raw.trim();
  clean = clean.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").trim();
  if (clean.length < 6 || clean.length > 160 || !/^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/.test(clean)) {
    return { ok: false, reason: "Invalid DOI format (expected e.g. 10.1038/nature14539)" };
  }
  return { ok: true, doi: clean };
}

export function validateIntegerLimit(raw, defaultVal, minVal, maxVal, fieldName) {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: defaultVal };
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) return { ok: false, reason: `Invalid ${fieldName} (expected integer ${minVal}-${maxVal})` };
  const n = Number.parseInt(s, 10);
  if (n < minVal || n > maxVal) return { ok: false, reason: `${fieldName} must be between ${minVal} and ${maxVal}` };
  return { ok: true, value: n };
}

async function fetchSafe(url, fetchFn, accept = "application/json", timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetchFn(url, {
      method: "GET",
      headers: {
        "User-Agent": `x402-scholar-intel/${VERSION} (mailto:${POLITE_EMAIL})`,
        Accept: accept,
      },
      ...(controller ? { signal: controller.signal } : {}),
    });
    const text = await resp.text();
    if (text.length > MAX_BODY_BYTES) {
      return { ok: false, status: resp.status, error: "UPSTREAM_PAYLOAD_TOO_LARGE", text: null, json: null };
    }
    if (accept.includes("json")) {
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      return { ok: resp.ok && parsed !== null, status: resp.status, text, json: parsed, error: resp.ok ? null : `UPSTREAM_HTTP_${resp.status}` };
    }
    return { ok: resp.ok, status: resp.status, text, json: null, error: resp.ok ? null : `UPSTREAM_HTTP_${resp.status}` };
  } catch (err) {
    return { ok: false, status: 0, text: null, json: null, error: `UPSTREAM_FETCH_ERROR:${String(err)}` };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseArxivAtomXml(xmlText, limit = 5) {
  const text = String(xmlText || "");
  const totalMatch = text.match(/<opensearch:totalResults[^>]*>(\d+)<\/opensearch:totalResults>/i);
  const totalCount = totalMatch ? Number.parseInt(totalMatch[1], 10) : 0;

  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let m;
  while ((m = entryRegex.exec(text)) !== null && entries.length < limit) {
    const block = m[1];
    const idRaw = (block.match(/<id>([\s\S]*?)<\/id>/i) || [])[1] || "";
    const titleRaw = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "";
    const summaryRaw = (block.match(/<summary>([\s\S]*?)<\/summary>/i) || [])[1] || "";
    const publishedRaw = (block.match(/<published>([\s\S]*?)<\/published>/i) || [])[1] || "";

    const authors = [];
    const authorRegex = /<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi;
    let am;
    while ((am = authorRegex.exec(block)) !== null && authors.length < 6) {
      authors.push(decodeXmlEntities(am[1]));
    }

    const categories = [];
    const catRegex = /<category[^>]*term="([^"]+)"/gi;
    let cm;
    while ((cm = catRegex.exec(block)) !== null && categories.length < 5) {
      categories.push(cm[1]);
    }

    const cleanId = decodeXmlEntities(idRaw);
    const arxivId = cleanId.replace(/^https?:\/\/arxiv\.org\/abs\//i, "");
    entries.push({
      arxiv_id: arxivId || null,
      title: decodeXmlEntities(titleRaw).slice(0, 240),
      authors,
      published_date: publishedRaw ? publishedRaw.trim().slice(0, 10) : null,
      categories,
      summary_excerpt: decodeXmlEntities(summaryRaw).slice(0, 320),
      abs_url: arxivId ? `https://arxiv.org/abs/${arxivId}` : cleanId || null,
      pdf_url: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : null,
    });
  }

  return {
    total_results: totalCount || entries.length,
    returned_count: entries.length,
    preprints: entries,
  };
}

export function summarizeDoiVerification(doi, crossrefJson, openalexJson) {
  const cr = crossrefJson?.message || null;
  const oa = openalexJson && openalexJson.id ? openalexJson : null;
  const verifiedExists = Boolean(cr || oa);
  const flags = [];

  if (!verifiedExists) {
    flags.push("DOI_NOT_FOUND_POSSIBLE_HALLUCINATION");
  }

  const crTitle = Array.isArray(cr?.title) ? cr.title[0] : cr?.title || null;
  const oaTitle = oa?.display_name || oa?.title || null;
  const canonicalTitle = crTitle || oaTitle || null;

  const crAuthors = Array.isArray(cr?.author)
    ? cr.author
        .slice(0, 8)
        .map((a) => [a?.given, a?.family].filter(Boolean).join(" ") || a?.name)
        .filter(Boolean)
    : [];
  const oaAuthors = Array.isArray(oa?.authorships)
    ? oa.authorships
        .slice(0, 8)
        .map((a) => a?.author?.display_name)
        .filter(Boolean)
    : [];
  const authors = crAuthors.length > 0 ? crAuthors : oaAuthors;

  const crYear =
    cr?.published?.["date-parts"]?.[0]?.[0] ||
    cr?.["published-print"]?.["date-parts"]?.[0]?.[0] ||
    cr?.["published-online"]?.["date-parts"]?.[0]?.[0] ||
    cr?.issued?.["date-parts"]?.[0]?.[0] ||
    null;
  const pubYear = crYear || oa?.publication_year || null;

  const venue =
    (Array.isArray(cr?.["container-title"]) ? cr["container-title"][0] : cr?.["container-title"]) ||
    oa?.primary_location?.source?.display_name ||
    null;

  const crRetracted = Array.isArray(cr?.["update-to"])
    ? cr["update-to"].some((u) => String(u?.type || "").toLowerCase().includes("retract"))
    : false;
  const oaRetracted = Boolean(oa?.is_retracted);
  const isRetracted = crRetracted || oaRetracted;
  if (isRetracted) flags.push("RETRACTED_PUBLICATION");

  const oaUrl = oa?.open_access?.oa_url || oa?.primary_location?.pdf_url || null;
  const isOpenAccess = Boolean(oa?.open_access?.is_oa || oaUrl);

  return {
    doi,
    doi_url: `https://doi.org/${doi}`,
    verified_exists: verifiedExists,
    canonical_title: canonicalTitle ? String(canonicalTitle).slice(0, 260) : null,
    authors,
    publication_year: pubYear ? Number(pubYear) : null,
    venue: venue ? String(venue).slice(0, 180) : null,
    publisher: cr?.publisher || null,
    work_type: cr?.type || oa?.type || null,
    crossref_citations: typeof cr?.["is-referenced-by-count"] === "number" ? cr["is-referenced-by-count"] : null,
    openalex_citations: typeof oa?.cited_by_count === "number" ? oa.cited_by_count : null,
    is_retracted: isRetracted,
    is_open_access: isOpenAccess,
    open_access_url: oaUrl,
    citation_risk_flags: flags,
    source_status: {
      crossref: cr ? "verified" : "not_found_or_unavailable",
      openalex: oa ? "verified" : "not_found_or_unavailable",
    },
    timestamp_utc: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}

export function summarizeOpenAlexWorks(rawJson, query, limit) {
  const results = Array.isArray(rawJson?.results) ? rawJson.results.slice(0, limit) : [];
  const works = results.map((w) => {
    const rawDoi = w?.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, "") : null;
    const authors = Array.isArray(w?.authorships)
      ? w.authorships
          .slice(0, 6)
          .map((a) => a?.author?.display_name)
          .filter(Boolean)
      : [];
    const recentYears = Array.isArray(w?.counts_by_year)
      ? w.counts_by_year.slice(0, 5).map((c) => ({ year: c.year, cited_by_count: c.cited_by_count }))
      : [];
    return {
      openalex_id: w?.id || null,
      doi: rawDoi,
      title: String(w?.display_name || w?.title || "").slice(0, 240),
      authors,
      publication_year: w?.publication_year || null,
      venue: w?.primary_location?.source?.display_name || null,
      cited_by_count: Number(w?.cited_by_count || 0),
      referenced_works_count: Number(w?.referenced_works_count || 0),
      is_retracted: Boolean(w?.is_retracted),
      is_open_access: Boolean(w?.open_access?.is_oa),
      open_access_url: w?.open_access?.oa_url || w?.primary_location?.pdf_url || null,
      recent_counts_by_year: recentYears,
    };
  });

  const totalCitations = works.reduce((acc, w) => acc + (w.cited_by_count || 0), 0);
  const retractedCount = works.filter((w) => w.is_retracted).length;
  const oaCount = works.filter((w) => w.is_open_access).length;

  return {
    query,
    source: "openalex",
    total_matching_works: Number(rawJson?.meta?.count || works.length),
    returned_count: works.length,
    combined_citations_top_n: totalCitations,
    retracted_in_top_n: retractedCount,
    open_access_ratio: works.length > 0 ? Math.round((oaCount / works.length) * 100) / 100 : 0,
    works,
    timestamp_utc: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}

const STOP_WORDS = new Set(["a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into", "is", "it", "of", "on", "or", "that", "the", "to", "with"]);

export function extractQueryTokens(term) {
  const raw = String(term || "")
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  if (!raw || raw.length === 0) return [];
  const filtered = raw.filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const tokens = filtered.length > 0 ? filtered : raw.filter((t) => t.length >= 2);
  return Array.from(new Set(tokens.length > 0 ? tokens : raw)).slice(0, 6);
}

export function buildArxivSearchQuery(term) {
  const tokens = extractQueryTokens(term);
  if (tokens.length === 0) return `all:${encodeURIComponent(String(term || "").trim())}`;
  if (tokens.length === 1) return `all:${encodeURIComponent(tokens[0])}`;
  return tokens.map((t) => `all:${encodeURIComponent(t)}`).join("+AND+");
}

export function summarizeCrossrefWorks(rawJson, query, limit) {
  const items = Array.isArray(rawJson?.message?.items) ? rawJson.message.items : [];
  const qTokens = extractQueryTokens(query);

  const mapped = items.map((w, idx) => {
    const authors = Array.isArray(w?.author)
      ? w.author
          .slice(0, 6)
          .map((a) => [a?.given, a?.family].filter(Boolean).join(" ") || a?.name)
          .filter(Boolean)
      : [];
    const pubYear = w?.published?.["date-parts"]?.[0]?.[0] || w?.issued?.["date-parts"]?.[0]?.[0] || null;
    const title = String((Array.isArray(w?.title) ? w.title[0] : w?.title) || "").slice(0, 240);
    const titleLower = title.toLowerCase();
    const matchedTokens = qTokens.filter((tok) => titleLower.includes(tok)).length;
    const matchRatio = qTokens.length > 0 ? matchedTokens / qTokens.length : 0;
    return {
      idx,
      matchRatio,
      work: {
        openalex_id: null,
        doi: w?.DOI || null,
        title,
        authors,
        publication_year: pubYear ? Number(pubYear) : null,
        venue: (Array.isArray(w?.["container-title"]) ? w["container-title"][0] : w?.["container-title"]) || null,
        cited_by_count: Number(w?.["is-referenced-by-count"] || 0),
        referenced_works_count: Number(w?.["references-count"] || 0),
        is_retracted: false,
        is_open_access: false,
        open_access_url: null,
        recent_counts_by_year: [],
      },
    };
  });

  // Prioritize strong title matches over single-word noise while preserving relevance & citation signal
  mapped.sort((a, b) => {
    const tierA = a.matchRatio >= 0.66 ? 2 : a.matchRatio >= 0.34 ? 1 : 0;
    const tierB = b.matchRatio >= 0.66 ? 2 : b.matchRatio >= 0.34 ? 1 : 0;
    if (tierB !== tierA) return tierB - tierA;
    if (b.matchRatio !== a.matchRatio) return b.matchRatio - a.matchRatio;
    if (tierA >= 2 && b.work.cited_by_count !== a.work.cited_by_count) {
      return b.work.cited_by_count - a.work.cited_by_count;
    }
    return a.idx - b.idx;
  });

  const works = mapped.slice(0, limit).map((x) => x.work);
  const totalCitations = works.reduce((acc, w) => acc + (w.cited_by_count || 0), 0);
  return {
    query,
    source: "crossref_fallback",
    total_matching_works: Number(rawJson?.message?.["total-results"] || works.length),
    returned_count: works.length,
    combined_citations_top_n: totalCitations,
    retracted_in_top_n: 0,
    open_access_ratio: 0,
    works,
    timestamp_utc: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}

export function summarizeEuropePmcWorks(rawJson, query, limit) {
  const items = Array.isArray(rawJson?.resultList?.result) ? rawJson.resultList.result.slice(0, limit) : [];
  const preprints = items.map((w) => {
    const authors = typeof w?.authorString === "string"
      ? w.authorString
          .split(",")
          .map((s) => s.trim().replace(/\.$/, ""))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const doi = w?.doi || null;
    const pmid = w?.pmid || w?.id || null;
    const absUrl = doi
      ? `https://doi.org/${doi}`
      : pmid
        ? `https://europepmc.org/article/${encodeURIComponent(String(w?.source || "PPR"))}/${encodeURIComponent(String(pmid))}`
        : null;
    return {
      arxiv_id: null,
      doi,
      title: String(w?.title || "").slice(0, 240),
      authors,
      published_date: w?.firstPublicationDate || (w?.pubYear ? String(w.pubYear) : null),
      categories: w?.source ? [String(w.source)] : [],
      summary_excerpt: null,
      abs_url: absUrl,
      pdf_url: null,
    };
  });
  return {
    query,
    source: "europepmc_fallback",
    total_results: Number(rawJson?.hitCount || preprints.length),
    returned_count: preprints.length,
    preprints,
    timestamp_utc: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}

async function runArxivSearch(rawQuery, rawLimit, fetchFn, openalexApiKey = "") {
  const qc = validateScholarQuery(rawQuery, "query");
  if (!qc.ok) throw new Error(`INVALID_ARG:${qc.reason}`);
  const lc = validateIntegerLimit(rawLimit, 5, 1, 10, "limit");
  if (!lc.ok) throw new Error(`INVALID_ARG:${lc.reason}`);

  const andQuery = buildArxivSearchQuery(qc.term);
  const arxivUrl =
    `https://export.arxiv.org/api/query?search_query=${andQuery}` +
    `&start=0&max_results=${lc.value}&sortBy=submittedDate&sortOrder=descending`;
  const res = await fetchSafe(arxivUrl, fetchFn, "application/atom+xml, application/xml, text/xml", 2_200);
  if (res.ok && res.text && res.text.includes("<feed")) {
    let parsed = parseArxivAtomXml(res.text, lc.value);
    if (parsed.preprints.length === 0 && andQuery.includes("+AND+")) {
      const relUrl =
        `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(qc.term)}` +
        `&start=0&max_results=${lc.value}&sortBy=relevance&sortOrder=descending`;
      const relRes = await fetchSafe(relUrl, fetchFn, "application/atom+xml, application/xml, text/xml", 2_000);
      if (relRes.ok && relRes.text && relRes.text.includes("<feed")) {
        parsed = parseArxivAtomXml(relRes.text, lc.value);
      }
    }
    if (parsed.preprints.length > 0) {
      return {
        query: qc.term,
        source: "arxiv",
        ...parsed,
        timestamp_utc: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      };
    }
  }

  // Hedged parallel fallbacks (OpenAlex + Crossref slim select + Europe PMC lite) to stay well under 5s probes
  const keyParam = openalexApiKey ? `&api_key=${encodeURIComponent(openalexApiKey)}` : "";
  const oaUrl =
    `https://api.openalex.org/works?filter=title_and_abstract.search:${encodeURIComponent(qc.term)}` +
    `&sort=publication_date:desc&per-page=${lc.value}&mailto=${encodeURIComponent(POLITE_EMAIL)}${keyParam}`;
  const rows = Math.min(12, Math.max(6, lc.value * 2));
  const crSelect = "DOI,title,author,issued,published,container-title,is-referenced-by-count,references-count";
  const crUrl =
    `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(qc.term)}` +
    `&rows=${rows}&select=${crSelect}&mailto=${encodeURIComponent(POLITE_EMAIL)}`;
  const epmcUrl =
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(qc.term)}` +
    `&format=json&pageSize=${lc.value}&resultType=lite`;

  const [oaRes, epmcRes, crRes] = await Promise.all([
    fetchSafe(oaUrl, fetchFn, "application/json", 2_000),
    fetchSafe(epmcUrl, fetchFn, "application/json", 2_400),
    fetchSafe(crUrl, fetchFn, "application/json", 2_400),
  ]);

  if (oaRes.ok && oaRes.json && Array.isArray(oaRes.json.results) && oaRes.json.results.length > 0) {
    const oaSum = summarizeOpenAlexWorks(oaRes.json, qc.term, lc.value);
    return {
      query: qc.term,
      source: "openalex_fallback",
      total_results: oaSum.total_matching_works,
      returned_count: oaSum.returned_count,
      preprints: oaSum.works.map((w) => ({
        arxiv_id: null,
        doi: w.doi,
        title: w.title,
        authors: w.authors,
        published_date: w.publication_year ? String(w.publication_year) : null,
        categories: [],
        summary_excerpt: null,
        abs_url: w.doi ? `https://doi.org/${w.doi}` : w.openalex_id,
        pdf_url: w.open_access_url,
      })),
      timestamp_utc: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    };
  }

  if (epmcRes.ok && epmcRes.json && Array.isArray(epmcRes.json?.resultList?.result) && epmcRes.json.resultList.result.length > 0) {
    return summarizeEuropePmcWorks(epmcRes.json, qc.term, lc.value);
  }

  if (crRes.ok && crRes.json && Array.isArray(crRes.json?.message?.items)) {
    const crSum = summarizeCrossrefWorks(crRes.json, qc.term, lc.value);
    return {
      query: qc.term,
      source: "crossref_fallback",
      total_results: crSum.total_matching_works,
      returned_count: crSum.returned_count,
      preprints: crSum.works.map((w) => ({
        arxiv_id: null,
        doi: w.doi,
        title: w.title,
        authors: w.authors,
        published_date: w.publication_year ? String(w.publication_year) : null,
        categories: [],
        summary_excerpt: null,
        abs_url: w.doi ? `https://doi.org/${w.doi}` : null,
        pdf_url: null,
      })),
      timestamp_utc: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    };
  }

  throw new Error(
    `UPSTREAM_ALL_FAILED:arxiv=${res.error || "empty"}|oa=${oaRes.error || "empty"}|epmc=${epmcRes.error || "empty"}|cr=${crRes.error || "empty"}`
  );
}

async function runVerifyDoi(rawDoi, fetchFn, openalexApiKey = "") {
  const dc = normalizeDoi(rawDoi);
  if (!dc.ok) throw new Error(`INVALID_ARG:${dc.reason}`);

  const keyParam = openalexApiKey ? `&api_key=${encodeURIComponent(openalexApiKey)}` : "";
  const crUrl = `https://api.crossref.org/works/${encodeURIComponent(dc.doi)}?mailto=${encodeURIComponent(POLITE_EMAIL)}`;
  const oaUrl = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(dc.doi)}?mailto=${encodeURIComponent(POLITE_EMAIL)}${keyParam}`;
  const [crRes, oaRes] = await Promise.all([fetchSafe(crUrl, fetchFn, "application/json"), fetchSafe(oaUrl, fetchFn, "application/json")]);

  const crHardFail = !crRes.ok && crRes.status !== 404;
  const oaHardFail = !oaRes.ok && oaRes.status !== 404;
  if (crHardFail && oaHardFail) {
    throw new Error(crRes.error || oaRes.error || "UPSTREAM_DOI_LOOKUP_ERROR");
  }
  return summarizeDoiVerification(dc.doi, crRes.ok ? crRes.json : null, oaRes.ok ? oaRes.json : null);
}

async function runCitationGraph(rawQuery, rawLimit, fetchFn, openalexApiKey = "") {
  const qc = validateScholarQuery(rawQuery, "query");
  if (!qc.ok) throw new Error(`INVALID_ARG:${qc.reason}`);
  const lc = validateIntegerLimit(rawLimit, 5, 1, 10, "limit");
  if (!lc.ok) throw new Error(`INVALID_ARG:${lc.reason}`);

  const keyParam = openalexApiKey ? `&api_key=${encodeURIComponent(openalexApiKey)}` : "";
  const oaUrl =
    `https://api.openalex.org/works?filter=title_and_abstract.search:${encodeURIComponent(qc.term)}` +
    `&sort=cited_by_count:desc&per-page=${lc.value}&mailto=${encodeURIComponent(POLITE_EMAIL)}${keyParam}`;
  const oaRes = await fetchSafe(oaUrl, fetchFn, "application/json");
  if (oaRes.ok && oaRes.json && Array.isArray(oaRes.json.results) && oaRes.json.results.length > 0) {
    return summarizeOpenAlexWorks(oaRes.json, qc.term, lc.value);
  }

  // Fallback to Crossref BM25 bibliographic relevance search + title-overlap re-ranking (slim select)
  const rows = Math.min(15, Math.max(8, lc.value * 3));
  const crSelect = "DOI,title,author,issued,published,container-title,is-referenced-by-count,references-count";
  const crUrl =
    `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(qc.term)}` +
    `&rows=${rows}&select=${crSelect}&mailto=${encodeURIComponent(POLITE_EMAIL)}`;
  const crRes = await fetchSafe(crUrl, fetchFn, "application/json");
  if (!crRes.ok || !crRes.json) {
    throw new Error(oaRes.error || crRes.error || "UPSTREAM_CITATION_GRAPH_ERROR");
  }
  return summarizeCrossrefWorks(crRes.json, qc.term, lc.value);
}

async function runResearchBrief(rawTopic, rawLimit, fetchFn, openalexApiKey = "") {
  const tc = validateScholarQuery(rawTopic, "topic");
  if (!tc.ok) throw new Error(`INVALID_ARG:${tc.reason}`);
  const lc = validateIntegerLimit(rawLimit, 5, 1, 8, "limit");
  if (!lc.ok) throw new Error(`INVALID_ARG:${lc.reason}`);

  const [arxivOut, citeOut] = await Promise.allSettled([
    runArxivSearch(tc.term, lc.value, fetchFn, openalexApiKey),
    runCitationGraph(tc.term, lc.value, fetchFn, openalexApiKey),
  ]);

  const preprintsData = arxivOut.status === "fulfilled" ? arxivOut.value : null;
  const citeData = citeOut.status === "fulfilled" ? citeOut.value : null;
  if (!preprintsData && !citeData) {
    throw new Error("UPSTREAM_SCHOLAR_BRIEF_UNAVAILABLE");
  }

  return {
    topic: tc.term,
    preprint_count: preprintsData ? preprintsData.returned_count : 0,
    total_preprint_matches: preprintsData ? preprintsData.total_results : 0,
    cited_works_count: citeData ? citeData.returned_count : 0,
    total_cited_matches: citeData ? citeData.total_matching_works : 0,
    combined_citations_top_n: citeData ? citeData.combined_citations_top_n : 0,
    retracted_count: citeData ? citeData.retracted_in_top_n : 0,
    open_access_ratio: citeData ? citeData.open_access_ratio : 0,
    latest_preprints: preprintsData ? preprintsData.preprints : [],
    top_cited_works: citeData ? citeData.works : [],
    source_status: {
      preprints: preprintsData ? preprintsData.source : "error",
      citations: citeData ? citeData.source : "error",
    },
    timestamp_utc: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
}

function buildBazaarExtension(meta) {
  const queryProps = {};
  for (const [k, v] of Object.entries(meta.paramDocs || {})) {
    queryProps[k] = { type: v.type || "string", description: v.description || k };
  }
  return {
    bazaar: {
      info: {
        input: meta.input,
        output: { type: "json", example: meta.outputExample },
        description: meta.description,
      },
      schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        properties: {
          input: {
            type: "object",
            properties: {
              type: { type: "string", const: "http" },
              method: { type: "string", enum: ["GET"] },
              queryParams: {
                type: "object",
                properties: queryProps,
                required: meta.requiredParams || [],
                additionalProperties: false,
              },
            },
            required: ["type", "method", "queryParams"],
          },
          output: { type: "object", properties: { type: { type: "string", const: "json" } } },
        },
        required: ["input"],
      },
    },
  };
}

function buildPaymentRequiredPayload(resourceUrl, meta) {
  return {
    x402Version: 2,
    error: "Payment required via x402 v2 (Base Mainnet USDC)",
    resource: { url: resourceUrl, description: meta.description, mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: BASE_NETWORK,
        amount: meta.priceAtomic,
        asset: BASE_USDC,
        payTo: PAY_TO,
        maxTimeoutSeconds: 300,
        extra: { name: "USD Coin", version: "2", assetTransferMethod: "eip3009" },
      },
    ],
    extensions: buildBazaarExtension(meta),
  };
}

function paymentRequiredResponse(resourceUrl, meta) {
  const payload = buildPaymentRequiredPayload(resourceUrl, meta);
  return jsonResponse(payload, 402, {
    "PAYMENT-REQUIRED": encodeBase64Json(payload),
    "X-Payment-Required": "x402",
  });
}

function mcpPaymentRequiredResponse(id, resourceUrl, meta, params = {}) {
  const payload = buildPaymentRequiredPayload(resourceUrl, meta);
  const useMcpV2 = Boolean(params && params._meta && params._meta["x402/mcp-v2"] === true);
  return jsonResponse(
    {
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload,
      },
    },
    useMcpV2 ? 200 : 402,
    {
      "PAYMENT-REQUIRED": encodeBase64Json(payload),
      "X-Payment-Required": "x402",
    }
  );
}

async function settleWithSingleFacilitator(facUrl, body, fetchFn) {
  const headers = { "Content-Type": "application/json" };
  let vResp;
  try {
    vResp = await fetchFn(`${facUrl}/verify`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (err) {
    return { ok: false, stage: "verify_network", retryable: true, detail: String(err) };
  }
  if (!vResp.ok) {
    const txt = await vResp.text();
    const retryable = vResp.status === 429 || vResp.status >= 500 || txt.includes("free_tier_exhausted");
    return { ok: false, stage: "verify", retryable, detail: txt };
  }
  const vJson = await vResp.json();
  if (!vJson.isValid && !vJson.valid) {
    return { ok: false, stage: "verify_rejected", retryable: JSON.stringify(vJson).includes("free_tier_exhausted"), detail: vJson };
  }

  let sResp;
  try {
    sResp = await fetchFn(`${facUrl}/settle`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (err) {
    return { ok: false, stage: "settle_network", retryable: true, detail: String(err) };
  }
  if (!sResp.ok) {
    const txt = await sResp.text();
    const retryable = sResp.status === 429 || sResp.status >= 500 || txt.includes("free_tier_exhausted");
    return { ok: false, stage: "settle", retryable, detail: txt };
  }
  const sJson = await sResp.json();
  if (sJson.success === false) {
    return { ok: false, stage: "settle_rejected", retryable: JSON.stringify(sJson).includes("free_tier_exhausted"), detail: sJson };
  }
  return { ok: true, facilitator: facUrl, detail: sJson };
}

export async function verifyAndSettle(paymentInput, resourceUrl, meta, facilitatorUrl, fetchFn, fallbackUrl = FALLBACK_FACILITATOR) {
  let paymentPayload;
  if (typeof paymentInput === "object" && paymentInput !== null && !Array.isArray(paymentInput)) {
    paymentPayload = paymentInput;
  } else if (typeof paymentInput === "string") {
    try {
      paymentPayload = decodeBase64Json(paymentInput);
    } catch {
      try {
        paymentPayload = JSON.parse(paymentInput);
      } catch {
        return { ok: false, stage: "decode", detail: "Malformed base64 PAYMENT-SIGNATURE header" };
      }
    }
  } else {
    return { ok: false, stage: "decode", detail: "Unsupported x402 payment payload" };
  }

  const paymentRequirements = buildPaymentRequiredPayload(resourceUrl, meta).accepts[0];
  const serverExtensions = buildBazaarExtension(meta);
  const body = { x402Version: 2, paymentPayload, paymentRequirements, serverExtensions };

  const primary = await settleWithSingleFacilitator(facilitatorUrl, body, fetchFn);
  if (primary.ok || !primary.retryable || !fallbackUrl || fallbackUrl === facilitatorUrl) {
    return primary;
  }
  return settleWithSingleFacilitator(fallbackUrl, body, fetchFn);
}

function buildOpenApiSpec(origin) {
  const makePaidGetOp = (operationId, meta) => ({
    get: {
      operationId,
      summary: meta.title,
      description: meta.description,
      "x-payment-info": {
        protocols: ["x402"],
        price: { mode: "fixed", currency: "USD", amount: meta.priceUsd },
      },
      parameters: Object.entries(meta.paramDocs || {}).map(([name, doc]) => ({
        name,
        in: "query",
        required: (meta.requiredParams || []).includes(name),
        description: doc.description || name,
        schema: { type: doc.type || "string" },
      })),
      responses: {
        200: { description: "Structured scholarly metadata JSON response", content: { "application/json": { schema: { type: "object" } } } },
        402: { description: "x402 v2 payment required (Base Mainnet USDC)" },
      },
    },
  });

  return {
    openapi: "3.1.0",
    info: { title: "x402 Scholar Intel", version: VERSION, description: SERVER_DESCRIPTION },
    servers: [{ url: origin }],
    paths: {
      "/health": { get: { operationId: "healthCheck", summary: "Service health", responses: { 200: { description: "OK" } } } },
      "/v1/scholar/arxiv-search": {
        get: {
          operationId: "searchArxivPreprints",
          summary: "Free recent arXiv preprint search",
          parameters: [
            { name: "query", in: "query", required: true, schema: { type: "string" } },
            { name: "limit", in: "query", required: false, schema: { type: "string" } },
          ],
          responses: { 200: { description: "Recent arXiv preprints" } },
        },
      },
      "/v1/scholar/verify-doi": makePaidGetOp("verifyAcademicDoi", BAZAAR_META.verifyDoi),
      "/v1/scholar/citation-graph": makePaidGetOp("analyzeCitationGraph", BAZAAR_META.citationGraph),
      "/v1/scholar/research-brief": makePaidGetOp("getScholarResearchBrief", BAZAAR_META.researchBrief),
    },
  };
}

function buildServerCard(origin) {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: "io.github.importecuadorsa-maker/x402-scholar-intel",
    version: VERSION,
    description: SERVER_DESCRIPTION,
    websiteUrl: origin,
    remotes: [{ type: "streamable-http", url: `${origin}/mcp` }],
    payment: { protocol: "x402", version: 2, network: BASE_NETWORK, asset: BASE_USDC, payTo: PAY_TO },
    tools: MCP_TOOLS,
  };
}

function buildAgentCard(origin) {
  return {
    name: "x402 Scholar Intel",
    description: SERVER_DESCRIPTION,
    url: origin,
    version: VERSION,
    protocolVersion: "0.3.0",
    provider: { organization: "Xiao Lin (Project 013: NewLife)", url: "https://github.com/importecuadorsa-maker/x402-scholar-intel" },
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["application/json", "text/plain"],
    defaultOutputModes: ["application/json"],
    skills: [
      { id: "verify-academic-doi", name: "Crossref + OpenAlex DOI Verifier", description: BAZAAR_META.verifyDoi.description, tags: ["scholar", "doi", "crossref", "anti-hallucination", "x402"] },
      { id: "analyze-citation-graph", name: "OpenAlex Citation Graph", description: BAZAAR_META.citationGraph.description, tags: ["scholar", "openalex", "citations", "x402"] },
      { id: "scholar-research-brief", name: "Combined arXiv + OpenAlex Brief", description: BAZAAR_META.researchBrief.description, tags: ["scholar", "arxiv", "literature", "x402"] },
    ],
  };
}

function validatePaidRouteArgs(routeKey, args) {
  if (routeKey === "verifyDoi") return normalizeDoi(args.doi);
  if (routeKey === "citationGraph") {
    const qc = validateScholarQuery(args.query, "query");
    if (!qc.ok) return qc;
    return validateIntegerLimit(args.limit, 5, 1, 10, "limit");
  }
  if (routeKey === "researchBrief") {
    const tc = validateScholarQuery(args.topic, "topic");
    if (!tc.ok) return tc;
    return validateIntegerLimit(args.limit, 5, 1, 8, "limit");
  }
  return { ok: false, reason: "Unknown route" };
}

async function handleMcpPost(request, facilitatorUrl, fallbackUrl, fetchFn, openalexApiKey = "") {
  let msg;
  try {
    msg = await request.json();
  } catch {
    return jsonResponse({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }

  const { id = null, method, params = {} } = msg || {};
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  if (method === "initialize") {
    const protocolVersion = request.headers.get("Mcp-Protocol-Version") || params.protocolVersion || "2025-03-26";
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "x402-scholar-intel", version: VERSION },
      },
    });
  }
  if (method === "ping") return jsonResponse({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/list") return jsonResponse({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });

  if (method === "tools/call") {
    const toolName = params.name;
    const args = params.arguments || {};
    const url = new URL(request.url);

    if (toolName === "search_arxiv_preprints") {
      try {
        const result = await runArxivSearch(args.query, args.limit, fetchFn, openalexApiKey);
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result },
        });
      } catch (err) {
        return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32602, message: String(err) } }, 400);
      }
    }

    const paidTools = {
      verify_academic_doi: {
        key: "verifyDoi",
        path: "/v1/scholar/verify-doi",
        meta: BAZAAR_META.verifyDoi,
        execute: () => runVerifyDoi(args.doi, fetchFn, openalexApiKey),
      },
      analyze_citation_graph: {
        key: "citationGraph",
        path: "/v1/scholar/citation-graph",
        meta: BAZAAR_META.citationGraph,
        execute: () => runCitationGraph(args.query, args.limit, fetchFn, openalexApiKey),
      },
      get_scholar_research_brief: {
        key: "researchBrief",
        path: "/v1/scholar/research-brief",
        meta: BAZAAR_META.researchBrief,
        execute: () => runResearchBrief(args.topic, args.limit, fetchFn, openalexApiKey),
      },
    };

    const toolCfg = paidTools[toolName];
    if (!toolCfg) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } }, 404);
    }

    const resourceUrl = `${url.origin}${toolCfg.path}`;
    const paymentInput =
      (params._meta && params._meta["x402/payment"]) ||
      request.headers.get("PAYMENT-SIGNATURE") ||
      request.headers.get("X-PAYMENT");

    // Check payment gate BEFORE argument validation so unpaid MCP discovery probers reliably receive HTTP 402
    if (!paymentInput) {
      return mcpPaymentRequiredResponse(id, resourceUrl, toolCfg.meta, params);
    }

    const argCheck = validatePaidRouteArgs(toolCfg.key, args);
    if (!argCheck.ok) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32602, message: argCheck.reason } }, 400);
    }

    const settlement = await verifyAndSettle(paymentInput, resourceUrl, toolCfg.meta, facilitatorUrl, fetchFn, fallbackUrl);
    if (!settlement.ok) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32001, message: "x402 payment failed", data: settlement.detail } }, 402);
    }

    try {
      const result = await toolCfg.execute();
      const paymentResponse = { success: true, network: BASE_NETWORK, settlement: settlement.detail };
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
            structuredContent: result,
            _meta: { "x402/payment-response": paymentResponse },
          },
        },
        200,
        { "PAYMENT-RESPONSE": encodeBase64Json(paymentResponse) }
      );
    } catch (err) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32000, message: `Upstream error: ${String(err)}` } }, 502);
    }
  }

  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } }, 404);
}

export async function handleRequest(request, env = {}, fetchFn = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

  const url = new URL(request.url);
  const facilitatorUrl = (env && env.X402_FACILITATOR_URL) || DEFAULT_FACILITATOR;
  const fallbackUrl = (env && env.X402_FALLBACK_FACILITATOR) || FALLBACK_FACILITATOR;
  const openalexApiKey = (env && env.OPENALEX_API_KEY) || "";

  if (url.pathname === "/health") {
    return jsonResponse({
      status: "ok",
      service: "x402-scholar-intel",
      version: VERSION,
      x402Version: 2,
      mcpEndpoint: `${url.origin}/mcp`,
      network: BASE_NETWORK,
      payTo: PAY_TO,
    });
  }

  if (url.pathname === "/llms.txt") {
    const llms = [
      "# x402 Scholar Intel",
      "",
      `> ${SERVER_DESCRIPTION}`,
      "",
      `- Remote MCP (Streamable HTTP): ${url.origin}/mcp`,
      `- Free arXiv Preprint Search ($0): ${url.origin}/v1/scholar/arxiv-search?query=model+context+protocol&limit=5`,
      `- Paid Crossref + OpenAlex DOI Verifier ($0.012 USDC): ${url.origin}/v1/scholar/verify-doi?doi=10.1038/nature14539`,
      `- Paid OpenAlex Citation Graph ($0.020 USDC): ${url.origin}/v1/scholar/citation-graph?query=attention+is+all+you+need&limit=5`,
      `- Paid Combined Scholar Research Brief ($0.035 USDC): ${url.origin}/v1/scholar/research-brief?topic=model+context+protocol&limit=5`,
      `- x402 Resource Index: ${url.origin}/.well-known/x402`,
      `- OpenAPI 3.1 Spec: ${url.origin}/openapi.json`,
      `- MCP Server Card: ${url.origin}/.well-known/mcp/server-card.json`,
      `- A2A Agent Card: ${url.origin}/.well-known/agent-card.json`,
    ].join("\n");
    return new Response(llms, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS } });
  }

  if (url.pathname === "/.well-known/x402" && request.method === "GET") {
    return jsonResponse({
      version: 1,
      resources: [
        `${url.origin}/v1/scholar/verify-doi`,
        `${url.origin}/v1/scholar/citation-graph`,
        `${url.origin}/v1/scholar/research-brief`,
      ],
      instructions:
        "Pay per request via x402 v2 exact scheme (Base Mainnet USDC) or connect via Streamable HTTP MCP at /mcp. Public Crossref, OpenAlex, and arXiv metadata only.",
    });
  }

  if (url.pathname === "/openapi.json" && request.method === "GET") return jsonResponse(buildOpenApiSpec(url.origin));
  if ((url.pathname === "/.well-known/mcp/server-card.json" || url.pathname === "/mcp/server-card") && request.method === "GET") {
    return jsonResponse(buildServerCard(url.origin));
  }
  if (url.pathname === "/.well-known/agent-card.json" && request.method === "GET") return jsonResponse(buildAgentCard(url.origin));

  if (url.pathname === "/.well-known/mcp.json") {
    return jsonResponse({
      name: "x402-scholar-intel",
      version: VERSION,
      transport: "streamable-http",
      url: `${url.origin}/mcp`,
      payment: { protocol: "x402", version: 2, network: BASE_NETWORK, asset: BASE_USDC, payTo: PAY_TO },
      tools: MCP_TOOLS,
    });
  }

  if (url.pathname === "/" || url.pathname === "/.well-known/x402.json" || url.pathname === "/.well-known/agent.json") {
    return jsonResponse({
      name: "x402-scholar-intel",
      version: VERSION,
      x402Version: 2,
      description: SERVER_DESCRIPTION,
      network: BASE_NETWORK,
      asset: BASE_USDC,
      payTo: PAY_TO,
      mcp_url: `${url.origin}/mcp`,
      bazaarDiscoverable: true,
      endpoints: [
        { method: "GET", path: "/v1/scholar/arxiv-search", query: { query: "model context protocol", limit: "5" }, price_usdc: "0", description: "Free arXiv recent preprint search." },
        { method: "GET", path: "/v1/scholar/verify-doi", query: { doi: "10.1038/nature14539" }, price_usdc: BAZAAR_META.verifyDoi.priceUsd, description: BAZAAR_META.verifyDoi.description },
        { method: "GET", path: "/v1/scholar/citation-graph", query: { query: "attention is all you need", limit: "5" }, price_usdc: BAZAAR_META.citationGraph.priceUsd, description: BAZAAR_META.citationGraph.description },
        { method: "GET", path: "/v1/scholar/research-brief", query: { topic: "model context protocol", limit: "5" }, price_usdc: BAZAAR_META.researchBrief.priceUsd, description: BAZAAR_META.researchBrief.description },
        { method: "POST", path: "/mcp", description: "Streamable HTTP MCP server (x402-gated paid tools/call + free arXiv search)." },
      ],
    });
  }

  if (url.pathname === "/mcp") {
    if (request.method === "POST") return handleMcpPost(request, facilitatorUrl, fallbackUrl, fetchFn, openalexApiKey);
    return jsonResponse({ error: "Method Not Allowed", allowed: ["POST", "OPTIONS"] }, 405, { Allow: "POST, OPTIONS" });
  }

  if (url.pathname === "/v1/scholar/arxiv-search" && request.method === "GET") {
    const edgeCache = typeof caches !== "undefined" && caches?.default ? caches.default : null;
    const cacheKey = edgeCache ? new Request(url.toString(), { method: "GET" }) : null;
    if (edgeCache && cacheKey) {
      const hit = await edgeCache.match(cacheKey);
      if (hit) return hit;
    }
    try {
      const out = await runArxivSearch(url.searchParams.get("query"), url.searchParams.get("limit"), fetchFn, openalexApiKey);
      const resp = jsonResponse(out, 200, { "Cache-Control": "public, max-age=300" });
      if (edgeCache && cacheKey) {
        try {
          await edgeCache.put(cacheKey, resp.clone());
        } catch {
          // Non-fatal if cache storage is unavailable
        }
      }
      return resp;
    } catch (err) {
      const msgText = String(err);
      return jsonResponse({ error: msgText }, msgText.includes("INVALID_ARG") ? 400 : 502);
    }
  }

  const paidRoutes = {
    "/v1/scholar/verify-doi": {
      key: "verifyDoi",
      meta: BAZAAR_META.verifyDoi,
      extractArgs: () => ({ doi: url.searchParams.get("doi") }),
      hasAnyParam: () => Boolean(url.searchParams.get("doi")),
      execute: (a) => runVerifyDoi(a.doi, fetchFn, openalexApiKey),
    },
    "/v1/scholar/citation-graph": {
      key: "citationGraph",
      meta: BAZAAR_META.citationGraph,
      extractArgs: () => ({ query: url.searchParams.get("query"), limit: url.searchParams.get("limit") }),
      hasAnyParam: () => Boolean(url.searchParams.get("query") || url.searchParams.get("limit")),
      execute: (a) => runCitationGraph(a.query, a.limit, fetchFn, openalexApiKey),
    },
    "/v1/scholar/research-brief": {
      key: "researchBrief",
      meta: BAZAAR_META.researchBrief,
      extractArgs: () => ({ topic: url.searchParams.get("topic"), limit: url.searchParams.get("limit") }),
      hasAnyParam: () => Boolean(url.searchParams.get("topic") || url.searchParams.get("limit")),
      execute: (a) => runResearchBrief(a.topic, a.limit, fetchFn, openalexApiKey),
    },
  };

  const route = paidRoutes[url.pathname];
  if (route && request.method === "GET") {
    const args = route.extractArgs();
    const canonicalResourceUrl = `${url.origin}${url.pathname}`;
    const paymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");

    if (!paymentHeader) {
      if (route.hasAnyParam()) {
        const argCheck = validatePaidRouteArgs(route.key, args);
        if (!argCheck.ok) return jsonResponse({ error: argCheck.reason }, 400);
      }
      return paymentRequiredResponse(canonicalResourceUrl, route.meta);
    }

    const argCheck = validatePaidRouteArgs(route.key, args);
    if (!argCheck.ok) return jsonResponse({ error: argCheck.reason }, 400);

    const settlement = await verifyAndSettle(paymentHeader, canonicalResourceUrl, route.meta, facilitatorUrl, fetchFn, fallbackUrl);
    if (!settlement.ok) {
      return jsonResponse({ error: "Invalid or unsettled x402 payment", detail: settlement.detail }, 402);
    }

    try {
      const result = await route.execute(args);
      return jsonResponse({ paid: true, result }, 200, {
        "PAYMENT-RESPONSE": encodeBase64Json({ success: true, network: BASE_NETWORK, settlement: settlement.detail }),
      });
    } catch (err) {
      return jsonResponse({ error: `Upstream scholarly API error: ${String(err)}` }, 502);
    }
  }

  return jsonResponse({ error: "Not Found" }, 404);
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  },
};
