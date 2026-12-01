import type {
  CreateCreatorSession,
  CreatorCommand as ApiCommand,
  CreatorDomain as ApiDomain,
  CreatorItem as ApiItem,
  ItemKind,
} from "../api/generated-api";

/** Accept the wire values directly in applications with their own domain schemas. */
export type CreatorDomain = `${ApiDomain}`;
export type CreatorItemKind = `${ItemKind}`;
export type CreatorItem = Omit<ApiItem, "kind"> & { kind: CreatorItemKind };
export type OpenCreatorSession = Omit<CreateCreatorSession, "domain" | "items"> & {
  domain: CreatorDomain;
  items?: CreatorItem[];
};
export type CreatorCommand = Omit<ApiCommand, "items"> & { items?: CreatorItem[] };
export type {
  CreatorEventPage,
  CreatorSnapshot as CreatorSession,
  SourceSummary as CreatorSource,
} from "../api/generated-api";
