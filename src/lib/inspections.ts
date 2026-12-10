import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addInspection as addInspectionFn,
  listInspections,
  setInspectionResult as setInspectionResultFn,
} from "@/lib/inspections.functions";
import type { Inspection, InspectionResult } from "@/lib/inspections.functions";

export type { Inspection, InspectionResult };

const QUERY_KEY = ["inspections"] as const;

/** Real-database read, admin-only. Replaces `usePlatform.inspections`. */
export function useInspectionsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listInspections(), staleTime: 10_000 });
  return { inspections: query.data?.inspections ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useInspectionsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddInspection() {
  const run = useInspectionsMutation(addInspectionFn);
  return (inspection: Omit<Inspection, "id" | "result"> & { result?: InspectionResult }) => run(inspection);
}

export function useSetInspectionResult() {
  const run = useInspectionsMutation(setInspectionResultFn);
  return (id: string, result: InspectionResult) => run({ id, result });
}
