import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CircleSlash,
  Clock,
  Loader2,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { IntegrationShell } from "@/components/IntegrationShell";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getExecution, listExecutions } from "@/lib/executions.functions";
import {
  executionDurationMs,
  executionEventLabel,
  executionStatusDot,
  executionStatusLabel,
  executionStatusTone,
  formatExecutionDuration,
  formatExecutionPayload,
  formatExecutionTime,
  isEmptyPayload,
  readToolCallPayload,
  type ExecutionRun,
  type ExecutionStatus,
  type ExecutionSummary,
} from "@/lib/executions";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 15;

const STATUS_FILTERS: { value: ExecutionStatus | "all"; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "running", label: "قيد التشغيل" },
  { value: "succeeded", label: "نجحت" },
  { value: "failed", label: "فشلت" },
  { value: "cancelled", label: "أُلغيت" },
];

export const Route = createFileRoute("/_authenticated/executions")({
  head: () => ({
    meta: [
      { title: "تنفيذات الوكلاء — AzCodex" },
      {
        name: "description",
        content:
          "سجل تشغيل الوكلاء والمحادثات ونداءات الأدوات والنتائج المرتبطة بحسابك في AzCodex.",
      },
      { property: "og:title", content: "تنفيذات الوكلاء — AzCodex" },
      { property: "og:description", content: "عرض سجل تنفيذات الوكلاء والأدوات في AzCodex." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ExecutionsPage,
});

function ExecutionsPage() {
  const listFn = useServerFn(listExecutions);
  const [status, setStatus] = useState<ExecutionStatus | "all">("all");
  const [provider, setProvider] = useState("all");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["executions", status, provider, page],
    queryFn: () =>
      listFn({
        data: {
          offset: (page - 1) * PAGE_SIZE,
          limit: PAGE_SIZE,
          ...(status === "all" ? {} : { status }),
          ...(provider === "all" ? {} : { provider }),
        },
      }),
  });

  const data = query.data;
  const runs = data?.runs ?? [];
  const total = data?.total ?? 0;
  const providers = data?.providers ?? [];
  const summary = data?.summary;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = status !== "all" || provider !== "all";
  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);

  function resetFilters() {
    setStatus("all");
    setProvider("all");
    setPage(1);
  }

  return (
    <IntegrationShell>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-semibold">
            <Activity className="size-8 text-brand-text" aria-hidden />
            تنفيذات الوكلاء
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            سجل تشغيل الوكلاء والمحادثات ونداءات الأدوات المرتبطة بحسابك.
          </p>
        </div>
        <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
          <RefreshCw className={cn("size-4", query.isFetching && "animate-spin")} aria-hidden />
          تحديث
        </Button>
      </div>

      <SummaryStrip summary={summary} loading={query.isPending} />

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={status}
          onValueChange={(value) => {
            setStatus(value as ExecutionStatus | "all");
            setPage(1);
          }}
        >
          <TabsList aria-label="تصفية حسب الحالة" className="flex h-auto flex-wrap justify-start">
            {STATUS_FILTERS.map((option) => (
              <TabsTrigger key={option.value} value={option.value}>
                {option.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Select
          dir="rtl"
          value={provider}
          onValueChange={(value) => {
            setProvider(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-48" aria-label="تصفية حسب المزوّد">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المزوّدين</SelectItem>
            {providers.map((name) => (
              <SelectItem key={name} value={name}>
                <span dir="ltr" className="font-mono">
                  {name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div aria-live="polite" className="mt-4">
        {query.error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            تعذر تحميل التنفيذات: {query.error.message}
          </p>
        )}
      </div>

      {query.isPending ? (
        <p className="mt-6 flex items-center gap-2 py-10 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          جارٍ تحميل التنفيذات…
        </p>
      ) : runs.length === 0 && !query.error ? (
        <div className="mt-6 border-y border-border py-14 text-center">
          <p className="font-medium">
            {filtered ? "لا توجد تنفيذات مطابقة للتصفية" : "لا توجد تنفيذات مسجلة بعد"}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {filtered
              ? "جرّب حالة أو مزوّداً آخر لعرض المزيد من التنفيذات."
              : "ستظهر هنا عمليات تشغيل الوكلاء ونداءات الأدوات بمجرد إرسال رسالة في المحادثة أو استخدام أدوات MCP."}
          </p>
          {filtered ? (
            <Button variant="outline" className="mt-5" onClick={resetFilters}>
              إظهار الكل
            </Button>
          ) : (
            <Button asChild variant="outline" className="mt-5">
              <Link to="/chat">بدء محادثة</Link>
            </Button>
          )}
        </div>
      ) : (
        <ol className="mt-6 border-r border-border">
          {runs.map((run) => (
            <ExecutionItem
              key={run.id}
              run={run}
              open={expandedId === run.id}
              onToggle={() => setExpandedId((current) => (current === run.id ? null : run.id))}
            />
          ))}
        </ol>
      )}

      {total > 0 && (
        <nav
          aria-label="التنقل بين صفحات التنفيذات"
          className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5"
        >
          <p className="text-sm text-muted-foreground">
            عرض <span className="font-mono">{first}</span>–<span className="font-mono">{last}</span>{" "}
            من <span className="font-mono">{total}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              السابق
            </Button>
            <span className="font-mono text-sm">
              {page} / {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setPage((current) => current + 1)}
            >
              التالي
            </Button>
          </div>
        </nav>
      )}
    </IntegrationShell>
  );
}

function SummaryStrip({
  summary,
  loading,
}: {
  summary: ExecutionSummary | undefined;
  loading: boolean;
}) {
  const figures: { label: string; value: number | undefined; tone?: string }[] = [
    { label: "إجمالي التنفيذات", value: summary?.total },
    { label: "ناجحة", value: summary?.succeeded, tone: "text-brand-text" },
    { label: "فاشلة", value: summary?.failed, tone: "text-destructive" },
    { label: "قيد التشغيل", value: summary?.running, tone: "text-chart-2" },
    { label: "نداءات الأدوات", value: summary?.toolCalls },
  ];
  return (
    <section
      aria-label="ملخص التنفيذات"
      className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-5"
    >
      {figures.map((figure) => (
        <div key={figure.label} className="bg-background px-4 py-4">
          <p className="text-xs text-muted-foreground">{figure.label}</p>
          <p
            className={cn(
              "mt-1.5 font-mono text-2xl font-semibold tabular-nums",
              figure.tone ?? "text-foreground",
            )}
          >
            {loading || figure.value === undefined ? "—" : figure.value}
          </p>
        </div>
      ))}
    </section>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === "succeeded") return <CheckCircle2 className="size-4" aria-hidden />;
  if (status === "failed") return <CircleAlert className="size-4" aria-hidden />;
  if (status === "running") return <Loader2 className="size-4 animate-spin" aria-hidden />;
  return <CircleSlash className="size-4" aria-hidden />;
}

function ExecutionItem({
  run,
  open,
  onToggle,
}: {
  run: ExecutionRun;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = `execution-detail-${run.id}`;
  const tone = executionStatusTone(run.status);
  const duration = formatExecutionDuration(executionDurationMs(run.started_at, run.finished_at));

  return (
    <li className="relative pr-6 pb-5">
      <span
        aria-hidden
        className={cn(
          "absolute -right-2.5 top-5 size-5 rounded-full border-2 border-background",
          executionStatusDot(run.status),
        )}
      />
      <div
        className={cn(
          "rounded-lg border border-border bg-card transition-colors",
          open ? "border-input" : "hover:border-input",
        )}
      >
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={panelId}
            className="flex min-w-0 flex-1 items-start gap-3 text-start"
          >
            <span className={cn("mt-0.5 shrink-0", tone)}>
              <StatusIcon status={run.status} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn("text-sm font-semibold", tone)}>
                  {executionStatusLabel(run.status)}
                </span>
                <span
                  dir="ltr"
                  className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                >
                  {run.provider}
                </span>
                {run.model_id && (
                  <span dir="ltr" className="break-all font-mono text-xs text-muted-foreground">
                    {run.model_id}
                  </span>
                )}
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden />
                  {duration}
                </span>
                <span className="flex items-center gap-1">
                  <Wrench className="size-3.5" aria-hidden />
                  {run.tool_call_count} نداء أداة
                  {run.failed_tool_call_count > 0 ? ` · ${run.failed_tool_call_count} فاشل` : ""}
                </span>
                {run.agent_name && <span>الوكيل: {run.agent_name}</span>}
                {run.error_message && (
                  <span className="break-words text-destructive">{run.error_message}</span>
                )}
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                "mt-1 size-4 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
          <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
            <Link
              to="/chat/$threadId"
              params={{ threadId: run.thread_id }}
              className="max-w-52 truncate underline-offset-4 hover:text-foreground hover:underline"
            >
              {run.thread_title ?? "فتح المحادثة"}
            </Link>
            <time dateTime={run.started_at}>{formatExecutionTime(run.started_at)}</time>
          </div>
        </div>
        {open && (
          <div id={panelId} className="border-t border-border px-4 py-4">
            <RunDetail runId={run.id} />
          </div>
        )}
      </div>
    </li>
  );
}

function RunDetail({ runId }: { runId: string }) {
  const fetchExecution = useServerFn(getExecution);
  const { data, error, isPending } = useQuery({
    queryKey: ["execution", runId],
    queryFn: () => fetchExecution({ data: { runId } }),
  });

  if (isPending)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        جارٍ تحميل تفاصيل التنفيذ…
      </p>
    );
  if (error)
    return (
      <p role="alert" className="text-sm text-destructive">
        تعذر تحميل تفاصيل التنفيذ: {error.message}
      </p>
    );

  const { run, metadata, events, toolCalls } = data;
  return (
    <div className="space-y-6">
      {run.error_message && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="break-words">{run.error_message}</span>
        </p>
      )}

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Meta label="معرّف التشغيل" mono>
          {run.id}
        </Meta>
        <Meta label="المدة">
          {formatExecutionDuration(executionDurationMs(run.started_at, run.finished_at))}
        </Meta>
        <Meta label="بدأ في">{formatExecutionTime(run.started_at)}</Meta>
        <Meta label="انتهى في">
          {run.finished_at ? formatExecutionTime(run.finished_at) : "لم ينتهِ بعد"}
        </Meta>
      </dl>

      {!isEmptyPayload(metadata) && (
        <section>
          <h3 className="mb-2 text-sm font-medium">بيانات وصفية</h3>
          <PayloadPreview value={metadata} />
        </section>
      )}

      <section aria-label="نداءات الأدوات">
        <h3 className="mb-2 text-sm font-medium">
          نداءات الأدوات{" "}
          <span className="font-mono text-xs text-muted-foreground">({toolCalls.length})</span>
        </h3>
        {toolCalls.length === 0 ? (
          <p className="text-sm text-muted-foreground">لم تُسجَّل نداءات أدوات لهذا التشغيل.</p>
        ) : (
          <ul className="space-y-3">
            {toolCalls.map((call) => {
              const payload = readToolCallPayload(call.result);
              const ok = call.status === "succeeded";
              return (
                <li key={call.id} className="rounded-md border border-border bg-background p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Wrench className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <code dir="ltr" className="break-all font-mono text-sm">
                        {call.toolId}
                      </code>
                    </span>
                    <span
                      className={cn(
                        "flex items-center gap-1.5 text-xs",
                        ok ? "text-brand-text" : "text-destructive",
                      )}
                    >
                      {ok ? (
                        <CheckCircle2 className="size-3.5" aria-hidden />
                      ) : (
                        <CircleAlert className="size-3.5" aria-hidden />
                      )}
                      {ok ? "نجح" : "فشل"} · {formatExecutionTime(call.createdAt)}
                    </span>
                  </div>
                  {payload.inputPreview && payload.inputPreview !== "{}" && (
                    <div className="mt-3">
                      <p className="mb-1 text-xs text-muted-foreground">المدخلات</p>
                      <PayloadPreview value={payload.inputPreview} />
                    </div>
                  )}
                  {payload.preview && (
                    <div className="mt-3">
                      <p className="mb-1 text-xs text-muted-foreground">
                        النتيجة{payload.truncated ? " (مقتطعة)" : ""}
                      </p>
                      <PayloadPreview value={payload.preview} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="أحداث التشغيل">
        <h3 className="mb-2 text-sm font-medium">
          الأحداث <span className="font-mono text-xs text-muted-foreground">({events.length})</span>
        </h3>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">لم تُسجَّل أحداث لهذا التشغيل.</p>
        ) : (
          <ol className="space-y-3">
            {events.map((event) => (
              <li key={event.id} className="border-r-2 border-border pr-3">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="font-medium">{executionEventLabel(event.eventType)}</span>
                  <code dir="ltr" className="font-mono text-xs text-muted-foreground">
                    {event.eventType}
                  </code>
                  <time dateTime={event.createdAt} className="text-xs text-muted-foreground">
                    {formatExecutionTime(event.createdAt)}
                  </time>
                </p>
                {!isEmptyPayload(event.payload) && (
                  <PayloadPreview value={event.payload} className="mt-2" />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Meta({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        dir={mono ? "ltr" : undefined}
        className={cn("mt-1 break-all", mono && "font-mono text-xs")}
      >
        {children}
      </dd>
    </div>
  );
}

function PayloadPreview({ value, className }: { value: unknown; className?: string }) {
  return (
    <pre
      dir="ltr"
      className={cn(
        "max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-left font-mono text-xs leading-relaxed",
        className,
      )}
    >
      <code>{formatExecutionPayload(value)}</code>
    </pre>
  );
}
