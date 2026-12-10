import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addCampaign as addCampaignFn, listCampaigns, setCampaignStatus as setCampaignStatusFn } from "@/lib/campaigns.functions";
import type { Campaign, CampaignStatus } from "@/lib/campaigns.functions";

export type { Campaign, CampaignStatus };

const QUERY_KEY = ["campaigns"] as const;

export function campaignStatusLabel(status: CampaignStatus) {
  if (status === "planned") return "مخططة";
  if (status === "running") return "جارية";
  return "منتهية";
}

/** Real-database read, admin-only. Replaces `usePlatform.campaigns`. */
export function useCampaignsData() {
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: () => listCampaigns(), staleTime: 10_000 });
  return { campaigns: query.data?.campaigns ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useCampaignsMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddCampaign() {
  const run = useCampaignsMutation(addCampaignFn);
  return (campaign: Omit<Campaign, "id" | "status">) => run(campaign);
}

export function useSetCampaignStatus() {
  const run = useCampaignsMutation(setCampaignStatusFn);
  return (id: string, status: CampaignStatus) => run({ id, status });
}
