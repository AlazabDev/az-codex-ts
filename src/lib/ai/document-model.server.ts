import { createOpenAI } from "@ai-sdk/openai";
import { createGateway } from "@ai-sdk/gateway";
import { documentStreamErrorMessage, type DocumentStreamErrorCode } from "@/lib/documents";

const GATEWAY_DOCUMENT_MODEL = "deepseek/deepseek-v4.1-flash";

export type DocumentModelInfo = {
  provider: "deepseek" | "gateway";
  modelId: string;
  model:
    | ReturnType<ReturnType<typeof createOpenAI>["chat"]>
    | ReturnType<ReturnType<typeof createGateway>>;
};

export function resolveDocumentModel(): DocumentModelInfo | null {
  const deepSeekKey = process.env["DEEPSEEK_API_KEY"]?.trim();
  if (deepSeekKey) {
    return {
      provider: "deepseek",
      modelId: "deepseek/deepseek-chat",
      model: createOpenAI({ apiKey: deepSeekKey, baseURL: "https://api.deepseek.com/v1" }).chat(
        "deepseek-chat",
      ),
    };
  }

  const gatewayKey =
    process.env["AI_GATEWAY_API_KEY"]?.trim() || process.env["VERCEL_OIDC_TOKEN"]?.trim();
  if (gatewayKey) {
    return {
      provider: "gateway",
      modelId: GATEWAY_DOCUMENT_MODEL,
      model: createGateway({ apiKey: gatewayKey })(GATEWAY_DOCUMENT_MODEL),
    };
  }

  return null;
}

export function documentErrorCode(error: unknown): DocumentStreamErrorCode {
  const raw = String((error as Error)?.message ?? error ?? "").toLowerCase();
  if (
    raw.includes("credit") ||
    raw.includes("customer_verification_required") ||
    raw.includes("402")
  )
    return "credits";
  if (raw.includes("429") || raw.includes("rate limit") || raw.includes("too many"))
    return "rate_limit";
  if (
    raw.includes("401") ||
    raw.includes("403") ||
    raw.includes("unauthorized") ||
    raw.includes("api key")
  )
    return "auth";
  return "unavailable";
}

export function documentErrorMessage(error: unknown): string {
  return documentStreamErrorMessage(documentErrorCode(error));
}
