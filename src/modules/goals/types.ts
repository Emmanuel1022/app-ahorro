import type { GoalStatus, Priority } from "./progress";

export type GoalRow = {
  id: string;
  name: string;
  target: string;
  currency: string;
  targetDate: string | null;
  accountId: string | null;
  priority: Priority;
  status: GoalStatus;
  saved: string;
  description: string | null;
};

export type ContributionRow = {
  id: string;
  kind: "aporte" | "retiro";
  amount: string;
  date: string;
  note: string | null;
  status: "activo" | "anulado";
};
