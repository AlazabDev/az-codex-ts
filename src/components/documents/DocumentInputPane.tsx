import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  CircleAlert,
  CircleStop,
  FileText,
  FileUp,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  DOCUMENT_FILE_ACCEPT,
  MAX_DOCUMENT_CHARS,
  MAX_UPLOAD_BYTES,
  SUPPORTED_UPLOAD_LABEL,
  countWords,
  formatNumber,
  getDocumentTool,
  readingMinutes,
  titleFromText,
  type DocumentOptions,
  type DocumentToolId,
} from "@/lib/documents";
import { cn } from "@/lib/utils";
import { DocumentOptionsFields } from "./DocumentOptionsFields";
import type { AttachedDocument, DocumentSourceMode } from "./types";

type DocumentInputPaneProps = {
  tool: DocumentToolId;
  options: DocumentOptions;
  onOptionsChange: (patch: Partial<DocumentOptions>) => void;
  sourceMode: DocumentSourceMode;
  onSourceModeChange: (mode: DocumentSourceMode) => void;
  activeDoc: AttachedDocument | null;
  uploadedDoc: AttachedDocument | null;
  onUploadedTitleChange: (title: string) => void;
  onClearUploaded: () => void;
  onFile: (file: File) => void;
  onLoadSample: () => void;
  pasteText: string;
  pasteTitle: string;
  pasteTooLong: boolean;
  onPasteTextChange: (text: string) => void;
  onPasteTitleChange: (title: string) => void;
  sourceError: string | null;
  isReading: boolean;
  isRunning: boolean;
  busy: boolean;
  isQuestionMissing: boolean;
  blockedReason: string | null;
  canRun: boolean;
  onRun: () => void;
  onStop: () => void;
  onTextKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onQuestionKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  questionRef: RefObject<HTMLTextAreaElement | null>;
};

export function DocumentInputPane({
  tool,
  options,
  onOptionsChange,
  sourceMode,
  onSourceModeChange,
  activeDoc,
  uploadedDoc,
  onUploadedTitleChange,
  onClearUploaded,
  onFile,
  onLoadSample,
  pasteText,
  pasteTitle,
  pasteTooLong,
  onPasteTextChange,
  onPasteTitleChange,
  sourceError,
  isReading,
  isRunning,
  busy,
  isQuestionMissing,
  blockedReason,
  canRun,
  onRun,
  onStop,
  onTextKeyDown,
  onQuestionKeyDown,
  questionRef,
}: DocumentInputPaneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const uploadPreview = useMemo(() => {
    if (!uploadedDoc) return "";
    const limit = 1800;
    return uploadedDoc.text.length > limit
      ? `${uploadedDoc.text.slice(0, limit).trimEnd()}…`
      : uploadedDoc.text;
  }, [uploadedDoc]);

  function openFilePicker() {
    if (busy) return;
    fileInputRef.current?.click();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (busy) return;
    event.preventDefault();
    setDragOver(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (busy) return;
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  }

  return (
    <section
      aria-label="إدخال المستند"
      className="flex min-w-0 flex-col border-t border-border min-[920px]:border-t-0 min-[920px]:border-e"
    >
      <header className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span className="font-mono text-[11px] font-medium text-brand-text">01</span>
          المستند
        </h2>
        {activeDoc && (
          <span className="truncate text-[11px] text-muted-foreground">
            {formatNumber(activeDoc.text.length)} حرفاً · {formatNumber(countWords(activeDoc.text))}{" "}
            كلمة
          </span>
        )}
      </header>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <Tabs
          dir="rtl"
          value={sourceMode}
          onValueChange={(value) => onSourceModeChange(value as DocumentSourceMode)}
        >
          <TabsList className="grid h-10 w-full grid-cols-2 border border-border bg-background/60 p-1">
            <TabsTrigger
              value="upload"
              disabled={busy}
              className="h-8 gap-1.5 data-[state=active]:bg-secondary data-[state=active]:text-foreground"
            >
              <FileUp className="size-3.5" aria-hidden />
              رفع ملف
            </TabsTrigger>
            <TabsTrigger
              value="paste"
              disabled={busy}
              className="h-8 gap-1.5 data-[state=active]:bg-secondary data-[state=active]:text-foreground"
            >
              <FileText className="size-3.5" aria-hidden />
              لصق نص
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="mt-4 focus-visible:outline-none">
            <input
              ref={fileInputRef}
              type="file"
              accept={DOCUMENT_FILE_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={handleFileChange}
            />

            {uploadedDoc ? (
              <div className="rounded-xl border border-border bg-background/60 p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-muted text-brand-text">
                    <FileText className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-sm font-semibold"
                      title={uploadedDoc.sourceName ?? uploadedDoc.title}
                    >
                      {uploadedDoc.sourceName ?? uploadedDoc.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatNumber(uploadedDoc.text.length)} حرفاً ·{" "}
                      {formatNumber(countWords(uploadedDoc.text))} كلمة · نحو{" "}
                      {formatNumber(readingMinutes(uploadedDoc.text.length))} دقيقة قراءة
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={onClearUploaded}
                    disabled={busy}
                    aria-label="إزالة المستند"
                    title="إزالة المستند"
                    className="-me-1 -mt-1 text-muted-foreground hover:text-destructive"
                  >
                    <X aria-hidden />
                  </Button>
                </div>

                {uploadedDoc.truncated && (
                  <p className="mt-3 rounded-md border border-primary/30 bg-accent px-3 py-2 text-[11px] leading-5 text-accent-foreground">
                    الملف أطول من الحد المسموح؛ سنعمل على أول {formatNumber(MAX_DOCUMENT_CHARS)} حرف
                    منه فقط.
                  </p>
                )}

                <div className="mt-4 space-y-1.5">
                  <Label
                    htmlFor="doc-upload-title"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    عنوان المستند
                  </Label>
                  <Input
                    id="doc-upload-title"
                    value={uploadedDoc.title}
                    onChange={(event) => onUploadedTitleChange(event.target.value)}
                    maxLength={160}
                    disabled={busy}
                    className="h-9 bg-background text-sm"
                  />
                </div>

                <details className="group mt-3">
                  <summary className="cursor-pointer list-none text-xs font-medium text-brand-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card">
                    معاينة النص المستخرج
                  </summary>
                  <pre
                    dir="auto"
                    className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-start font-sans text-xs leading-6 text-muted-foreground"
                  >
                    {uploadPreview}
                  </pre>
                </details>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={openFilePicker}
                  disabled={busy}
                >
                  <RefreshCw aria-hidden />
                  استبدال الملف
                </Button>
              </div>
            ) : (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  "rounded-xl border border-dashed transition-colors",
                  dragOver ? "border-primary bg-accent" : "border-input bg-background/40",
                )}
              >
                <button
                  type="button"
                  onClick={openFilePicker}
                  disabled={busy}
                  className="flex w-full flex-col items-center gap-3 rounded-xl px-4 py-7 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span
                    className={cn(
                      "grid size-11 place-items-center rounded-xl border transition-colors",
                      dragOver
                        ? "border-primary/40 bg-primary text-primary-foreground"
                        : "border-border bg-muted text-brand-text",
                    )}
                  >
                    {isReading ? (
                      <Loader2 className="size-5 animate-spin" aria-hidden />
                    ) : (
                      <UploadCloud className="size-5" aria-hidden />
                    )}
                  </span>
                  <span className="space-y-1">
                    <span className="block text-sm font-semibold">
                      {isReading
                        ? "جارٍ استخراج النص من الملف…"
                        : dragOver
                          ? "أفلت الملف هنا"
                          : "اسحب ملفك هنا أو اختر ملفاً"}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {SUPPORTED_UPLOAD_LABEL} · حتى{" "}
                      {formatNumber(Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)))} م.ب
                    </span>
                  </span>
                </button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="paste" className="mt-4 focus-visible:outline-none">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="doc-paste-text"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    نص المستند
                  </Label>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      pasteTooLong ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {formatNumber(pasteText.length)} / {formatNumber(MAX_DOCUMENT_CHARS)}
                  </span>
                </div>
                <Textarea
                  id="doc-paste-text"
                  value={pasteText}
                  onChange={(event) => onPasteTextChange(event.target.value)}
                  onKeyDown={onTextKeyDown}
                  placeholder="الصق نص المستند هنا… تقرير، عقد، محضر اجتماع، مقال، أو أي نص تريد العمل عليه."
                  dir="auto"
                  disabled={busy}
                  aria-invalid={pasteTooLong}
                  aria-describedby={pasteTooLong ? "doc-paste-too-long" : undefined}
                  className="min-h-[210px] resize-y bg-background font-sans text-sm leading-6"
                />
              </div>

              {pasteTooLong && (
                <p
                  id="doc-paste-too-long"
                  role="alert"
                  className="text-xs leading-5 text-destructive"
                >
                  يتجاوز النص الحد الأقصى بـ {formatNumber(pasteText.length - MAX_DOCUMENT_CHARS)}{" "}
                  حرف. اختصره أو قسّمه على أكثر من عملية.
                </p>
              )}

              {pasteText.trim().length > 0 && (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="doc-paste-title"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    عنوان المستند (اختياري)
                  </Label>
                  <Input
                    id="doc-paste-title"
                    value={pasteTitle}
                    onChange={(event) => onPasteTitleChange(event.target.value)}
                    placeholder={titleFromText(pasteText)}
                    maxLength={160}
                    disabled={busy}
                    className="h-9 bg-background text-sm"
                  />
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>

        {sourceError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
          >
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{sourceError}</span>
          </p>
        )}

        <div className="flex justify-end">
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={onLoadSample}
            disabled={busy}
          >
            <Sparkles aria-hidden />
            جرّب مستنداً تجريبياً
          </Button>
        </div>

        <DocumentOptionsFields
          tool={tool}
          options={options}
          onChange={onOptionsChange}
          disabled={busy}
          questionRef={questionRef}
          onQuestionKeyDown={onQuestionKeyDown}
        />

        <div className="mt-auto space-y-3 border-t border-border pt-4">
          {blockedReason && !busy && (
            <p
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5",
                isQuestionMissing
                  ? "border-primary/30 bg-accent text-accent-foreground"
                  : "border-destructive/40 bg-destructive/10 text-destructive",
              )}
            >
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{blockedReason}</span>
            </p>
          )}

          <div className="flex gap-2">
            {isRunning ? (
              <>
                <Button type="button" className="flex-1" disabled>
                  <Loader2 className="animate-spin" aria-hidden />
                  جارٍ التنفيذ…
                </Button>
                <Button type="button" variant="outline" onClick={onStop}>
                  <CircleStop aria-hidden />
                  إيقاف
                </Button>
              </>
            ) : (
              <Button type="button" className="flex-1" onClick={onRun} disabled={!canRun}>
                {isReading ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : (
                  <Sparkles aria-hidden />
                )}
                {isReading ? "جارٍ قراءة الملف…" : getDocumentTool(tool).actionLabel}
              </Button>
            )}
          </div>

          <p className="flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground">
            <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
            يُرسل نص المستند إلى نموذج الذكاء الاصطناعي للمعالجة، وتُحفظ النتيجة في سجلك الخاص فقط.
          </p>
        </div>
      </div>
    </section>
  );
}
