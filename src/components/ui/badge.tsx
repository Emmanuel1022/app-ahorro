import { cn } from "@/lib/utils";

type Tone = "neutral" | "muted" | "warning" | "income";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-muted text-foreground",
  muted: "bg-surface-muted text-muted",
  warning: "bg-warning-soft text-warning",
  income: "bg-income-soft text-income",
};

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone], className)}
      {...props}
    />
  );
}
