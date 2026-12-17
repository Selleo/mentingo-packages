import assert from "node:assert/strict";
import { Buffer, File } from "node:buffer";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { createLumaClient } from "../dist/index.js";

test("creator edits, event cursors, frozen exports and files use the authenticated public contract", async (context) => {
  const calls = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({
      url: req.url,
      method: req.method,
      headers: req.headers,
      body: Buffer.concat(chunks).toString(),
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ revision: 3 }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const creators = createLumaClient({
    baseURL: "http://127.0.0.1:" + server.address().port,
    apiKey: "local-test",
  }).creators;
  const edit = {
    commandId: "edit",
    actorId: "author",
    expectedRevision: 2,
    type: "edit",
    items: [],
  };
  assert.deepEqual(await creators.command("session", edit), { revision: 3 });
  await creators.events("session", "author", 2);
  await creators.getExport("session", "frozen", "author");
  await creators.uploadSource(
    "session",
    "author",
    "source",
    new File(["example"], "brief.txt", { type: "text/plain" }),
  );
  assert.deepEqual(JSON.parse(calls[0].body), edit);
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      "/api/public/v1/creators/sessions/session/commands",
      "/api/public/v1/creators/sessions/session/events?actorId=author&afterSequence=2",
      "/api/public/v1/creators/sessions/session/exports/frozen?actorId=author",
      "/api/public/v1/creators/sessions/session/sources",
    ],
  );
  assert.ok(calls.every((call) => call.headers["x-api-key"] === "local-test"));
  assert.match(calls[3].body, /filename="brief.txt"/);
  assert.match(calls[3].body, /name="actorId"/);
});
