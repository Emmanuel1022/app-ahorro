import "server-only";
import { DEFAULT_TIME_ZONE } from "@/lib/dates";
import type { createClient } from "./server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Zona horaria del perfil del usuario (Costa Rica si aún no hay perfil). */
export async function timeZoneOf(supabase: Supabase): Promise<string> {
  const { data } = await supabase.from("perfiles").select("zona_horaria").limit(1);
  return (data?.[0] as { zona_horaria: string } | undefined)?.zona_horaria ?? DEFAULT_TIME_ZONE;
}
