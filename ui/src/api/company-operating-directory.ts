import type { CompanyOperatingDirectory } from "@paperclipai/shared";
import { api } from "./client";

export const companyOperatingDirectoryApi = {
  get: (companyId: string) =>
    api.get<CompanyOperatingDirectory>(
      `/companies/${companyId}/operating-directory`,
    ),
};
