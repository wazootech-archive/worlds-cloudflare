import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { createCloudflareWorldsSdk } from "@wazootech/worlds-cloudflare";
import { createTestD1 } from "../../src/cloudflare/d1-test-substrate.ts";
import { LimitedVectorize } from "../../src/cloudflare/search-index/limited-vectorize.ts";

// Toy embeddings put "bike" near "bicycle" without downloading a model.
function embed(text: string): Float32Array {
  if (text.includes("bike")) return new Float32Array([1, 0]);
  if (text.includes("bicycle")) return new Float32Array([0.9, 0.1]);
  return new Float32Array([0, 1]);
}

if (import.meta.main) {
  const d1 = await createTestD1();
  try {
    const sdk = await createCloudflareWorldsSdk({
      database: d1.database,
      worldId: "cycling",
      vectorize: new LimitedVectorize(),
      vectorDimensions: 2,
      embeddingService: { embed: (texts) => Promise.resolve(texts.map(embed)) },
      textSplitter: new RecursiveCharacterTextSplitter({ chunkSize: 1000 }),
      searchIndexOnImport: "incremental",
    });
    await sdk.import({
      source: {
        kind: "serialized",
        contentType: "text/turtle",
        data: `@prefix ex: <https://example.org/> .
          ex:alice ex:rides "mountain bike" .
          ex:carol ex:rides "city bus" .
          ex:bob ex:rides "road bicycle" .`,
      },
    });

    const search = await sdk.search({ query: "bike", topK: 2 });
    console.log(search.mode); // hybrid
    console.log(search.results?.[0]?.text); // mountain bike
    console.log(search.results?.[1]?.text); // road bicycle

    const result = await sdk.sparql({
      query:
        'SELECT ?rider WHERE { ?rider <https://example.org/rides> "road bicycle" }',
    });
    if (result.kind === "select") {
      console.log(result.data.results.bindings[0]?.rider.value); // https://example.org/bob
    }
  } finally {
    await d1.dispose();
  }
}
