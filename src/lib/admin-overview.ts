import { useQuery } from "@tanstack/react-query";
import { getOverviewCounts } from "@/lib/admin-overview.functions";
import type { OverviewCounts } from "@/lib/admin-overview.functions";

export type { OverviewCounts };

/** The six dashboard counts that used to be six separate full-table
 * fetches — see admin-overview.functions.ts for why this is one call. */
export function useOverviewCounts() {
  const query = useQuery({
    queryKey: ["admin-overview-counts"],
    queryFn: () => getOverviewCounts(),
    staleTime: 10_000,
  });
  return { counts: query.data, isLoading: query.isLoading };
}
