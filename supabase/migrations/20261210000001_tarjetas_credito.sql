-- =====================================================================
-- Tarjetas de crédito
-- Una tarjeta es una cuenta más, de tipo 'tarjeta_credito'. Su saldo es
-- negativo cuando se le debe: las compras (gastos) lo bajan y los pagos
-- (transferencias desde otra cuenta) lo suben. Así la deuda se resta sola
-- del saldo total, sin columnas de saldo nuevas.
-- =====================================================================

-- Un valor nuevo de enum no se puede usar en la misma transacción en que se
-- agrega, por eso aquí ninguna regla menciona 'tarjeta_credito'.
alter type public.tipo_cuenta add value if not exists 'tarjeta_credito';

alter table public.cuentas
  add column if not exists limite_credito numeric(18, 2),
  add column if not exists dia_corte      smallint,
  add column if not exists dia_pago       smallint;

alter table public.cuentas drop constraint if exists cuentas_limite_credito_check;
alter table public.cuentas add constraint cuentas_limite_credito_check
  check (limite_credito is null or limite_credito > 0);
alter table public.cuentas drop constraint if exists cuentas_dia_corte_check;
alter table public.cuentas add constraint cuentas_dia_corte_check
  check (dia_corte is null or dia_corte between 1 and 31);
alter table public.cuentas drop constraint if exists cuentas_dia_pago_check;
alter table public.cuentas add constraint cuentas_dia_pago_check
  check (dia_pago is null or dia_pago between 1 and 31);

comment on column public.cuentas.limite_credito is 'Tarjetas de crédito: límite de crédito, en la moneda de la cuenta.';
comment on column public.cuentas.dia_corte is 'Tarjetas de crédito: día del mes en que cierra el estado de cuenta.';
comment on column public.cuentas.dia_pago is 'Tarjetas de crédito: día del mes en que vence el pago.';
