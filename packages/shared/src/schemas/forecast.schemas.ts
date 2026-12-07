import { z } from "zod";

export const ForecastHorizonSchema = z.union([
  z.literal(1),
  z.literal(3),
  z.literal(10),
  z.literal(20),
  z.literal(30),
]);
export type ForecastHorizon = z.infer<typeof ForecastHorizonSchema>;

export const ForecastQuerySchema = z.object({
  horizonYears: z.coerce.number().pipe(ForecastHorizonSchema),
});
const NetWorthPointSchema = z.object({
  year: z.number().int(),
  nominal: z.number(),
  real: z.number(),
});
export type NetWorthPoint = z.infer<typeof NetWorthPointSchema>;

const SurplusPointSchema = z.object({
  year: z.number().int(),
  cumulative: z.number(),
});
export type SurplusPoint = z.infer<typeof SurplusPointSchema>;

const AccountBalancePointSchema = z.object({
  year: z.number().int(),
  balance: z.number(),
});
export type AccountBalancePoint = z.infer<typeof AccountBalancePointSchema>;

const RetirementPointSchema = z.object({
  year: z.number().int(),
  pension: z.number(),
  savings: z.number(),
  stocksAndShares: z.number(),
});
const RetirementMemberProjectionSchema = z.object({
  memberId: z.string(),
  memberName: z.string(),
  retirementYear: z.number().int().nullable(),
  series: z.array(RetirementPointSchema),
});
export type RetirementMemberProjection = z.infer<typeof RetirementMemberProjectionSchema>;

const MonthlyContributionsByScopeSchema = z.object({
  netWorth: z.number(),
  retirement: z.number(),
  savings: z.number(),
  stocksAndShares: z.number(),
});
export const ForecastProjectionSchema = z.object({
  netWorth: z.array(NetWorthPointSchema),
  surplus: z.array(SurplusPointSchema),
  savings: z.array(AccountBalancePointSchema),
  stocksAndShares: z.array(AccountBalancePointSchema),
  retirement: z.array(RetirementMemberProjectionSchema),
  monthlyContributionsByScope: MonthlyContributionsByScopeSchema,
});
export type ForecastProjection = z.infer<typeof ForecastProjectionSchema>;
