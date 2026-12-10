import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDepartment as addDepartmentFn, listDepartments } from "@/lib/departments.functions";
import type { Department } from "@/lib/departments.functions";

export type { Department };

const QUERY_KEY = ["departments"] as const;

/** Real-database read, admin-only. Replaces `usePlatform.departments`. */
export function useDepartmentsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listDepartments(), staleTime: 10_000 });
  return { departments: query.data?.departments ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useDepartmentsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddDepartment() {
  const run = useDepartmentsMutation(addDepartmentFn);
  return (department: Omit<Department, "id">) => run(department);
}
