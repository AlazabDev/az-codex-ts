import { DOCUMENT_TOOLS, type DocumentToolId } from "@/lib/documents";
import { cn } from "@/lib/utils";
import { DocumentToolIcon } from "./tool-icons";

type DocumentToolPickerProps = {
  value: DocumentToolId;
  onChange: (tool: DocumentToolId) => void;
  disabled?: boolean;
};

export function DocumentToolPicker({ value, onChange, disabled }: DocumentToolPickerProps) {
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="sr-only">اختر الأداة</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
        {DOCUMENT_TOOLS.map((tool) => {
          const active = tool.id === value;
          return (
            <button
              key={tool.id}
              type="button"
              aria-pressed={active}
              title={tool.description}
              disabled={disabled}
              onClick={() => onChange(tool.id)}
              className={cn(
                "group flex h-full min-w-0 flex-col items-start rounded-xl border px-3 py-3 text-start transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                "disabled:cursor-not-allowed disabled:opacity-60",
                active
                  ? "border-primary bg-accent text-accent-foreground shadow-sm"
                  : "border-border bg-card/60 hover:border-input hover:bg-card",
              )}
            >
              <span className="flex w-full items-start gap-2">
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg border transition-colors",
                    active
                      ? "border-primary/40 bg-primary text-primary-foreground"
                      : "border-border bg-muted text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  <DocumentToolIcon tool={tool.id} className="size-4" />
                </span>
                <span className="min-w-0 flex-1 pt-0.5 text-sm font-semibold leading-4">
                  {tool.label}
                </span>
              </span>
              <span className="mt-2 line-clamp-2 block text-[11px] leading-4 text-muted-foreground">
                {tool.tagline}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
