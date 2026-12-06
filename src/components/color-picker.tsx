"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export const PALETTE = ["#0F766E", "#2563EB", "#DC2626", "#D97706", "#7C3AED", "#DB2777", "#16A34A", "#475569"];

/** Elección de color: paleta sugerida más un selector libre. Envía el valor en un campo oculto. */
export function ColorPicker({ name, defaultValue, error }: { name: string; defaultValue?: string | null; error?: string }) {
  const [color, setColor] = useState((defaultValue ?? PALETTE[0]).toUpperCase());
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">Color</legend>
      <input type="hidden" name={name} value={color} />
      <div className="flex flex-wrap items-center gap-2">
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            className={cn(
              "h-8 w-8 rounded-full border-2 transition-transform",
              color === c ? "scale-110 border-foreground" : "border-transparent",
            )}
            style={{ backgroundColor: c }}
          />
        ))}
        <label className="flex h-8 items-center gap-2 rounded-lg border border-border px-2 text-xs text-muted">
          Otro
          <input
            type="color"
            value={color.toLowerCase()}
            onChange={(e) => setColor(e.target.value.toUpperCase())}
            className="h-5 w-6 cursor-pointer bg-transparent"
            aria-label="Elegir otro color"
          />
        </label>
      </div>
      {error && (
        <p className="text-xs text-expense" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
