/** Fila de `bancos` tal como se lee de la base. */
export type BankRow = {
  id: string;
  nombre: string;
  color: string | null;
  descripcion: string | null;
  activo: boolean;
};
