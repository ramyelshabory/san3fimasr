import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addProject as addProjectFn, listProjects, setProjectStage as setProjectStageFn } from "@/lib/projects.functions";
import type { Project, ProjectStage } from "@/lib/projects.functions";

export type { Project, ProjectStage };

const QUERY_KEY = ["projects"] as const;

export function projectStageLabel(stage: ProjectStage) {
  if (stage === "study") return "دراسة";
  if (stage === "contract") return "تعاقد";
  if (stage === "production") return "تنفيذ";
  return "تسليم";
}

/** Real-database read, admin-only. Replaces `usePlatform.projects`. */
export function useProjectsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listProjects(), staleTime: 10_000 });
  return { projects: query.data?.projects ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useProjectsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddProject() {
  const run = useProjectsMutation(addProjectFn);
  return (project: Omit<Project, "id" | "stage">) => run(project);
}

export function useSetProjectStage() {
  const run = useProjectsMutation(setProjectStageFn);
  return (id: string, stage: ProjectStage) => run({ id, stage });
}
