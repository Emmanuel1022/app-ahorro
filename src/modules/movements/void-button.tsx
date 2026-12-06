"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setMovementVoided } from "./actions";

/** Anular (con motivo opcional) o restaurar un movimiento. */
export function VoidButton({ id, voided, label }: { id: string; voided: boolean; label: string }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");

  const run = (nextVoided: boolean) =>
    startTransition(async () => {
      const res = await setMovementVoided(id, nextVoided, reason);
      if (res.error) toast.error(res.error);
      else {
        if (res.message) toast.success(res.message);
        setConfirming(false);
        setReason("");
      }
    });

  if (voided)
    return (
      <Button type="button" variant="ghost" size="sm" loading={pending} aria-label={`Restaurar ${label}`} onClick={() => run(false)}>
        Restaurar
      </Button>
    );

  if (!confirming)
    return (
      <Button type="button" variant="ghost" size="sm" aria-label={`Anular ${label}`} onClick={() => setConfirming(true)}>
        Anular
      </Button>
    );

  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Motivo (opcional)"
        aria-label="Motivo de la anulación"
        maxLength={300}
        className="h-8 sm:w-48"
        autoFocus
      />
      <Button type="button" variant="danger" size="sm" loading={pending} onClick={() => run(true)}>
        Confirmar anulación
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Cancelar
      </Button>
    </div>
  );
}
