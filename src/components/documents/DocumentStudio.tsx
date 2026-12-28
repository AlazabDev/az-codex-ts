import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CornerDownLeft, FileText, History, Loader2, Plus, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_DOCUMENT_OPTIONS,
  DOCUMENT_STREAM_ERROR_PREFIX,
  MAX_DOCUMENT_CHARS,
  MAX_UPLOAD_BYTES,
  SAMPLE_DOCUMENT,
  SUPPORTED_UPLOAD_LABEL,
  classifyDocumentFile,
  documentStreamErrorMessage,
  formatNumber,
  getDocumentTool,
  normalizeDocumentOptions,
  normalizeExtractedText,
  stripDocumentStreamError,
  titleFromFilename,
  titleFromText,
  type DocumentOptions,
  type DocumentToolId,
} from "@/lib/documents";
import { deleteDocumentRun, getDocumentRun, listDocumentRuns } from "@/lib/documents.functions";
import { DocumentHistorySheet } from "./DocumentHistorySheet";
import { DocumentInputPane } from "./DocumentInputPane";
import { DocumentResultPane } from "./DocumentResultPane";
import { DocumentToolPicker } from "./DocumentToolPicker";
import type { AttachedDocument, DocumentSourceMode, ResultMeta, RunState } from "./types";

function optionsSignature(tool: DocumentToolId, options: DocumentOptions, text: string) {
  return JSON.stringify({
    tool,
    text,
    options: { ...options, question: options.question.trim() },
  });
}

function safeFileName(value: string) {
  return (
    value
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "document"
  );
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the selection-based fallback for restricted frames.
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export function DocumentStudio() {
  const qc = useQueryClient();
  const listRuns = useServerFn(listDocumentRuns);
  const fetchRun = useServerFn(getDocumentRun);
  const removeRun = useServerFn(deleteDocumentRun);

  const [tool, setTool] = useState<DocumentToolId>("summarize");
  const [options, setOptions] = useState<DocumentOptions>(DEFAULT_DOCUMENT_OPTIONS);
  const [sourceMode, setSourceMode] = useState<DocumentSourceMode>("upload");
  const [uploadedDoc, setUploadedDoc] = useState<AttachedDocument | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteTitle, setPasteTitle] = useState("");

  const [isReading, setIsReading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [runState, setRunState] = useState<RunState>("idle");
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [meta, setMeta] = useState<ResultMeta | null>(null);
  const [copied, setCopied] = useState(false);
  const [appliedSignature, setAppliedSignature] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [openingRunId, setOpeningRunId] = useState<string | null>(null);
  const [deletingRunId, setDeletingRunId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const readIdRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  const historyQuery = useQuery({
    queryKey: ["document-runs"],
    queryFn: () => listRuns(),
    staleTime: 60_000,
    retry: 1,
  });

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isRunning = runState === "running";
  const busy = isReading || isRunning;

  const pastedDoc = useMemo<AttachedDocument | null>(() => {
    if (!pasteText.trim()) return null;
    return {
      title: pasteTitle.trim() || titleFromText(pasteText),
      text: pasteText,
      sourceName: null,
      sourceKind: "paste",
      truncated: false,
      originalChars: pasteText.length,
    };
  }, [pasteText, pasteTitle]);

  const activeDoc = sourceMode === "paste" ? pastedDoc : uploadedDoc;
  const pasteTooLong = pasteText.length > MAX_DOCUMENT_CHARS;
  const isQuestionMissing = tool === "ask" && options.question.trim().length < 3;

  let blockedReason: string | null = null;
  if (!activeDoc) {
    blockedReason =
      sourceMode === "paste"
        ? "الصق نص المستند أولاً لبدء التشغيل."
        : "ارفع ملفاً أو الصق نصاً لبدء التشغيل.";
  } else if (activeDoc.text.trim().length < 10) {
    blockedReason = "المستند قصير جداً للمعالجة. أضف نصاً أطول.";
  } else if (sourceMode === "paste" && pasteTooLong) {
    blockedReason = `النص أطول من الحد المسموح (${formatNumber(MAX_DOCUMENT_CHARS)} حرف). اختصره أو قسّمه على أكثر من عملية.`;
  } else if (isQuestionMissing) {
    blockedReason = "اكتب سؤالك عن المستند (3 أحرف على الأقل) في خانة السؤال.";
  }
  const canRun = !busy && !blockedReason;

  const currentSignature = optionsSignature(tool, options, activeDoc?.text ?? "");
  const isStale =
    runState === "done" &&
    result.trim().length > 0 &&
    appliedSignature !== null &&
    appliedSignature !== currentSignature;

  function resetOutput() {
    abortRef.current?.abort();
    setResult("");
    setMeta(null);
    setRunError(null);
    setRunState("idle");
    setCopied(false);
    setAppliedSignature(null);
  }

  function handleToolChange(next: DocumentToolId) {
    if (busy) return;
    setTool(next);
  }

  function handleOptionsChange(patch: Partial<DocumentOptions>) {
    if (busy) return;
    setOptions((current) => ({ ...current, ...patch }));
  }

  function handleSourceModeChange(mode: DocumentSourceMode) {
    if (busy || mode === sourceMode) return;
    setSourceMode(mode);
    setSourceError(null);
    resetOutput();
  }

  function handleUploadedTitleChange(title: string) {
    setUploadedDoc((doc) => (doc ? { ...doc, title } : doc));
  }

  function handleClearUploaded() {
    if (busy) return;
    setUploadedDoc(null);
    setSourceError(null);
    resetOutput();
  }

  function handlePasteTextChange(text: string) {
    setSourceError(null);
    setPasteText(text);
    resetOutput();
  }

  function handlePasteTitleChange(title: string) {
    setPasteTitle(title);
  }

  function handleLoadSample() {
    if (busy) return;
    setSourceMode("paste");
    setPasteText(SAMPLE_DOCUMENT.text);
    setPasteTitle(SAMPLE_DOCUMENT.title);
    setSourceError(null);
    resetOutput();
  }

  async function handleFile(file: File) {
    const seq = ++readIdRef.current;
    setSourceError(null);
    resetOutput();

    if (file.size === 0) {
      setSourceError("الملف فارغ.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setSourceError(
        `حجم الملف يتجاوز الحد الأقصى (${formatNumber(
          Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
        )} ميجابايت).`,
      );
      return;
    }
    const kind = classifyDocumentFile(file.name, file.type);
    if (kind === "unsupported") {
      setSourceError(`صيغة الملف غير مدعومة. الصيغ المدعومة: ${SUPPORTED_UPLOAD_LABEL}.`);
      return;
    }

    setIsReading(true);
    try {
      let text = "";
      let title = titleFromFilename(file.name) || "مستند";
      let truncated = false;
      let originalChars = 0;

      if (kind === "text") {
        const raw = normalizeExtractedText(await file.text());
        if (!raw) throw new Error("الملف فارغ أو لا يحتوي على نص قابل للقراءة.");
        originalChars = raw.length;
        truncated = raw.length > MAX_DOCUMENT_CHARS;
        text = truncated ? raw.slice(0, MAX_DOCUMENT_CHARS).trimEnd() : raw;
        title = titleFromFilename(file.name) || titleFromText(raw);
      } else {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/documents/extract", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const data = (await response.json().catch(() => null)) as {
          error?: string;
          title?: string;
          text?: string;
          chars?: number;
          originalChars?: number;
          truncated?: boolean;
        } | null;
        if (!response.ok || !data?.text) {
          throw new Error(data?.error || "تعذر استخراج النص من الملف.");
        }
        text = data.text;
        title = data.title || title;
        truncated = Boolean(data.truncated);
        originalChars = data.originalChars ?? data.chars ?? text.length;
      }

      if (seq !== readIdRef.current) return;
      if (text.trim().length < 10) {
        throw new Error("الملف لا يحتوي على نص كافٍ للمعالجة.");
      }
      setUploadedDoc({
        title,
        text,
        sourceName: file.name,
        sourceKind: "upload",
        truncated,
        originalChars,
      });
      setSourceMode("upload");
    } catch (error) {
      if (seq !== readIdRef.current) return;
      setSourceError(error instanceof Error ? error.message : "تعذر قراءة الملف.");
    } finally {
      if (seq === readIdRef.current) setIsReading(false);
    }
  }

  async function runDocument() {
    if (busy) return;
    const doc = activeDoc;
    if (!doc) {
      setSourceError(
        sourceMode === "paste"
          ? "الصق نص المستند أولاً لبدء التشغيل."
          : "ارفع ملفاً أو الصق نصاً لبدء التشغيل.",
      );
      return;
    }
    if (doc.text.trim().length < 10) {
      setSourceError("المستند قصير جداً للمعالجة. أضف نصاً أطول.");
      return;
    }
    if (sourceMode === "paste" && pasteTooLong) {
      setSourceError(
        `النص أطول من الحد المسموح (${formatNumber(MAX_DOCUMENT_CHARS)} حرف). اختصره أو قسّمه.`,
      );
      return;
    }
    if (tool === "ask" && isQuestionMissing) {
      questionRef.current?.focus();
      toast.info("اكتب سؤالك عن المستند أولاً.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSourceError(null);
    setRunState("running");
    setRunError(null);
    setResult("");
    setCopied(false);
    setAppliedSignature(currentSignature);
    setMeta({
      runId: null,
      tool,
      title: doc.title,
      model: null,
      createdAt: new Date().toISOString(),
      saved: false,
      truncated: false,
      interrupted: false,
      fromHistory: false,
    });

    let acc = "";
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً للمتابعة.");

      const response = await fetch("/api/documents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          tool,
          document: {
            title: doc.title,
            ...(doc.sourceName ? { sourceName: doc.sourceName } : {}),
            sourceKind: doc.sourceKind,
            text: doc.text,
          },
          options: { ...options, question: options.question.trim() },
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "تعذر بدء معالجة المستند.");
      }

      const runId = response.headers.get("x-document-run-id");
      const model = response.headers.get("x-document-model");
      setMeta((previous) => (previous ? { ...previous, runId, model, saved: false } : previous));

      const visibleText = (value: string) => value.split(DOCUMENT_STREAM_ERROR_PREFIX)[0] ?? value;

      if (!response.body) {
        acc = await response.text();
      } else {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setResult(visibleText(acc));
        }
        acc += decoder.decode();
      }
      setResult(visibleText(acc));

      const streamResult = stripDocumentStreamError(acc);
      if (streamResult.errorCode) {
        const message = documentStreamErrorMessage(streamResult.errorCode);
        if (streamResult.text.trim()) {
          setResult(streamResult.text);
          setRunState("done");
          setMeta((previous) =>
            previous ? { ...previous, saved: false, interrupted: true } : previous,
          );
          toast.error(message);
        } else {
          setResult("");
          setRunState("error");
          setRunError(message);
          setMeta(null);
          setAppliedSignature(null);
        }
        return;
      }

      acc = streamResult.text;
      if (!acc.trim()) {
        throw new Error(
          "تعذر الحصول على رد من خدمة الذكاء الاصطناعي. تحقق من إعداد المزود وحاول مجدداً.",
        );
      }

      setRunState("done");

      if (runId) {
        try {
          const saved = await fetchRun({ data: { runId } });
          setMeta((previous) =>
            previous && previous.runId === runId
              ? {
                  ...previous,
                  saved: true,
                  model: saved.model ?? previous.model,
                  truncated: saved.truncated,
                  interrupted: false,
                }
              : previous,
          );
        } catch {
          // The streamed result remains usable even if the saved copy is not ready yet.
        }
      }
      void qc.invalidateQueries({ queryKey: ["document-runs"] });
    } catch (error) {
      if (controller.signal.aborted) {
        if (acc.trim()) {
          setRunState("done");
          setMeta((previous) =>
            previous ? { ...previous, saved: false, interrupted: true } : previous,
          );
        } else {
          setRunState("idle");
          setMeta(null);
          setResult("");
          setAppliedSignature(null);
        }
        return;
      }
      setRunState("error");
      setRunError(
        error instanceof Error ? error.message : "تعذر إكمال معالجة المستند. حاول مرة أخرى.",
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  async function handleCopy() {
    if (!result.trim()) return;
    const ok = await copyToClipboard(result);
    if (!ok) {
      toast.error("تعذر النسخ تلقائياً؛ حدد النص وانسخه يدوياً.");
      return;
    }
    setCopied(true);
    toast.success("تم نسخ النتيجة");
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    if (!result.trim()) return;
    const usedTool = meta?.tool ?? tool;
    const base = safeFileName(
      `${meta?.title ?? activeDoc?.title ?? "مستند"} - ${getDocumentTool(usedTool).label}`,
    );
    const blob = new Blob([result], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${base}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("تم تنزيل النتيجة بصيغة Markdown");
  }

  function handleUseAsDocument() {
    if (!result.trim()) return;
    const usedTool = meta?.tool ?? tool;
    const nextTitle = `${(meta?.title ?? "مستند").slice(0, 90)} — ${getDocumentTool(usedTool).label}`;
    setSourceMode("paste");
    setPasteText(result);
    setPasteTitle(nextTitle);
    setSourceError(null);
    setResult("");
    setMeta(null);
    setRunError(null);
    setRunState("idle");
    setCopied(false);
    setAppliedSignature(null);
    toast.success("أصبحت النتيجة مستنداً جديداً؛ اختر الأداة التالية ثم شغّلها.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleResetAll() {
    abortRef.current?.abort();
    readIdRef.current += 1;
    setIsReading(false);
    setTool("summarize");
    setOptions(DEFAULT_DOCUMENT_OPTIONS);
    setSourceMode("upload");
    setUploadedDoc(null);
    setPasteText("");
    setPasteTitle("");
    setSourceError(null);
    setRunError(null);
    setResult("");
    setMeta(null);
    setRunState("idle");
    setCopied(false);
    setAppliedSignature(null);
  }

  async function handleSelectRun(runId: string) {
    if (busy) {
      toast.info("أوقف العملية الحالية قبل فتح عملية من السجل.");
      return;
    }
    setOpeningRunId(runId);
    try {
      const run = await fetchRun({ data: { runId } });
      const nextOptions = normalizeDocumentOptions(run.options);
      setSourceMode(run.sourceKind);
      if (run.sourceKind === "upload") {
        setUploadedDoc({
          title: run.title,
          text: run.text,
          sourceName: run.sourceName ?? null,
          sourceKind: "upload",
          truncated: false,
          originalChars: run.sourceChars,
        });
      } else {
        setPasteText(run.text);
        setPasteTitle(run.title);
      }
      setTool(run.tool);
      setOptions(nextOptions);
      setSourceError(null);
      setRunError(null);
      setResult(run.result);
      setRunState("done");
      setCopied(false);
      setAppliedSignature(optionsSignature(run.tool, nextOptions, run.text));
      setMeta({
        runId: run.id,
        tool: run.tool,
        title: run.title,
        model: run.model,
        createdAt: run.createdAt,
        saved: true,
        truncated: run.truncated,
        interrupted: false,
        fromHistory: true,
      });
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("تعذر فتح العملية من السجل. حاول مرة أخرى.");
    } finally {
      setOpeningRunId(null);
    }
  }

  async function handleDeleteRun(runId: string) {
    setDeletingRunId(runId);
    try {
      await removeRun({ data: { runId } });
      await qc.invalidateQueries({ queryKey: ["document-runs"] });
      if (meta?.runId === runId) {
        setMeta((previous) =>
          previous ? { ...previous, saved: false, fromHistory: false } : previous,
        );
      }
      toast.success("تم حذف العملية من السجل");
    } catch {
      toast.error("تعذر حذف العملية من السجل.");
    } finally {
      setDeletingRunId(null);
    }
  }

  function handleTextKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (canRun) void runDocument();
  }

  const historyRuns = historyQuery.data ?? [];

  return (
    <section aria-labelledby="documents-heading" className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-card text-brand-text shadow-sm">
            <FileText className="size-5" aria-hidden />
          </span>
          <div>
            <h1
              id="documents-heading"
              className="text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              أدوات المستندات
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              ارفع مستندك أو الصق نصه، ثم حوّله إلى خلاصة أو مهام أو ترجمة أو بيانات منظّمة في خطوة
              واحدة.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setHistoryOpen(true)}
            aria-label={`فتح سجل المستندات (${historyRuns.length} عملية)`}
          >
            <History aria-hidden />
            السجل
            {historyRuns.length > 0 && (
              <Badge
                variant="secondary"
                className="h-5 min-w-5 justify-center px-1.5 font-mono text-[10px]"
              >
                {historyRuns.length}
              </Badge>
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleResetAll}
            title="بدء عملية جديدة وتفريغ الحقول"
          >
            <RotateCcw aria-hidden />
            جديد
          </Button>
        </div>
      </header>

      <DocumentToolPicker value={tool} onChange={handleToolChange} disabled={busy} />

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="grid min-[920px]:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <DocumentInputPane
            tool={tool}
            options={options}
            onOptionsChange={handleOptionsChange}
            sourceMode={sourceMode}
            onSourceModeChange={handleSourceModeChange}
            activeDoc={activeDoc}
            uploadedDoc={uploadedDoc}
            onUploadedTitleChange={handleUploadedTitleChange}
            onClearUploaded={handleClearUploaded}
            onFile={handleFile}
            onLoadSample={handleLoadSample}
            pasteText={pasteText}
            pasteTitle={pasteTitle}
            pasteTooLong={pasteTooLong}
            onPasteTextChange={handlePasteTextChange}
            onPasteTitleChange={handlePasteTitleChange}
            sourceError={sourceError}
            isReading={isReading}
            isRunning={isRunning}
            busy={busy}
            isQuestionMissing={isQuestionMissing}
            blockedReason={blockedReason}
            canRun={canRun}
            onRun={() => void runDocument()}
            onStop={handleStop}
            onTextKeyDown={handleTextKeyDown}
            onQuestionKeyDown={handleTextKeyDown}
            questionRef={questionRef}
          />
          <DocumentResultPane
            tool={tool}
            result={result}
            meta={meta}
            runState={runState}
            runError={runError}
            copied={copied}
            stale={isStale}
            onRetry={() => void runDocument()}
            onCopy={() => void handleCopy()}
            onDownload={handleDownload}
            onUseAsDocument={handleUseAsDocument}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 text-[11px] leading-5 text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <FileText className="size-3.5 shrink-0" aria-hidden />
          {SUPPORTED_UPLOAD_LABEL} — حتى 10 م.ب للملف و{formatNumber(MAX_DOCUMENT_CHARS)} حرف للنص.
        </span>
        <span className="flex items-center gap-1.5">
          <CornerDownLeft className="size-3.5 shrink-0" aria-hidden />
          Ctrl + Enter للتشغيل السريع داخل حقول النص.
        </span>
      </div>

      <DocumentHistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        runs={historyRuns}
        isLoading={historyQuery.isPending}
        error={historyQuery.error instanceof Error ? historyQuery.error : null}
        onRetry={() => void historyQuery.refetch()}
        onSelect={(runId) => void handleSelectRun(runId)}
        openingId={openingRunId}
        onDelete={(runId) => void handleDeleteRun(runId)}
        deletingId={deletingRunId}
      />
    </section>
  );
}
