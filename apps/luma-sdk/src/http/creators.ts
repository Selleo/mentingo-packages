import { CreatorDomain, ItemKind, type API } from "../api/generated-api";
import type { CreatorCommand, OpenCreatorSession } from "./creators.types";

/** Actor-scoped authoring using the API-key transport shared with the course creator. */
export class LumaCreatorsClient {
  constructor(private readonly client: API<unknown>) {}

  async open(input: OpenCreatorSession) {
    return (
      await this.client.api.createApiPublicV1CreatorsSessionsPost({
        ...input,
        domain: input.domain as CreatorDomain,
        items: input.items?.map((item) => ({ ...item, kind: item.kind as ItemKind })),
      })
    ).data;
  }

  async get(sessionId: string, actorId: string) {
    return (
      await this.client.api.getSessionApiPublicV1CreatorsSessionsSessionIdGet(sessionId, {
        actorId,
      })
    ).data;
  }

  async command(sessionId: string, input: CreatorCommand) {
    return (
      await this.client.api.commandApiPublicV1CreatorsSessionsSessionIdCommandsPost(sessionId, {
        ...input,
        items: input.items?.map((item) => ({ ...item, kind: item.kind as ItemKind })),
      })
    ).data;
  }

  async events(sessionId: string, actorId: string, afterSequence: number) {
    return (
      await this.client.api.eventsApiPublicV1CreatorsSessionsSessionIdEventsGet(sessionId, {
        actorId,
        afterSequence,
      })
    ).data;
  }

  async getExport(sessionId: string, commandId: string, actorId: string) {
    return (
      await this.client.api.exportApiPublicV1CreatorsSessionsSessionIdExportsCommandIdGet(
        sessionId,
        commandId,
        { actorId },
      )
    ).data;
  }

  async uploadSource(sessionId: string, actorId: string, sourceId: string, file: File) {
    return (
      await this.client.api.uploadApiPublicV1CreatorsSessionsSessionIdSourcesPost(sessionId, {
        actorId,
        sourceId,
        file,
      })
    ).data;
  }

  async sources(sessionId: string, actorId: string) {
    return (
      await this.client.api.listSourcesApiPublicV1CreatorsSessionsSessionIdSourcesGet(sessionId, {
        actorId,
      })
    ).data;
  }

  async mapSource(sessionId: string, sourceId: string, actorId: string, mapping: string) {
    return (
      await this.client.api.confirmMappingApiPublicV1CreatorsSessionsSessionIdSourcesSourceIdMappingPut(
        sessionId,
        sourceId,
        { actorId, mapping },
      )
    ).data;
  }

  async removeSource(sessionId: string, sourceId: string, actorId: string) {
    await this.client.api.removeSourceApiPublicV1CreatorsSessionsSessionIdSourcesSourceIdDelete(
      sessionId,
      sourceId,
      { actorId },
    );
  }
}
