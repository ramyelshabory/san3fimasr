import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addVisit as addVisitFn, listVisits } from "@/lib/visits.functions";
import type { Visit } from "@/lib/visits.functions";

export type { Visit };

const QUERY_KEY = ["visits"] as const;

/** Real-database read, admin-only. Replaces `usePlatform.visits`. */
export function useVisitsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listVisits(), staleTime: 10_000 });
  return { visits: query.data?.visits ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useVisitsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddVisit() {
  const run = useVisitsMutation(addVisitFn);
  return (visit: Omit<Visit, "id">) => run(visit);
}
