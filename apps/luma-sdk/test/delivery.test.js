import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { AuthoringDelivery, DeliveryError, createLumaClient } from "../dist/index.js";

const member = { bindingId: randomUUID(), proof: "a".repeat(64) };
const frame = {
  version: 1,
  bindingId: member.bindingId,
  sessionId: randomUUID(),
  eventId: randomUUID(),
  sequence: 205,
  type: "context.requested",
  generation: randomUUID(),
  lease: randomUUID(),
};
const wire = (data) =>
  ": heartbeat\r\n\r\nevent: authoring.delivery\r\nid: " +
  frame.eventId +
  "\r\ndata: " +
  JSON.stringify(data) +
  "\r\n\r\n";
const options = {
  members: [member],
  signal: new globalThis.AbortController().signal,
  onHeartbeat: () => {},
  onDelivery: async () => {},
};
function stream(text) {
  return new AuthoringDelivery({
    api: {
      subscribeDeliveryApiPublicV1AuthoringDeliveryStreamPost: async () => ({
        data: (async function* () {
          for (const char of text) yield char;
        })(),
      }),
    },
  });
}
test("a split heartbeat and frame survive chunking and preserve the event identity", async () => {
  const seen = [];
  await stream(wire(frame)).subscribe({
    ...options,
    onHeartbeat: () => seen.push("heartbeat"),
    onDelivery: async (item) => seen.push(item),
  });
  assert.deepEqual(seen, ["heartbeat", frame]);
});
test("reject unknown bindings, stale schema, mismatched IDs, invalid sequence and unexpected actions", async () => {
  for (const change of [
    { bindingId: randomUUID() },
    { version: 2 },
    { eventId: randomUUID() },
    { sequence: 0 },
    { type: "session.created" },
    { lease: "" },
  ]) {
    await assert.rejects(stream(wire({ ...frame, ...change })).subscribe(options), DeliveryError);
  }
  await assert.rejects(stream(wire(frame).slice(0, -2)).subscribe(options), /truncated/);
});
test("refuse cross-binding acknowledgements and sanitize request errors", async () => {
  let called = false;
  const delivery = new AuthoringDelivery({
    api: {
      ackDeliveryApiPublicV1AuthoringDeliveryAckPost: async () => {
        called = true;
        throw { isAxiosError: true, response: { status: 403 }, config: { data: member } };
      },
    },
  });
  await assert.rejects(
    delivery.acknowledge({ ...member, bindingId: randomUUID() }, frame),
    DeliveryError,
  );
  assert.equal(called, false);
  await assert.rejects(
    delivery.acknowledge(member, frame),
    (error) => error.status === 403 && !JSON.stringify(error).includes(member.proof),
  );
});

test("sign each session operation once, without signing unrelated configuration calls", async () => {
  const targets = [];
  const received = [];
  const confirmed = [];
  const server = createServer((request, response) => {
    received.push([request.headers["x-authoring-binding"], request.headers["x-authoring-proof"]]);
    request.resume();
    response
      .writeHead(200, {
        "Content-Type": "application/json",
        "X-Authoring-Binding": member.bindingId,
      })
      .end(JSON.stringify({ sessionId: frame.sessionId }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const client = createLumaClient({
      baseURL: "http://127.0.0.1:" + server.address().port,
      apiKey: "test",
      authoringDelivery: {
        signedRequests: true,
        async resolve(create, target) {
          targets.push([create, target]);
          return { ...member, proof: "signature-" + targets.length };
        },
        onBound(sessionId, bindingId) {
          confirmed.push([sessionId, bindingId]);
        },
      },
    });
    const courseId = randomUUID();
    const commandId = randomUUID();
    const assetId = randomUUID();
    const { sessionId } = frame;
    const path = "/api/public/v1/authoring/sessions";
    await client.authoring.createSession({ courseId, commandId });
    await client.authoring.listSessions({ courseId });
    await client.authoring.getSession({ sessionId });
    await client.authoring.sendCommand({ sessionId, command: {} });
    await client.authoring.getEvents({ sessionId, afterSequence: 0 });
    await client.authoring.prepareExport({ sessionId, request: {} });
    await client.authoring.downloadAsset({ sessionId, assetId });
    await client.configuration.get();
    assert.deepEqual(confirmed, [[sessionId, member.bindingId]]);
    assert.deepEqual(targets, [
      [true, ["POST", path, courseId, commandId]],
      [false, ["GET", path, courseId]],
      [false, ["GET", path + "/" + sessionId]],
      [false, ["POST", path + "/" + sessionId + "/commands"]],
      [false, ["GET", path + "/" + sessionId + "/events"]],
      [false, ["POST", path + "/" + sessionId + "/exports"]],
      [false, ["GET", path + "/" + sessionId + "/assets/" + assetId]],
    ]);
    assert.deepEqual(received.pop(), [undefined, undefined]);
    assert.deepEqual(
      received,
      targets.map((_, index) => [member.bindingId, "signature-" + (index + 1)]),
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("report in-stream revocation like an admission rejection", async () => {
  const revoked = 'event: authoring.error\ndata: {"code":"permission_revoked"}\n\n';
  await assert.rejects(
    stream(revoked).subscribe(options),
    (error) => error instanceof DeliveryError && error.status === 403,
  );
});

test("do not follow redirects carrying credentials and session signatures", async () => {
  let requests = 0;
  const server = createServer((request, response) => {
    requests++;
    request.resume();
    if (requests === 1) response.writeHead(307, { Location: "/redirect" }).end();
    else response.end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const client = createLumaClient({
      baseURL: "http://127.0.0.1:" + server.address().port,
      apiKey: "test",
      authoringDelivery: { signedRequests: true, resolve: async () => member },
    });
    await assert.rejects(
      client.authoring.getSession({ sessionId: frame.sessionId }),
      (error) => error.response?.status === 307,
    );
    assert.equal(requests, 1);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
