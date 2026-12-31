/**
 * SDK composition root: shares transport configuration across feature clients
 * while keeping public and administrative API-key headers separate.
 */
import { Agent as HttpsAgent } from "node:https";

import { API } from "../api/generated-api";
import { LumaAiClient } from "./ai";
import { LumaAdminClient } from "./admin";
import { AuthoringDelivery, type DeliveryOptions } from "./delivery";
import { LumaAuthoringClient } from "./authoring";
import { LumaCreatorsClient } from "./creators";
import { LumaConfigurationClient } from "./configuration";
import { LumaMentorClient } from "./mentor";

export type LumaClientOptions = {
  baseURL?: string;
  apiKey?: string;
  /** Core tenant attributed to requests from this client. */
  tenantId?: string;
  authoringDelivery?: DeliveryOptions;
  httpsAgent?: HttpsAgent;
  allowInsecureTls?: boolean;
};

/** Connected feature facades; construction does not open an authoring session. */
export class LumaClient {
  readonly ai: LumaAiClient;
  readonly admin: LumaAdminClient;
  readonly delivery: AuthoringDelivery;
  readonly authoring: LumaAuthoringClient;
  readonly configuration: LumaConfigurationClient;
  readonly creators: LumaCreatorsClient;
  readonly mentor: LumaMentorClient;
  private readonly apiClient: API<unknown>;

  /** Configure authenticated transports; TLS verification stays enabled unless explicitly disabled. */
  constructor(opts: LumaClientOptions) {
    const httpsAgent =
      opts.httpsAgent ??
      (opts.allowInsecureTls ? new HttpsAgent({ rejectUnauthorized: false }) : undefined);

    const tenantHeaders = opts.tenantId ? { "X-Core-Tenant-Id": opts.tenantId } : {};

    this.apiClient = new API({
      baseURL: opts.baseURL,
      secure: true,
      httpsAgent,
      headers: {
        ...tenantHeaders,
        "X-API-Key": opts.apiKey,
      },
    });

    const delivery = opts.authoringDelivery;
    if (delivery?.signedRequests) {
      // Only session routes use this hook. Enrollment, subscriptions and ACKs carry their own proofs.
      this.apiClient.instance.interceptors.request.use(async (request) => {
        const path = request.url ?? "";
        const sessions = "/api/public/v1/authoring/sessions";
        if (path !== sessions && !path.startsWith(sessions + "/")) return request;
        request.maxRedirects = 0;
        const method = request.method?.toUpperCase() ?? "";
        const create = path === sessions && method === "POST";
        const target = [method, path];
        if (create) target.push(request.data.courseId, request.data.commandId);
        else if (path === sessions) target.push(request.params.course_id);
        const member = await delivery.resolve(create, target);
        if (member) {
          request.headers.set("X-Authoring-Binding", member.bindingId);
          request.headers.set("X-Authoring-Proof", member.proof);
        }
        return request;
      });
    }

    const adminApiClient = new API({
      baseURL: opts.baseURL,
      secure: true,
      httpsAgent,
      headers: {
        ...tenantHeaders,
        "X-Admin-API-Key": opts.apiKey,
      },
    });

    this.ai = new LumaAiClient(this.apiClient);
    this.admin = new LumaAdminClient(adminApiClient, opts.apiKey);
    this.delivery = new AuthoringDelivery(this.apiClient);
    this.authoring = new LumaAuthoringClient(this.apiClient, opts.authoringDelivery);
    this.configuration = new LumaConfigurationClient(this.apiClient);
    this.creators = new LumaCreatorsClient(this.apiClient);
    this.mentor = new LumaMentorClient(this.apiClient);
  }
}

/** Construct feature clients with the supplied endpoint and integration credentials. */
export const createLumaClient = (opts: LumaClientOptions): LumaClient => {
  return new LumaClient(opts);
};
