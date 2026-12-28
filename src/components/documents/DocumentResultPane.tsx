import { useEffect, useRef } from "react";
import {
  Check,
  CircleAlert,
  Copy,
  Download,
  FileSearch,
  History,
  Loader2,
  RefreshCw,
  ArrowLeftRight,
} from "lucide-react";
import { MessageResponse } from "@/components/ai-elements/message";
import { Button } from "@/components/ui/button";
import { getDocumentTool, type DocumentToolId } from "@/lib/documents";
import { cn } from "@/lib/utils";
import type { ResultMeta, RunState } from "./types";
import { DocumentToolIcon } from "./tool-icons";

type DocumentResultPaneProps = {
  tool: DocumentToolId;
  result: string;
  meta: ResultMeta | null;
  runState: RunState;
  runError: string | null;
  copied: boolean;
  stale?: boolean;
  onRetry: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onUseAsDocument: () => void;
};

const ONBOARDING_STEPS = [
  "اختر الأداة المناسبة من الأعلى",
  "ارفع مستندك أو الصق نصه",
  "شغّل العملية وراجع النتيجة",
] as const;

function shortModelName(model: string) {
  return model.split("/").pop() ?? model;
}

export function DocumentResultPane({
  tool,
  result,
  meta,
  runState,
  runError,
  copied,
  stale,
  onRetry,
  onCopy,
  onDownload,
  onUseAsDocument,
}: DocumentResultPaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasResult = result.trim().length > 0;
  const isRunning = runState === "running";
  const shownTool = meta?.tool ?? tool;
  const progressLabel = getDocumentTool(shownTool).progressLabel;
  const canAct = hasResult && !isRunning;

  useEffect(() => {
    if (isRunning && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [result, isRunning]);

  useEffect(() => {
    if (!isRunning && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [meta?.runId, isRunning]);

  return (
    <section aria-label="نتيجة المعالجة" className="flex min-w-0 flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-5 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span className="font-mono text-[11px] font-medium text-brand-text">02</span>
          النتيجة
        </h2>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onCopy}
            disabled={!canAct}
            aria-label={copied ? "تم النسخ" : "نسخ النتيجة"}
            title={copied ? "تم النسخ" : "نسخ النتيجة"}
          >
            {copied ? <Check className="text-brand-text" aria-hidden /> : <Copy aria-hidden />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onDownload}
            disabled={!canAct}
            aria-label="تنزيل النتيجة بصيغة Markdown"
            title="تنزيل النتيجة بصيغة Markdown"
          >
            <Download aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onUseAsDocument}
            disabled={!canAct}
            aria-label="استخدام النتيجة كمستند جديد"
            title="استخدام النتيجة كمستند جديد"
          >
            <ArrowLeftRight aria-hidden />
          </Button>
        </div>
      </header>

      <div className="flex flex-1 flex-col p-5">
        {runState === "error" && !hasResult ? (
          <div role="alert" className="flex flex-col items-center gap-4 px-4 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl border border-destructive/40 bg-destructive/10 text-destructive">
              <CircleAlert className="size-5" aria-hidden />
            </span>
            <div>
              <h3 className="text-base font-semibold">تعذر إكمال العملية</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
                {runError ?? "حدث خطأ غير متوقع. حاول مرة أخرى."}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw aria-hidden />
              إعادة المحاولة
            </Button>
          </div>
        ) : hasResult ? (
          <>
            {meta && (
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border pb-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <DocumentToolIcon tool={meta.tool} className="size-3.5 text-brand-text" />
                  {getDocumentTool(meta.tool).label}
                </span>
                <span className="max-w-56 truncate" title={meta.title}>
                  {meta.title}
                </span>
                {meta.model && (
                  <span
                    dir="ltr"
                    className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                  >
                    {shortModelName(meta.model)}
                  </span>
                )}
                {meta.fromHistory ? (
                  <span className="inline-flex items-center gap-1">
                    <History className="size-3" aria-hidden />
                    من السجل
                  </span>
                ) : meta.saved ? (
                  <span className="inline-flex items-center gap-1">
                    <Check className="size-3 text-brand-text" aria-hidden />
                    محفوظ في السجل
                  </span>
                ) : null}
              </div>
            )}

            {stale && !isRunning && (
              <p className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs leading-5 text-muted-foreground">
                <RefreshCw className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>تغيّرت الأداة أو الإعدادات؛ أعد التشغيل لتحديث هذه النتيجة.</span>
              </p>
            )}

            <div ref={scrollRef} className="max-h-[560px] flex-1 overflow-y-auto pe-1">
              <article dir="auto" className="text-start text-sm leading-7 md:text-[15px]">
                <MessageResponse isAnimating={isRunning}>{result}</MessageResponse>
              </article>
            </div>

            {isRunning && (
              <p
                role="status"
                className="mt-4 flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground"
              >
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {progressLabel}
              </p>
            )}

            {!isRunning && meta && (meta.truncated || meta.interrupted) && (
              <p className="mt-4 flex items-start gap-2 rounded-lg border border-primary/30 bg-accent px-3 py-2 text-xs leading-5 text-accent-foreground">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  {meta.interrupted
                    ? "أوقفت العملية قبل اكتمال النتيجة، لذلك لم تُحفظ في السجل."
                    : "بلغت النتيجة الحد الأقصى لطول المخرجات وقد تكون غير مكتملة. جرّب مستنداً أقصر أو أداة تلخيص."}
                </span>
              </p>
            )}
          </>
        ) : isRunning ? (
          <div className="space-y-4 py-1" aria-live="polite">
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {progressLabel}
            </p>
            <div className="space-y-2.5" aria-hidden>
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-full animate-pulse rounded bg-muted" />
              <div className="h-3 w-11/12 animate-pulse rounded bg-muted" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 px-4 py-10 text-center">
            <span className="grid size-14 place-items-center rounded-2xl border border-border bg-muted/40 text-brand-text">
              <FileSearch className="size-6" aria-hidden />
            </span>
            <div>
              <h3 className="text-base font-semibold">النتيجة ستظهر هنا</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
                {getDocumentTool(tool).emptyHint}
              </p>
            </div>
            <ol className="w-full max-w-xs space-y-2 text-start text-xs text-muted-foreground">
              {ONBOARDING_STEPS.map((step, index) => (
                <li
                  key={step}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2",
                  )}
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-md bg-muted font-mono text-[10px] text-brand-text">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
