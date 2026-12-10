import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createConsultation as createConsultationFn,
  listConsultations,
  setConsultationStatus as setConsultationStatusFn,
} from "@/lib/consultations.functions";
import type { Consultation, ConsultStatus } from "@/lib/consultations.functions";

export type { Consultation, ConsultStatus };

const QUERY_KEY = ["consultations"] as const;

export function consultStatusLabel(status: ConsultStatus) {
  if (status === "new") return "جديد";
  if (status === "in_progress") return "جاري";
  return "تم التوجيه";
}

/**
 * Real-database read of every consultation request, admin-only. Replaces
 * `usePlatform.consultations` — which never let a real request submitted
 * from the public `/consult` page reach the admin team at all.
 */
export function useConsultationsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listConsultations(), staleTime: 10_000 });
  return { consultations: query.data?.consultations ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useConsultationsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

/** Public submission — no session required, matching the existing `/consult` form. */
export function useCreateConsultation() {
  const run = useConsultationsMutation(createConsultationFn);
  return (consultation: Omit<Consultation, "id" | "status">) => run(consultation);
}

export function useSetConsultationStatus() {
  const run = useConsultationsMutation(setConsultationStatusFn);
  return (id: string, status: ConsultStatus) => run({ id, status });
}
