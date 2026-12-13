import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { refreshHouseholdContext } from "@/lib/householdContext";
import { todayISO } from "@/utils/dates";

const safeName = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "household";

export function useExportHousehold() {
  return useMutation({
    mutationFn: () => api("GET /api/households/export"),
    onSuccess: (data) => {
      const envelope = data as { household?: { name?: string } } | null;
      const name = envelope?.household?.name ?? "household";
      const date = todayISO();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `finplan-export-${safeName(name)}-${date}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },
    meta: { errorMessage: "Failed to export household" },
  });
}

export function useImportHousehold() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ data, mode }: { data: unknown; mode: "overwrite" | "create_new" }) =>
      api("POST /api/households/import", { query: { mode }, body: data }),
    // Re-read the user and drop all cached data that predates the import.
    onSuccess: () => refreshHouseholdContext(queryClient),
    meta: { errorMessage: "Failed to import household" },
  });
}

export function useValidateImport() {
  return useMutation({
    mutationFn: (body: unknown) => api("POST /api/households/validate-import", { body }),
    meta: { errorMessage: "Import data is invalid" },
  });
}
