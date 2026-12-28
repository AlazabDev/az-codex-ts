import type { ComponentProps } from "react";
import {
  Languages,
  ListChecks,
  MessageCircleQuestion,
  PenLine,
  ScrollText,
  Table2,
  type LucideIcon,
} from "lucide-react";
import type { DocumentToolId } from "@/lib/documents";

const DOCUMENT_TOOL_ICONS: Record<DocumentToolId, LucideIcon> = {
  summarize: ScrollText,
  actions: ListChecks,
  translate: Languages,
  rewrite: PenLine,
  extract: Table2,
  ask: MessageCircleQuestion,
};

export function DocumentToolIcon({
  tool,
  className,
  ...props
}: { tool: DocumentToolId; className?: string } & Omit<ComponentProps<LucideIcon>, "ref">) {
  const Icon = DOCUMENT_TOOL_ICONS[tool];
  return <Icon className={className} aria-hidden {...props} />;
}
