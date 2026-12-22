import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * This store is now PURELY client-side UI state: which admin module list to
 * show, and which employee's permission set to preview the dashboard as
 * ("owner" sees everything). Every business-data slice that used to live
 * here (campaigns, visits, inspections, ideas, projects, consultations,
 * departments, plans) has moved to the real database — see
 * migrations/0006_platform_tables.sql and the matching
 * campaigns/visits/inspections/ideas/projects/consultations/departments
 * `.functions.ts` + client-hook files, plus `plan` on `factory` itself.
 * Keeping ANY admin data only in `localStorage` is exactly the bug class
 * that cost the previously-approved factories and (until this change) every
 * real consultation request submitted from `/consult` — see
 * src/lib/factories.functions.ts and src/lib/orders.functions.ts for the
 * same fix done earlier for factories/orders.
 */
export const MODULES = [
  { id: "overview", label: "نظرة عامة", to: "/admin" },
  { id: "factories", label: "المصانع", to: "/factories" },
  { id: "orders", label: "الطلبات", to: "/admin/orders" },
  { id: "disputes", label: "النزاعات", to: "/admin/disputes" },
  { id: "employees", label: "الموظفون", to: "/admin/employees" },
  { id: "campaigns", label: "الحملات", to: "/admin/campaigns" },
  { id: "field", label: "التسويق الميداني", to: "/admin/field" },
  { id: "accounts", label: "الحسابات", to: "/admin/accounts" },
  { id: "quality", label: "الجودة", to: "/admin/quality" },
  { id: "products", label: "تطوير المنتجات", to: "/admin/products" },
  { id: "projects", label: "المشروعات", to: "/admin/projects" },
  { id: "consultations", label: "الاستشارات", to: "/admin/consultations" },
  { id: "departments", label: "الأقسام", to: "/admin/departments" },
] as const;

export type ModuleId = (typeof MODULES)[number]["id"];

type PlatformState = {
  activeEmployeeId: string;
  setActiveEmployee: (id: string) => void;
};

export const usePlatform = create<PlatformState>()(
  persist(
    (set) => ({
      activeEmployeeId: "owner",
      setActiveEmployee: (id) => set({ activeEmployeeId: id }),
    }),
    { name: "san3fimasr-platform", skipHydration: true },
  ),
);

export function canAccess(
  employees: { id: string; permissions: readonly string[] }[],
  activeEmployeeId: string,
  moduleId: string,
) {
  if (activeEmployeeId === "owner") return true;
  const employee = employees.find((item) => item.id === activeEmployeeId);
  return employee?.permissions.includes(moduleId as ModuleId) ?? false;
}
