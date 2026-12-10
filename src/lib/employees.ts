import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addEmployee as addEmployeeFn,
  listEmployees,
  removeEmployee as removeEmployeeFn,
  toggleEmployeePermission as toggleEmployeePermissionFn,
} from "@/lib/employees.functions";
import type { Employee } from "@/lib/employees.functions";

export type { Employee };

const QUERY_KEY = ["employees"] as const;

/**
 * The admin's employee roster and their dashboard-module permissions, read
 * from the real database (migrations/0004_rbac.sql) — replaces the old
 * `usePlatform().employees` Zustand/localStorage slice.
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

export function useAddEmployee() {
  const run = useEmployeesMutation(addEmployeeFn);
  return (employee: { name: string; role?: string; phone?: string; permissions?: string[] }) =>
    run(employee);
}

export function useToggleEmployeePermission() {
  const run = useEmployeesMutation(toggleEmployeePermissionFn);
  return (id: string, moduleId: string) => run({ id, moduleId });
}

export function useRemoveEmployee() {
  const run = useEmployeesMutation(removeEmployeeFn);
  return (id: string) => run({ id });
}
