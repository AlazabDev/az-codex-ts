import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DOCUMENT_BUCKET,
  MAX_HISTORY_RUNS,
  documentRunIdSchema,
  documentRunKey,
  documentRunMetaKey,
  documentStoragePrefix,
  parseStoredDocumentRun,
  parseStoredDocumentSummary,
  summaryFromMetaFileName,
  type DocumentRunRecord,
  type DocumentRunSummary,
} from "@/lib/documents";

async function readJson(blob: Blob): Promise<unknown> {
  try {
    return JSON.parse(await blob.text()) as unknown;
  } catch {
    return null;
  }
}

export const listDocumentRuns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DocumentRunSummary[]> => {
    const bucket = context.supabase.storage.from(DOCUMENT_BUCKET);
    const { data: entries, error } = await bucket.list(documentStoragePrefix(context.userId), {
      limit: MAX_HISTORY_RUNS * 3,
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error) throw new Error("Unable to list document runs");

    const ids = (entries ?? [])
      .map((entry) => summaryFromMetaFileName(entry.name))
      .filter((id): id is string => Boolean(id))
      .slice(0, MAX_HISTORY_RUNS);
    if (ids.length === 0) return [];

    const summaries = await Promise.all(
      ids.map(async (runId) => {
        const { data, error: downloadError } = await bucket.download(
          documentRunMetaKey(context.userId, runId),
        );
        if (downloadError || !data) return null;
        return parseStoredDocumentSummary(await readJson(data));
      }),
    );

    return summaries
      .filter((summary): summary is DocumentRunSummary => Boolean(summary))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  });

export const getDocumentRun = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(documentRunIdSchema)
  .handler(async ({ data, context }): Promise<DocumentRunRecord> => {
    const { data: blob, error } = await context.supabase.storage
      .from(DOCUMENT_BUCKET)
      .download(documentRunKey(context.userId, data.runId));
    if (error || !blob) throw new Error("Document run unavailable");
    const run = parseStoredDocumentRun(await readJson(blob));
    if (!run) throw new Error("Document run unavailable");
    return run;
  });

export const deleteDocumentRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(documentRunIdSchema)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.storage
      .from(DOCUMENT_BUCKET)
      .remove([
        documentRunKey(context.userId, data.runId),
        documentRunMetaKey(context.userId, data.runId),
      ]);
    if (error) throw new Error("Unable to delete document run");
    return { ok: true as const };
  });
