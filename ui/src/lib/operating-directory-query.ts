import { queryOptions } from "@tanstack/react-query";
import { companyOperatingDirectoryApi } from "@/api/company-operating-directory";

export function operatingDirectoryQuery(companyId: string | null | undefined) {
  return queryOptions({
    queryKey: ["company-operating-directory", companyId],
    queryFn: () => companyOperatingDirectoryApi.get(companyId!),
    enabled: !!companyId,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function isOperatingSummaryFresh(capturedAt: string, now = Date.now()) {
  const captured = Date.parse(capturedAt);
  return Number.isFinite(captured) && captured <= now + 60_000 && now - captured < 45 * 60_000;
}
