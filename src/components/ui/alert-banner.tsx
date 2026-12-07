import * as React from "react";
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

interface AlertBannerProps {
  variant?: "error" | "success" | "warning" | "info";
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function AlertBanner({
  variant = "info",
  title,
  children,
  className,
}: AlertBannerProps) {
  const styles = {
    error: "border-red-500/35 bg-red-500/10 text-red-700 [.vault-dark_&]:text-red-200",
    success: "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 [.vault-dark_&]:text-emerald-200",
    warning: "border-amber-500/35 bg-amber-500/10 text-amber-800 [.vault-dark_&]:text-amber-200",
    info: "border-blue-500/35 bg-blue-500/10 text-blue-800 [.vault-dark_&]:text-blue-200",
  }[variant];

  const Icon = {
    error: AlertCircle,
    success: CheckCircle2,
    warning: ShieldAlert,
    info: Info,
  }[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-lg border p-3.5 text-sm", styles, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
