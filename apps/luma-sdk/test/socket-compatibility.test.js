import assert from "node:assert/strict";
import { test } from "node:test";
import { createLumaSocket, LUMA_SOCKET_LISTEN_EVENTS } from "../dist/index.js";

test("legacy transcription adapter forwards finals while modern listeners retain partials", () => {
  const socket = createLumaSocket({ baseURL: "http://localhost:1" });
  const legacy = [];
  const modern = [];
  try {
    assert.equal(
      socket.onMentorTranscription((event) => legacy.push(event)),
      socket,
    );
    socket.onLearnerTranscription((event) => modern.push(event));
    const partial = { data: { text: "Hello", status: "partial" } };
    const final = { data: { text: "Hello there", status: "final" } };
    for (const payload of [partial, final]) {
      for (const listener of socket.listeners(LUMA_SOCKET_LISTEN_EVENTS.LEARNER_TRANSCRIPTION)) {
        listener(payload);
      }
    }
    assert.deepEqual(legacy, [final]);
    assert.deepEqual(modern, [partial, final]);
    assert.equal(socket.connected, false);
  } finally {
    socket.removeAllListeners();
    socket.disconnect();
  }
});

test("socket auth includes the calling tenant only when supplied", () => {
  for (const tenantId of [undefined, "tenant-a"]) {
    const socket = createLumaSocket({ baseURL: "http://localhost:1", tenantId });
    try {
      assert.equal(Object.hasOwn(socket.auth, "tenantId"), tenantId !== undefined);
      assert.equal(socket.auth.tenantId, tenantId);
    } finally {
      socket.disconnect();
    }
  }
});

test("signed voice auth preserves session identity and unsigned auth omits proof fields", () => {
  const options = {
    baseURL: "http://localhost:1",
    apiKey: "test-key",
    tenantId: "tenant-a",
    socketData: { sessionId: "session-a", userId: "user-a", lessonId: "lesson-a" },
  };
  const signed = { voiceProof: "test-proof", voiceTimestamp: 1700000000000 };
  for (const proof of [{}, signed]) {
    const socket = createLumaSocket({ ...options, ...proof });
    try {
      assert.deepEqual(socket.auth, {
        apiKey: "test-key",
        tenantId: "tenant-a",
        sessionId: "session-a",
        currentSocketUser: { userId: "user-a", lessonId: "lesson-a" },
        ...proof,
      });
    } finally {
      socket.disconnect();
    }
  }
  assert.throws(() => createLumaSocket({ voiceProof: signed.voiceProof }), TypeError);
  assert.throws(() => createLumaSocket({ voiceTimestamp: signed.voiceTimestamp }), TypeError);
});

test("onAudioEntitlement forwards each Luma state and supports listener removal", () => {
  const socket = createLumaSocket({ baseURL: "http://localhost:1" });
  const received = [];
  const handler = (payload) => received.push(payload);
  try {
    assert.equal(LUMA_SOCKET_LISTEN_EVENTS.AUDIO_ENTITLEMENT, "audio:entitlement");
    assert.equal(socket.onAudioEntitlement(handler), socket);
    const updates = ["active", "warning", "grace", "blocked"].map((state) => ({ state }));
    for (const update of updates) {
      for (const listener of socket.listeners("audio:entitlement")) listener(update);
    }
    assert.deepEqual(received, updates);
    socket.off("audio:entitlement", handler);
    assert.equal(socket.listeners("audio:entitlement").length, 0);
  } finally {
    socket.disconnect();
  }
});
