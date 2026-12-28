import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Activity, ArrowRight, Database, FileText, Github } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AzLogo } from "@/components/AzLogo";

const NAV_LINKS = [
  { to: "/documents", label: "المستندات", icon: FileText },
  { to: "/github", label: "GitHub", icon: Github },
  { to: "/frappe", label: "Frappe / ERPNext", icon: Database },
  { to: "/executions", label: "التنفيذات", icon: Activity },
  { to: "/settings", label: "الإعدادات", icon: ArrowRight },
] as const;

export function IntegrationShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link to="/chat" className="flex items-center gap-2">
            <AzLogo />
            <span className="font-mono font-semibold">AzCodex</span>
          </Link>
          <nav aria-label="التنقل الرئيسي" className="flex flex-wrap gap-1 sm:gap-2">
            {NAV_LINKS.map(({ to, label, icon: Icon }) => (
              <Button
                key={to}
                asChild
                variant="ghost"
                size="sm"
                className="data-[status=active]:bg-accent data-[status=active]:text-accent-foreground"
              >
                <Link to={to}>
                  <Icon aria-hidden />
                  {label}
                </Link>
              </Button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
