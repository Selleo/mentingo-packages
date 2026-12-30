# @mentingo/luma-sdk

## 0.10.0

### Minor Changes

- 66ff2dd: Support tenant-bound authoring sessions and resumable delivery of background work.

## 0.9.0

### Minor Changes

- 7b7aa6b: Support signed Voice Mentor socket authentication with voiceProof and voiceTimestamp and expose typed audio:entitlement updates through onAudioEntitlement.

## 0.8.0

### Minor Changes

- ba6d39d: Accept an optional tenantId on HTTP and socket clients to attribute requests to a Core tenant.

## 0.7.0

### Minor Changes

- 642842a: Expose private live creator sessions, draft commands, incremental events, frozen exports and source management.

## 0.6.0

### Minor Changes

- 3c2394d: Expose ready lesson podcast manifests and provider-scoped voice settings.

## 0.5.0

### Minor Changes

- b1cc184: Expose draft course creation and its application receipt mappings in the authoring SDK.

## 0.4.1

### Patch Changes

- 9eae0b0: Expose optional dimensions and resolved model identity on the existing native embeddings contract. Add native Mentor chat tool/history/event-stream types and optional cancellation for one-shot generation. Preserve text-only chat and embedding calls; use the existing `client.mentor` and `client.ai.createEmbeddings()` methods without a chat-completions relay.

## 0.4.0

### Minor Changes

- c837d34: Expose the voice TTS vendor in capability status and API key metadata for provider selection, with write-only credential presence flags.
