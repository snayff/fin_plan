import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { forecastService } from "@/services/forecast.service";
import type { ForecastHorizon } from "@finplan/shared";
import { queryKeys } from "./queryKeys";

export function useForecast(horizonYears: ForecastHorizon) {
  return useQuery({
    queryKey: queryKeys.forecast.projections(horizonYears),
    queryFn: () => forecastService.getProjections(horizonYears),
    // Switching horizon keeps the current chart on screen until the new
    // projection arrives, rather than flashing a skeleton.
    placeholderData: keepPreviousData,
  });
}
