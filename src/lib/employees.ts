import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addEmployee as addEmployeeFn,
  listEmployeeActivity,
  listEmployees,
  listRoles,
  removeEmployee as removeEmployeeFn,
  toggleEmployeePermission as toggleEmployeePermissionFn,
  updateEmployee as updateEmployeeFn,
} from "@/lib/employees.functions";
import type { Employee, Role } from "@/lib/employees.functions";

export type { Employee, Role };

const QUERY_KEY = ["employees"] as const;
const ROLES_QUERY_KEY = ["roles"] as const;

function useEmployeesMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: Parameters<F>[0]["data"]) =>
      fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

/**
 * The admin's employee roster and their dashboard-module permissions, read
 * from the real database (migrations/0004_rbac.sql, extended by
 * migrations/0009_roles_and_employee_accounts.sql with email/role/active) —
 * replaces the old `usePlatform().employees` Zustand/localStorage slice.
 */
export function useEmployeesData() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listEmployees(),
    staleTime: 10_000,
  });
  return {
    employees: query.data?.employees ?? [],
    isLoading: query.isLoading,
  };
}

/** The named roles (مدير عام / مشرف جودة / …) an employee can be assigned. */
export function useRolesData() {
  const query = useQuery({
    queryKey: ROLES_QUERY_KEY,
    queryFn: () => listRoles(),
    staleTime: 60_000,
  });
  return { roles: query.data?.roles ?? [], isLoading: query.isLoading };
}

/** One employee's recent actions from the shared audit log, by employee id. */
export function useEmployeeActivity(employeeId: string | null) {
  const query = useQuery({
    queryKey: ["employee-activity", employeeId],
    queryFn: () => listEmployeeActivity({ data: { employeeId: employeeId as string } }),
    enabled: Boolean(employeeId),
    staleTime: 10_000,
  });
  return { entries: query.data?.entries ?? [], isLoading: query.isLoading };
}

export function useAddEmployee() {
  const run = useEmployeesMutation(addEmployeeFn);
  return (employee: { name: string; role?: string; phone?: string; email?: string; roleId?: string; permissions?: string[] }) =>
    run(employee);
}

export function useUpdateEmployee() {
  const run = useEmployeesMutation(updateEmployeeFn);
  return (id: string, patch: { email?: string; phone?: string; roleId?: string | null; active?: boolean }) =>
    run({ id, patch });
}

export function useToggleEmployeePermission() {
  const run = useEmployeesMutation(toggleEmployeePermissionFn);
  return (id: string, moduleId: string) => run({ id, moduleId });
}

export function useRemoveEmployee() {
  const run = useEmployeesMutation(removeEmployeeFn);
  return (id: string) => run({ id });
}
