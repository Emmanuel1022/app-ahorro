"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { z } from "zod";
import { formToObject, toFieldErrors, type FieldErrors, type FormState } from "./form-state";

/**
 * Valida en el navegador con el mismo esquema Zod que usa el servidor
 * y, si todo está bien, envía la Server Action. Si la acción responde con
 * `redirectTo`, navega a esa ruta.
 */
export function useValidatedForm(
  schema: z.ZodType,
  action: (prev: FormState, formData: FormData) => Promise<FormState>,
) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const router = useRouter();

  // Se envía a mano (sin el reinicio automático del formulario de React) para
  // conservar lo escrito si el servidor rechaza los datos.
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const parsed = schema.safeParse(formToObject(formData));
    if (!parsed.success) {
      setClientErrors(toFieldErrors(parsed.error));
      return;
    }
    setClientErrors({});
    startTransition(async () => {
      const result = await action(state, formData);
      // El aviso se muestra aquí (no en un efecto) para que no se pierda si la página cambia
      if (result.error) toast.error(result.error);
      if (result.ok && result.message) toast.success(result.message);
      setState(result);
      if (result.redirectTo) router.push(result.redirectTo);
    });
  };

  const errors: FieldErrors = { ...state.fieldErrors, ...clientErrors };
  const fieldProps = (name: string) => ({
    id: name,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return { state, pending, errors, onSubmit, fieldProps };
}
