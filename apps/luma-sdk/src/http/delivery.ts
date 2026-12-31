import { isAxiosError } from "axios";
import type { API, Member } from "../api/generated-api";
import { consumeFrames } from "./authoring.stream";

export type DeliveryMember = Member;
export type DeliveryOptions = {
  /** Opt in to fresh, request-scoped proofs on every session operation, including uploads and exports. */
  signedRequests?: boolean;
  resolve: (create: boolean, target?: readonly string[]) => Promise<Member | undefined>;
  onBound?: (sessionId: string, bindingId: string) => void;
};
export type DeliveryFrame = {
  version: 1;
  sessionId: string;
  eventId: string;
  bindingId: string;
  generation: string;
  lease: string;
  sequence: number;
  type: "context.requested" | "autonomous.apply_requested";
};
export type DeliveryStream = {
  members: Member[];
  signal: AbortSignal;
  onHeartbeat: () => void;
  onDelivery: (frame: DeliveryFrame) => Promise<void>;
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export class DeliveryError extends Error {
  constructor(readonly status?: number) {
    super("Authoring delivery failed");
  }
}

// Never propagate request options or a proof-bearing body to application logs.
async function transport<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (isAxiosError(error)) error.response?.data?.destroy?.();
    throw new DeliveryError(isAxiosError(error) ? error.response?.status : undefined);
  }
}
const policy = { timeout: 10000, maxRedirects: 0 };
export class AuthoringDelivery {
  constructor(private readonly client: API<unknown>) {}
  async enroll(proof: string) {
    const response = await transport(() =>
      this.client.api.enrollApiPublicV1AuthoringDeliveryBindingsPost({ proof }, policy),
    );
    if (!uuid.test(response.data?.bindingId)) throw new DeliveryError();
    return response.data.bindingId;
  }
  async acknowledge(member: Member, frame: DeliveryFrame) {
    if (member.bindingId !== frame.bindingId) throw new DeliveryError();
    const { generation, lease, eventId } = frame;
    const response = await transport(() =>
      this.client.api.ackDeliveryApiPublicV1AuthoringDeliveryAckPost(
        { ...member, generation, lease, eventId },
        policy,
      ),
    );
    if (response.data !== true) throw new DeliveryError();
  }
  async subscribe({ members, signal, onHeartbeat, onDelivery }: DeliveryStream) {
    const ids = new Set(members.map((member) => member.bindingId));
    if (!ids.size || ids.size > 100 || ids.size !== members.length) throw new DeliveryError();
    const response = await transport(() =>
      this.client.api.subscribeDeliveryApiPublicV1AuthoringDeliveryStreamPost(
        { members },
        { ...policy, signal, format: "stream", headers: { Accept: "text/event-stream" } },
      ),
    );
    await consumeFrames(
      response.data,
      async (frame) => {
        if (frame.event === "authoring.error") {
          const error = JSON.parse(frame.data) as { code?: string };
          throw new DeliveryError(error?.code === "permission_revoked" ? 403 : undefined);
        }
        if (frame.event !== "authoring.delivery") throw new DeliveryError();
        const value = JSON.parse(frame.data) as DeliveryFrame;
        if (
          value?.version !== 1 ||
          !ids.has(value.bindingId) ||
          value.eventId !== frame.id ||
          ![value.bindingId, value.sessionId, value.eventId, value.generation, value.lease].every(
            (id) => typeof id === "string" && uuid.test(id),
          ) ||
          !Number.isSafeInteger(value.sequence) ||
          value.sequence < 1 ||
          !["context.requested", "autonomous.apply_requested"].includes(value.type)
        )
          throw new DeliveryError();
        await onDelivery(value);
      },
      onHeartbeat,
    );
  }
}
