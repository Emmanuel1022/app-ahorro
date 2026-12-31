"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/forms/form-state";
import { acceptPendingAsIs, setPendingDiscarded } from "./actions";

function useRun() {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<FormState>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else if (res.message) toast.success(res.message);
    });
  return { pending, run };
}

export function AcceptAsIsButton({ id, label }: { id: string; label: string }) {
  const { pending, run } = useRun();
  return (
    <Button type="button" size="sm" loading={pending} aria-label={`Aceptar ${label}`} onClick={() => run(() => acceptPendingAsIs(id))}>
      Aceptar
    </Button>
  );
}

export function DiscardButton({ id, label, restore = false }: { id: string; label: string; restore?: boolean }) {
  const { pending, run } = useRun();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      loading={pending}
      aria-label={`${restore ? "Devolver a pendientes" : "Descartar"} ${label}`}
      onClick={() => run(() => setPendingDiscarded(id, !restore))}
    >
      {restore ? "Devolver a pendientes" : "Descartar"}
    </Button>
  );
}
