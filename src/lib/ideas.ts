import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addIdea as addIdeaFn, listIdeas } from "@/lib/ideas.functions";
import type { Idea } from "@/lib/ideas.functions";

export type { Idea };

const QUERY_KEY = ["ideas"] as const;

/** Real-database read, admin-only. Replaces `usePlatform.ideas`. */
export function useIdeasData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listIdeas(), staleTime: 10_000 });
  return { ideas: query.data?.ideas ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useIdeasMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddIdea() {
  const run = useIdeasMutation(addIdeaFn);
  return (idea: Omit<Idea, "id">) => run(idea);
}
