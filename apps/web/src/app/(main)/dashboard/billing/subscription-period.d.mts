export type SubscriptionPeriodProgress = {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  percentElapsed: number;
  started: boolean;
  ended: boolean;
};

export function subscriptionPeriodProgress(input: {
  startsAt: string;
  endsAt: string;
  now: string | number;
}): SubscriptionPeriodProgress | null;
