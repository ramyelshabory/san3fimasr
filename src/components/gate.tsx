import type { ReactNode } from "react";
import { useEmployeesData } from "@/lib/employees";
import { canAccess, usePlatform, type ModuleId } from "@/lib/platform";
import { useAdminAccess } from "@/lib/use-role";

export function Gate({ moduleId, children }: { moduleId: ModuleId; children: ReactNode }) {
  const { employees } = useEmployeesData();
  const active = usePlatform((state) => state.activeEmployeeId);
  const access = useAdminAccess();
  // The owner keeps today's exact behavior: full access, with the
  // "تعمل بصلاحية" dropdown free to preview any employee's view. A real
  // team member signed in with their own linked account (migrations/
  // 0009_roles_and_employee_accounts.sql) is checked against their ACTUAL
  // role permissions instead — not the preview roster — matching exactly
  // what `requirePermission` enforces server-side for every data call this
  // page makes, so what's hidden here is never more than what would 403
  // anyway.
  const allowed =
    access.status === "employee"
      ? Boolean(access.access.permissions[moduleId]?.includes("view"))
      : canAccess(employees, active, moduleId);
  if (!allowed) {
    return (
      <div className="rounded-card border border-line bg-surface p-8 text-center">
        <h1 className="text-xl font-bold">خارج الصلاحية</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          الحساب الحالي لا يملك صلاحية هذا القسم. غيّر «تعمل بصلاحية» من أسفل القائمة.
        </p>
      </div>
    );
  }
  return children;
}
