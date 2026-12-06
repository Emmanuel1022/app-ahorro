import { forwardRef } from "react";
import { cn } from "@/lib/utils";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        rows={3}
        className={cn(
          "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent",
          "aria-[invalid=true]:border-expense aria-[invalid=true]:focus:ring-expense",
          className,
        )}
        {...props}
      />
    );
  },
);
