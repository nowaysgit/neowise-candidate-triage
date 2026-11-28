import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createTriageServer } from "./server.mjs";

const server = createTriageServer();
let apiUrl;

before(async () => {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  apiUrl = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(async () => {
  const closed = once(server, "close");
  server.close();
  await closed;
});

async function triage(body) {
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { status: response.status, payload: await response.json() };
}

test("returns the topic and draft for a valid request", async () => {
  assert.deepEqual(await triage(JSON.stringify({ text: "Когда будет доставка?" })), {
    status: 200,
    payload: {
      status: "ready",
      topic: "delivery",
      draft: "Спасибо за обращение. Уточним детали заявки.",
    },
  });
});

test("rejects malformed JSON and missing, non-string or blank input", async () => {
  for (const body of ['{"text":', '{}', 'null', '{"text":null}', '{"text":42}', '{"text":"  "}']) {
    assert.deepEqual(await triage(body), {
      status: 400,
      payload: { status: "invalid_input" },
    });
  }
});

test("falls back to manual review for provider failures and invalid output", async (t) => {
  for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]", "[timeout]"]) {
    await t.test(marker, async () => {
      const startedAt = performance.now();
      assert.deepEqual(await triage(JSON.stringify({ text: marker })), {
        status: 200,
        payload: { status: "manual_review", topic: null, draft: null },
      });
      if (marker === "[timeout]") {
        assert.ok(performance.now() - startedAt < 1_000, "should return before the 1200 ms mock delay");
      }
    });
  }
});
