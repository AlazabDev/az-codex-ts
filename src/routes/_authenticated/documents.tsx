import { createFileRoute } from "@tanstack/react-router";
import { IntegrationShell } from "@/components/IntegrationShell";
import { DocumentStudio } from "@/components/documents/DocumentStudio";

export const Route = createFileRoute("/_authenticated/documents")({
  head: () => ({
    meta: [
      { title: "أدوات المستندات — AzCodex" },
      {
        name: "description",
        content:
          "استوديو مستندات AzCodex: لخّص، استخرج المهام، ترجم، حسّن الصياغة، واستخرج البيانات من ملفات PDF وWord والنصوص.",
      },
      { property: "og:title", content: "أدوات المستندات — AzCodex" },
      {
        property: "og:description",
        content: "حوّل مستنداتك إلى خلاصات ومهام وترجمات وبيانات منظّمة داخل مساحة عمل واحدة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DocumentsPage,
});

function DocumentsPage() {
  return (
    <IntegrationShell>
      <DocumentStudio />
    </IntegrationShell>
  );
}
