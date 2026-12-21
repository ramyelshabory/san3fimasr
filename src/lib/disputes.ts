import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listDisputes,
  openDispute as openDisputeFn,
  resolveDispute as resolveDisputeFn,
  trackOrder as trackOrderFn,
} from "@/lib/disputes.functions";
import type { Dispute, DisputeStatus } from "@/lib/disputes.functions";

export type { Dispute, DisputeStatus };

export function disputeStatusLabel(status: DisputeStatus) {
  return { open: "مفتوح", resolved: "محلول", rejected: "مرفوض" }[status];
}

const QUERY_KEY = ["disputes"] as const;

/** Admin: every dispute. Server re-checks `disputes`/`view` regardless. */
export function useDisputesData() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listDisputes(),
    staleTime: 10_000,
  });
  return { disputes: query.data?.disputes ?? [], isLoading: query.isLoading };
}

export function useResolveDispute() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: {
      id: string;
      outcome: "resolved" | "rejected";
      resolutionNote: string;
      nextOrderStatus: "reviewing" | "in_production" | "shipped" | "completed" | "cancelled" | "declined";
    }) => resolveDisputeFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
  return mutation.mutateAsync;
}

/** Public: a buyer tracks their own order by id + phone. No session. */
export function useTrackOrder() {
  const mutation = useMutation({
    mutationFn: (input: { orderId: string; phone: string }) => trackOrderFn({ data: input }),
  });
  return mutation;
}

/** Public: a buyer opens a dispute on their own order by id + phone. */
export function useOpenDispute() {
  const mutation = useMutation({
    mutationFn: (input: { orderId: string; phone: string; reason: string }) =>
      openDisputeFn({ data: input }),
  });
  return mutation;
}
