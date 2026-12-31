-- =====================================================================
-- Movimientos pendientes
-- Movimientos propuestos (por ahora, desde los avisos del banco por correo)
-- que todavía no son movimientos: viven en su propia tabla, así que no
-- cuentan en saldos, reportes ni presupuestos hasta que el usuario los acepta.
-- Al aceptarlos se crea el movimiento real y el pendiente queda 'aceptado'
-- con el enlace al movimiento; al descartarlos queda 'descartado'.
-- Nunca se guardan números de tarjeta ni de cuenta.
-- =====================================================================

do $$ begin
  create type public.estado_pendiente as enum ('pendiente', 'aceptado', 'descartado');
exception when duplicate_object then null;
end $$;

create table if not exists public.movimientos_pendientes (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  origen         text not null default 'correo' check (origen in ('correo', 'manual')),
  origen_detalle text check (origen_detalle is null or char_length(origen_detalle) <= 120), -- p. ej. 'BAC · Compra con tarjeta'
  tipo           public.tipo_categoria not null,  -- 'gasto' o 'ingreso'
  monto          numeric(18, 2) not null check (monto > 0),
  moneda         char(3) not null references public.monedas (codigo),  -- la del aviso; puede no ser la de la cuenta
  fecha          timestamptz not null,
  descripcion    text check (descripcion is null or char_length(descripcion) <= 200),
  cuenta_id      uuid,  -- sugerida; se puede cambiar al aceptar
  categoria_id   uuid,  -- sugerida; se puede cambiar al aceptar
  metodo_pago_id uuid,
  referencia     text not null check (char_length(btrim(referencia)) between 1 and 120), -- 'gmail:<id del correo>'
  observaciones  text check (observaciones is null or char_length(observaciones) <= 1000),
  estado         public.estado_pendiente not null default 'pendiente',
  movimiento_id  uuid,
  resuelto_en    timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- Defensa extra: nada que parezca un número de tarjeta o cuenta (12+ dígitos seguidos)
  check (coalesce(descripcion, '') || ' ' || coalesce(observaciones, '') || ' ' || coalesce(origen_detalle, '') !~ '[0-9]{12,}'),
  check ((estado = 'aceptado') = (movimiento_id is not null)),
  check ((estado = 'pendiente') = (resuelto_en is null)),
  foreign key (cuenta_id, usuario_id)      references public.cuentas (id, usuario_id) on delete set null (cuenta_id),
  foreign key (categoria_id, usuario_id)   references public.categorias (id, usuario_id) on delete set null (categoria_id),
  foreign key (metodo_pago_id, usuario_id) references public.metodos_pago (id, usuario_id) on delete set null (metodo_pago_id),
  foreign key (movimiento_id) references public.movimientos (id) on delete restrict
);

-- Un mismo correo no se propone dos veces
create unique index if not exists movimientos_pendientes_referencia_uq on public.movimientos_pendientes (usuario_id, referencia);
create index if not exists movimientos_pendientes_estado_idx on public.movimientos_pendientes (usuario_id, estado, fecha desc);

drop trigger if exists movimientos_pendientes_fijar_actualizado_en on public.movimientos_pendientes;
create trigger movimientos_pendientes_fijar_actualizado_en before update on public.movimientos_pendientes
for each row execute function public.fijar_actualizado_en();

alter table public.movimientos_pendientes enable row level security;
drop policy if exists movimientos_pendientes_propios on public.movimientos_pendientes;
create policy movimientos_pendientes_propios on public.movimientos_pendientes for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- ---------------------------------------------------------------------
-- Aceptar: crea el movimiento y marca el pendiente, en una sola transacción.
-- La moneda del movimiento es siempre la de la cuenta elegida.
-- ---------------------------------------------------------------------
create or replace function public.aceptar_movimiento_pendiente(
  p_pendiente_id   uuid,
  p_tipo           public.tipo_categoria,
  p_cuenta_id      uuid,
  p_categoria_id   uuid,
  p_monto          numeric,
  p_fecha          timestamptz,
  p_descripcion    text default null,
  p_metodo_pago_id uuid default null,
  p_referencia     text default null,
  p_observaciones  text default null
) returns uuid
language plpgsql security invoker as $$
declare
  v_pendiente public.movimientos_pendientes;
  v_moneda    char(3);
  v_mov_id    uuid;
begin
  select * into v_pendiente from public.movimientos_pendientes
  where id = p_pendiente_id and usuario_id = auth.uid()
  for update;
  if not found then
    raise exception 'El movimiento pendiente ya no existe' using errcode = 'no_data_found';
  end if;
  if v_pendiente.estado = 'aceptado' then
    return v_pendiente.movimiento_id;  -- doble clic o reintento: ya quedó registrado
  end if;
  if v_pendiente.estado <> 'pendiente' then
    raise exception 'Este movimiento ya fue descartado' using errcode = 'check_violation';
  end if;

  select moneda into v_moneda from public.cuentas where id = p_cuenta_id and usuario_id = auth.uid();
  if v_moneda is null then
    raise exception 'Elige una cuenta válida' using errcode = 'check_violation';
  end if;

  insert into public.movimientos (usuario_id, tipo, direccion, cuenta_id, categoria_id, monto, moneda, fecha,
                                  descripcion, metodo_pago_id, referencia, observaciones, clave_idempotencia)
  values (auth.uid(), p_tipo::text::public.tipo_movimiento, case when p_tipo = 'ingreso' then 1 else -1 end,
          p_cuenta_id, p_categoria_id, p_monto, v_moneda, p_fecha,
          p_descripcion, p_metodo_pago_id, p_referencia, p_observaciones, p_pendiente_id)
  returning id into v_mov_id;

  update public.movimientos_pendientes
  set estado = 'aceptado', movimiento_id = v_mov_id, resuelto_en = now(),
      cuenta_id = p_cuenta_id, categoria_id = p_categoria_id
  where id = p_pendiente_id;

  return v_mov_id;
end $$;
