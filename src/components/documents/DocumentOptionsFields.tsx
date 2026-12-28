import type { KeyboardEvent, RefObject } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  EXTRACT_FORMATS,
  MAX_QUESTION_CHARS,
  OUTPUT_LANGUAGES,
  REWRITE_TONES,
  SUMMARY_LENGTHS,
  TRANSLATE_LANGUAGES,
  getDocumentTool,
  type DocumentOptions,
  type DocumentToolId,
} from "@/lib/documents";
import { cn } from "@/lib/utils";

const QUESTION_SUGGESTIONS = ["ما أهم القرارات؟", "ما المخاطر المذكورة؟", "ما الخطوات التالية؟"];

type OptionSelectProps<T extends string> = {
  id: string;
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean | undefined;
};

function OptionSelect<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: OptionSelectProps<T>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      <Select
        dir="rtl"
        value={value}
        onValueChange={(next) => onChange(next as T)}
        disabled={disabled ?? false}
      >
        <SelectTrigger id={id} className="h-9 w-full bg-background text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type DocumentOptionsFieldsProps = {
  tool: DocumentToolId;
  options: DocumentOptions;
  onChange: (patch: Partial<DocumentOptions>) => void;
  disabled?: boolean | undefined;
  questionRef?: RefObject<HTMLTextAreaElement | null> | undefined;
  onQuestionKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
};

export function DocumentOptionsFields({
  tool,
  options,
  onChange,
  disabled,
  questionRef,
  onQuestionKeyDown,
}: DocumentOptionsFieldsProps) {
  const showOutputLanguage = tool !== "translate";
  const hasToolOption =
    tool === "summarize" || tool === "rewrite" || tool === "translate" || tool === "extract";

  return (
    <div className="space-y-3.5 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">إعدادات الأداة</h3>
        <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          {getDocumentTool(tool).label}
        </span>
      </div>

      {tool === "ask" && (
        <div className="space-y-2">
          <Label htmlFor="doc-question" className="text-xs font-normal text-muted-foreground">
            سؤالك عن المستند <span className="text-brand-text">*</span>
          </Label>
          <Textarea
            id="doc-question"
            ref={questionRef}
            value={options.question}
            onChange={(event) => onChange({ question: event.target.value })}
            onKeyDown={onQuestionKeyDown}
            placeholder="مثال: ما أهم القرارات المطلوبة وما مواعيدها؟"
            maxLength={MAX_QUESTION_CHARS}
            disabled={disabled}
            dir="auto"
            aria-required="true"
            className="min-h-[84px] resize-y bg-background text-sm leading-relaxed"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUESTION_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ question: suggestion })}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      {(showOutputLanguage || hasToolOption) && (
        <div
          className={cn(
            "grid gap-3",
            showOutputLanguage && hasToolOption ? "sm:grid-cols-2" : "grid-cols-1",
          )}
        >
          {tool === "summarize" && (
            <OptionSelect
              id="doc-summary-length"
              label="طول الملخص"
              value={options.summaryLength}
              options={SUMMARY_LENGTHS}
              onChange={(summaryLength) => onChange({ summaryLength })}
              disabled={disabled}
            />
          )}
          {tool === "rewrite" && (
            <OptionSelect
              id="doc-rewrite-tone"
              label="نبرة الكتابة"
              value={options.tone}
              options={REWRITE_TONES}
              onChange={(tone) => onChange({ tone })}
              disabled={disabled}
            />
          )}
          {tool === "translate" && (
            <OptionSelect
              id="doc-translate-language"
              label="اللغة الهدف"
              value={options.targetLanguage}
              options={TRANSLATE_LANGUAGES}
              onChange={(targetLanguage) => onChange({ targetLanguage })}
              disabled={disabled}
            />
          )}
          {tool === "extract" && (
            <OptionSelect
              id="doc-extract-format"
              label="صيغة المخرجات"
              value={options.extractFormat}
              options={EXTRACT_FORMATS}
              onChange={(extractFormat) => onChange({ extractFormat })}
              disabled={disabled}
            />
          )}
          {showOutputLanguage && (
            <OptionSelect
              id="doc-output-language"
              label={tool === "ask" ? "لغة الإجابة" : "لغة النتيجة"}
              value={options.outputLanguage}
              options={OUTPUT_LANGUAGES}
              onChange={(outputLanguage) => onChange({ outputLanguage })}
              disabled={disabled}
            />
          )}
        </div>
      )}
    </div>
  );
}
