import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { AuthoringDelivery, DeliveryError } from "../dist/index.js";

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
