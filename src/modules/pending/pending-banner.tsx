import Link from "next/link";
import { Inbox } from "lucide-react";

/** Aviso que lleva a la lista de pendientes. */
export function PendingBanner({ count }: { count: number }) {
  return (
    <Link
      href="/movimientos/pendientes"
      className="mb-6 flex items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm transition-colors hover:border-warning"
    >
      <Inbox className="h-5 w-5 shrink-0 text-warning" aria-hidden />
      <span className="flex-1">
        <span className="font-medium">
          {count === 1 ? "Tienes 1 movimiento pendiente" : `Tienes ${count} movimientos pendientes`}
        </span>{" "}
        <span className="text-muted">de los correos del banco. No cuentan en tus saldos hasta que los aceptes.</span>
      </span>
      <span className="font-medium text-primary">Revisar</span>
    </Link>
  );
}
