"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setAccountActive } from "@/modules/accounts/actions";
import { setBankActive } from "@/modules/banks/actions";

const ACTIONS = { bank: setBankActive, account: setAccountActive };

/** Botón para activar o desactivar un banco o una cuenta; muestra el resultado como aviso. */
export function ToggleActiveButton({
  kind,
  id,
  active,
  label,
}: {
  kind: keyof typeof ACTIONS;
  id: string;
  active: boolean;
  /** Nombre del registro, para el texto accesible del botón. */
  label: string;
}) {
  const [pending, startTransition] = useTransition();
  const text = active ? "Desactivar" : "Activar";
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      loading={pending}
      aria-label={`${text} ${label}`}
      onClick={() =>
        startTransition(async () => {
          const res = await ACTIONS[kind](id, !active);
          if (res.error) toast.error(res.error);
          else if (res.message) toast.success(res.message);
        })
      }
    >
      {text}
    </Button>
  );
}
