import { SeverityTag, StatusPill } from "@/components/status";

// Legacy entry point, kept so existing screens compile. New code imports
// StatusPill / SeverityTag from `@/components/status` directly — that file
// owns the colours (skipped is sky there, no longer pending-grey).

type BadgeProps =
  | { status: string; severity?: never; className?: string }
  | { severity: string; status?: never; className?: string };

export function Badge({ status, severity, className }: BadgeProps) {
  if (severity != null) return <SeverityTag severity={severity} className={className} />;
  return <StatusPill status={status ?? "pending"} className={className} />;
}
