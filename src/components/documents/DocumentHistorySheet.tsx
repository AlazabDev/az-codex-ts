import { CircleAlert, Clock, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  MAX_HISTORY_RUNS,
  formatNumber,
  formatRunTime,
  getDocumentTool,
  type DocumentRunSummary,
} from "@/lib/documents";
import { cn } from "@/lib/utils";
import { DocumentToolIcon } from "./tool-icons";

type DocumentHistorySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runs: DocumentRunSummary[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  onSelect: (runId: string) => void;
  openingId: string | null;
  onDelete: (runId: string) => void;
  deletingId: string | null;
};

export function DocumentHistorySheet({
  open,
  onOpenChange,
  runs,
  isLoading,
  error,
  onRetry,
  onSelect,
  openingId,
  onDelete,
  deletingId,
}: DocumentHistorySheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="flex w-full flex-col gap-0 border-border p-0 sm:max-w-md"
      >
        <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pe-12 text-start">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4 text-brand-text" aria-hidden />
            سجل المستندات
          </SheetTitle>
          <SheetDescription className="text-xs leading-5">
            آخر {MAX_HISTORY_RUNS} عملية محفوظة في مساحتك الخاصة. افتح أي عملية لاستعادة المستند
            والنتيجة.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4">
          {isLoading ? (
            <div className="space-y-3" aria-live="polite">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                جارٍ تحميل السجل…
              </p>
              {[0, 1, 2].map((item) => (
                <div key={item} className="animate-pulse rounded-xl border border-border p-4">
                  <div className="h-3 w-24 rounded bg-muted" />
                  <div className="mt-2 h-4 w-2/3 rounded bg-muted" />
                  <div className="mt-2 h-3 w-full rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : error && runs.length === 0 ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="grid size-11 place-items-center rounded-2xl border border-destructive/40 bg-destructive/10 text-destructive">
                <CircleAlert className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold">تعذر تحميل السجل</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  تحقق من اتصالك ثم أعد المحاولة.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw aria-hidden />
                إعادة المحاولة
              </Button>
            </div>
          ) : runs.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-14 text-center">
              <span className="grid size-12 place-items-center rounded-2xl border border-border bg-muted/40 text-brand-text">
                <Clock className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold">لا توجد عمليات محفوظة بعد</p>
                <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-muted-foreground">
                  بعد تشغيل أول أداة على مستندك ستظهر العملية هنا لتتمكن من العودة إليها أو حذفها.
                </p>
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {runs.map((run) => {
                const opening = openingId === run.id;
                const deleting = deletingId === run.id;
                return (
                  <li
                    key={run.id}
                    className="group relative rounded-xl border border-border bg-card transition-colors hover:border-input"
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(run.id)}
                      disabled={opening || deleting || Boolean(openingId)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl p-3 pe-11 text-start transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                        "disabled:cursor-not-allowed disabled:opacity-70",
                      )}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted text-brand-text">
                        {opening ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                        ) : (
                          <DocumentToolIcon tool={run.tool} className="size-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="font-medium text-brand-text">
                            {getDocumentTool(run.tool).label}
                          </span>
                          <span aria-hidden>·</span>
                          <time dateTime={run.createdAt}>{formatRunTime(run.createdAt)}</time>
                          <span aria-hidden>·</span>
                          <span>{formatNumber(run.sourceChars)} حرفاً</span>
                        </span>
                        <span className="mt-1 block truncate text-sm font-semibold">
                          {run.title}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-xs leading-5 text-muted-foreground">
                          {run.preview || "لا توجد معاينة متاحة."}
                        </span>
                      </span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onDelete(run.id)}
                      disabled={deleting || opening || Boolean(deletingId)}
                      aria-label={`حذف عملية ${run.title}`}
                      title="حذف من السجل"
                      className="absolute end-1.5 top-1.5 text-muted-foreground hover:text-destructive"
                    >
                      {deleting ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Trash2 aria-hidden />
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
