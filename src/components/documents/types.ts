import type { DocumentSourceKind, DocumentToolId } from "@/lib/documents";

export type AttachedDocument = {
  title: string;
  text: string;
  sourceName: string | null;
  sourceKind: DocumentSourceKind;
  truncated: boolean;
  originalChars: number;
};

export type ResultMeta = {
  runId: string | null;
  tool: DocumentToolId;
  title: string;
  model: string | null;
  createdAt: string;
  saved: boolean;
  truncated: boolean;
  interrupted: boolean;
  fromHistory: boolean;
};

export type RunState = "idle" | "running" | "done" | "error";
export type DocumentSourceMode = "upload" | "paste";
