import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BASE_USDC,
  FALLBACK_FACILITATOR,
  PAY_TO,
  VERSION,
  buildArxivSearchQuery,
  handleRequest,
  normalizeDoi,
  parseArxivAtomXml,
  summarizeCrossrefWorks,
  summarizeDoiVerification,
  summarizeOpenAlexWorks,
} from "./worker.js";

function b64Json(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

async function runTests() {
  // 1. Health check
  const rHealth = await handleRequest(new Request("https://scholar.example/health"));
  assert.equal(rHealth.status, 200);
  const hJson = await rHealth.json();
  assert.equal(hJson.service, "x402-scholar-intel");
  assert.equal(hJson.version, VERSION);
  assert.equal(hJson.payTo, PAY_TO);

  // 2. DOI normalizer & validation
  assert.equal(normalizeDoi("https://doi.org/10.1038/nature14539").doi, "10.1038/nature14539");
  assert.equal(normalizeDoi("doi: 10.1145/3290605.3300233").doi, "10.1145/3290605.3300233");
  assert.equal(normalizeDoi("not-a-doi").ok, false);

  // 3. Pure parsers: arXiv Atom XML, DOI verifier (including hallucination flag & retraction), OpenAlex works
  const sampleXml = `<?xml version="1.0"?><feed xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/"><opensearch:totalResults>42</opensearch:totalResults><entry><id>http://arxiv.org/abs/2612.01234v1</id><published>2026-12-20T00:00:00Z</published><title>Agentic Protocols &amp; MCP</title><summary>Formal analysis of paid MCP.</summary><author><name>Jane Doe</name></author><category term="cs.AI" /></entry></feed>`;
  const ax = parseArxivAtomXml(sampleXml, 5);
  assert.equal(ax.total_results, 42);
  assert.equal(ax.preprints[0].arxiv_id, "2612.01234v1");
  assert.equal(ax.preprints[0].title, "Agentic Protocols & MCP");

  const doiOk = summarizeDoiVerification(
    "10.1038/nature14539",
    { message: { title: ["Deep learning"], author: [{ given: "Yann", family: "LeCun" }], "container-title": ["Nature"], "is-referenced-by-count": 75000, issued: { "date-parts": [[2015]] } } },
    { id: "https://openalex.org/W1", cited_by_count: 82000, is_retracted: false, open_access: { is_oa: true, oa_url: "https://example.org/dl.pdf" } }
  );
  assert.equal(doiOk.verified_exists, true);
  assert.equal(doiOk.is_retracted, false);
  assert.equal(doiOk.crossref_citations, 75000);

  const doiFake = summarizeDoiVerification("10.9999/fake999", null, null);
  assert.equal(doiFake.verified_exists, false);
  assert.ok(doiFake.citation_risk_flags.includes("DOI_NOT_FOUND_POSSIBLE_HALLUCINATION"));

  const oaSum = summarizeOpenAlexWorks(
    { meta: { count: 100 }, results: [{ id: "https://openalex.org/W1", doi: "https://doi.org/10.1038/nature14539", display_name: "Deep learning", publication_year: 2015, cited_by_count: 82000, is_retracted: false, open_access: { is_oa: true } }] },
    "deep learning",
    5
  );
  assert.equal(oaSum.combined_citations_top_n, 82000);
  assert.equal(oaSum.open_access_ratio, 1);

  // 4. Bare URL 402 discovery + pre-settlement 400 validation
  for (const [path, amt] of [
    ["/v1/scholar/verify-doi", "12000"],
    ["/v1/scholar/citation-graph", "20000"],
    ["/v1/scholar/research-brief", "35000"],
  ]) {
    const rBare = await handleRequest(new Request(`https://scholar.example${path}`));
    assert.equal(rBare.status, 402);
    assert.ok(rBare.headers.get("PAYMENT-REQUIRED"));
    const body = await rBare.json();
    assert.equal(body.x402Version, 2);
    assert.equal(body.accepts[0].amount, amt);
    assert.equal(body.accepts[0].asset, BASE_USDC);
    assert.equal(body.accepts[0].payTo, PAY_TO);
    assert.ok(body.extensions.bazaar.info.description.includes("Use this when"));
  }
  const rBadDoi = await handleRequest(
    new Request("https://scholar.example/v1/scholar/verify-doi?doi=bad", {
      headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) },
    })
  );
  assert.equal(rBadDoi.status, 400);

  // 5. MCP tools/list puts PAID tools first & unpaid probe returns 402 even with empty args
  const rList = await handleRequest(
    new Request("https://scholar.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  );
  const listJson = await rList.json();
  assert.equal(listJson.result.tools.length, 4);
  assert.equal(listJson.result.tools[0].name, "verify_academic_doi");

  const rUnpaidMcp = await handleRequest(
    new Request("https://scholar.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "verify_academic_doi", arguments: {} } }),
    })
  );
  assert.equal(rUnpaidMcp.status, 402);

  // 6. Paid REST + automatic PayAI -> Ultravioleta DAO facilitator failover + OpenAlex fallback on Crossref 404
  const seen = [];
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith("https://facilitator.payai.network/verify")) {
      seen.push("payai");
      return new Response(JSON.stringify({ error: "free_tier_exhausted" }), { status: 429 });
    }
    if (u === `${FALLBACK_FACILITATOR}/verify`) {
      seen.push("uv_verify");
      return new Response(JSON.stringify({ isValid: true }), { status: 200 });
    }
    if (u === `${FALLBACK_FACILITATOR}/settle`) {
      seen.push("uv_settle");
      return new Response(JSON.stringify({ success: true, transaction: "0xscholartx" }), { status: 200 });
    }
    if (u.startsWith("https://api.crossref.org/works/")) {
      return new Response(JSON.stringify({ message: { title: ["Deep learning"], "is-referenced-by-count": 75000 } }), { status: 200 });
    }
    if (u.startsWith("https://api.openalex.org/works/")) {
      return new Response(JSON.stringify({ id: "https://openalex.org/W1", cited_by_count: 82000, is_retracted: false }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  const rPaid = await handleRequest(
    new Request("https://scholar.example/v1/scholar/verify-doi?doi=10.1038/nature14539", {
      headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) },
    }),
    {},
    mockFetch
  );
  assert.equal(rPaid.status, 200);
  assert.deepEqual(seen, ["payai", "uv_verify", "uv_settle"]);
  const paidJson = await rPaid.json();
  assert.equal(paidJson.result.verified_exists, true);
  assert.equal(paidJson.result.openalex_citations, 82000);

  // 7. Discovery manifests & server.json limits
  assert.equal((await handleRequest(new Request("https://scholar.example/openapi.json"))).status, 200);
  assert.equal((await handleRequest(new Request("https://scholar.example/.well-known/x402"))).status, 200);
  assert.equal((await handleRequest(new Request("https://scholar.example/.well-known/mcp/server-card.json"))).status, 200);
  assert.equal((await handleRequest(new Request("https://scholar.example/.well-known/agent-card.json"))).status, 200);
  assert.equal((await handleRequest(new Request("https://scholar.example/mcp", { method: "GET" }))).status, 405);

  const srvJson = JSON.parse(readFileSync(new URL("./server.json", import.meta.url), "utf8"));
  assert.ok(srvJson.description.length <= 100);
  assert.equal(srvJson.version, VERSION);

  // 8. arXiv AND-joined search query builder prevents single-token OR pollution
  assert.equal(buildArxivSearchQuery("model context protocol"), "all:model+AND+all:context+AND+all:protocol");
  assert.equal(buildArxivSearchQuery("Attention Is All You Need"), "all:attention+AND+all:all+AND+all:you+AND+all:need");
  assert.equal(buildArxivSearchQuery("transformers"), "all:transformers");

  // 9. Crossref fallback prioritizes strong multi-token title matches over unrelated high-citation noise
  const crRanked = summarizeCrossrefWorks(
    {
      message: {
        "total-results": 2,
        items: [
          { DOI: "10.1109/tac.1974.1100705", title: ["A new look at the statistical model identification"], "is-referenced-by-count": 44119 },
          { DOI: "10.1145/9999999", title: ["Security Analysis of Model Context Protocol Servers"], "is-referenced-by-count": 42 },
        ],
      },
    },
    "model context protocol",
    2
  );
  assert.equal(crRanked.works[0].doi, "10.1145/9999999");

  // 10. Free /v1/scholar/arxiv-search hedges across OpenAlex, Europe PMC & Crossref (slim select) when arXiv 429s
  const fallbackSeen = [];
  const mockQuadFallback = async (url) => {
    const u = String(url);
    if (u.startsWith("https://export.arxiv.org/")) {
      fallbackSeen.push("arxiv");
      return new Response("Rate limited", { status: 429 });
    }
    if (u.startsWith("https://api.openalex.org/")) {
      fallbackSeen.push("openalex");
      return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 });
    }
    if (u.startsWith("https://www.ebi.ac.uk/europepmc/")) {
      fallbackSeen.push("europepmc");
      return new Response(
        JSON.stringify({
          hitCount: 42,
          resultList: {
            result: [
              {
                id: "PPR1382686",
                source: "PPR",
                doi: "10.64898/2026.11.26.769389",
                title: "An AI Connector Using Model Context Protocol",
                authorString: "Ada Lovelace, Alan Turing.",
                firstPublicationDate: "2026-11-26",
              },
            ],
          },
        }),
        { status: 200 }
      );
    }
    if (u.startsWith("https://api.crossref.org/works")) {
      assert.ok(u.includes("select="), "Crossref query must use slim select=");
      fallbackSeen.push("crossref");
      return new Response(JSON.stringify({ message: { "total-results": 0, items: [] } }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  const rArxivFb = await handleRequest(
    new Request("https://scholar.example/v1/scholar/arxiv-search?query=model+context+protocol&limit=3"),
    {},
    mockQuadFallback
  );
  assert.equal(rArxivFb.status, 200);
  const fbJson = await rArxivFb.json();
  assert.equal(fbJson.source, "europepmc_fallback");
  assert.equal(fbJson.preprints[0].doi, "10.64898/2026.11.26.769389");
  assert.ok(fallbackSeen.includes("arxiv") && fallbackSeen.includes("europepmc") && fallbackSeen.includes("crossref"));

  console.log("ALL 10 x402-scholar-intel TESTS PASSED");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
