import { createFileRoute } from "@tanstack/react-router";
import {
  MAX_DOCUMENT_CHARS,
  MAX_UPLOAD_BYTES,
  classifyDocumentFile,
  documentExtension,
  normalizeExtractedText,
  titleFromFilename,
} from "@/lib/documents";
import { authenticateDocumentRequest, documentJsonError } from "@/lib/documents-api.server";

function looksLikePdf(bytes: Uint8Array): boolean {
  return (
    bytes.length > 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  );
}

function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function extractionErrorMessage(error: unknown): string {
  const raw = String((error as Error)?.message ?? error ?? "").toLowerCase();
  if (raw.includes("password") || raw.includes("encrypt")) {
    return "هذا الملف محمي بكلمة مرور ولا يمكن قراءته.";
  }
  if (raw.includes("invalid pdf") || raw.includes("structure") || raw.includes("corrupt")) {
    return "تعذر قراءة الملف؛ قد يكون تالفاً أو غير مكتمل.";
  }
  return "تعذر استخراج النص من الملف. تأكد من أن الملف سليم وغير محمي.";
}

export const Route = createFileRoute("/api/documents/extract")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authResult = await authenticateDocumentRequest(request);
        if ("response" in authResult) return authResult.response;

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return documentJsonError(400, "تعذر قراءة الملف المرفوع.");
        }
        const entry = form.get("file");
        if (!entry || typeof entry === "string") {
          return documentJsonError(400, "لم يتم إرسال ملف.");
        }
        const file = entry as File;

        if (file.size === 0) return documentJsonError(400, "الملف فارغ.");
        if (file.size > MAX_UPLOAD_BYTES) {
          return documentJsonError(413, "حجم الملف يتجاوز الحد الأقصى (10 ميجابايت).");
        }

        const name = file.name || "document";
        const kind = classifyDocumentFile(name, file.type);
        const ext = documentExtension(name);
        if (kind !== "extract") {
          return documentJsonError(
            415,
            "هذه الصيغة غير مدعومة للاستخراج. المدعوم هنا: PDF و DOCX.",
          );
        }

        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let rawText = "";
          let pages: number | undefined;

          if (ext === "pdf") {
            if (!looksLikePdf(bytes)) return documentJsonError(422, "الملف ليس مستند PDF صالحاً.");
            const { extractText } = await import("unpdf");
            const extracted = await extractText(bytes, { mergePages: true });
            rawText = extracted.text;
            pages = extracted.totalPages;
          } else {
            if (!looksLikeZip(bytes)) {
              return documentJsonError(422, "الملف ليس مستند Word (DOCX) صالحاً.");
            }
            const mammoth = (await import("mammoth")).default;
            const extracted = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
            rawText = extracted.value;
          }

          const normalized = normalizeExtractedText(rawText);
          if (!normalized) {
            return documentJsonError(
              422,
              "لم نعثر على نص قابل للقراءة في هذا الملف. قد يكون مستنداً ممسوحاً ضوئياً (صوراً).",
            );
          }

          const originalChars = normalized.length;
          const truncated = originalChars > MAX_DOCUMENT_CHARS;
          const text = truncated ? normalized.slice(0, MAX_DOCUMENT_CHARS).trimEnd() : normalized;

          return new Response(
            JSON.stringify({
              title: titleFromFilename(name) || "مستند",
              text,
              chars: text.length,
              originalChars,
              truncated,
              ...(pages ? { pages } : {}),
            }),
            {
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store",
              },
            },
          );
        } catch (error) {
          console.error(
            "[documents] extraction failed",
            error instanceof Error ? error.message : "unknown error",
          );
          return documentJsonError(422, extractionErrorMessage(error));
        }
      },
    },
  },
});
