import { CalendarClock } from "lucide-react";
import { Amount } from "@/components/privacy";
import { formatDate } from "@/lib/dates";
import { d } from "@/lib/money";
import { cn } from "@/lib/utils";
import { cardAvailable, cardDebt, cardUsage, daysBetween, nextMonthlyDate } from "./credit";
import type { AccountWithBalance } from "./types";

type Card = Pick<AccountWithBalance, "name" | "currency" | "balance" | "creditLimit" | "statementDay" | "dueDay">;

/** "hoy", "mañana", "en 5 días". */
function inDays(n: number) {
  return n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`;
}

/** Barra de uso del límite. Avisa con texto (no solo color) cuando pasa del 80 %. */
export function CreditUsageBar({ card }: { card: Card }) {
  const usage = cardUsage(card.balance, card.creditLimit);
  if (usage === null) return null;
  const pct = Math.min(100, usage);
  const high = usage >= 80;
  return (
    <div
      role="progressbar"
      aria-label={`Límite usado de ${card.name}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="h-2 rounded-full bg-surface-muted"
    >
      <div className={cn("h-2 rounded-full", high ? "bg-warning" : "bg-primary")} style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }} />
    </div>
  );
}

/** Deuda, disponible y próximas fechas de una tarjeta, en una o dos líneas de texto pequeño. */
export function CreditCardFacts({ card, today }: { card: Card; today: string }) {
  const debt = cardDebt(card.balance);
  const available = cardAvailable(card.balance, card.creditLimit);
  const usage = cardUsage(card.balance, card.creditLimit);
  const inFavor = d(card.balance).gt(0);
  const statement = card.statementDay ? nextMonthlyDate(card.statementDay, today) : null;
  const due = card.dueDay ? nextMonthlyDate(card.dueDay, today) : null;
  const dueIn = due ? daysBetween(today, due) : null;

  return (
    <div className="space-y-1 text-xs text-muted">
      <p>
        {inFavor ? (
          <>
            Saldo a favor <Amount value={card.balance} currency={card.currency} className="font-medium text-foreground" />
          </>
        ) : (
          <>
            Debes <Amount value={debt.toFixed(2)} currency={card.currency} className="font-medium text-foreground" />
          </>
        )}
        {available && (
          <>
            {" · "}Disponible <Amount value={available.toFixed(2)} currency={card.currency} className="font-medium text-foreground" />
            {" de "}
            <Amount value={card.creditLimit!} currency={card.currency} />
            {usage !== null && ` (${usage.toFixed(0)} % usado)`}
          </>
        )}
      </p>
      {(statement || due) && (
        <p className="flex flex-wrap items-center gap-x-1">
          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
          {statement && <span>Corte {formatDate(statement)}</span>}
          {statement && due && <span aria-hidden>·</span>}
          {due && (
            <span className={cn(debt.gt(0) && dueIn !== null && dueIn <= 5 && "font-medium text-warning")}>
              Pago {formatDate(due)} ({inDays(dueIn!)})
            </span>
          )}
        </p>
      )}
    </div>
  );
}
