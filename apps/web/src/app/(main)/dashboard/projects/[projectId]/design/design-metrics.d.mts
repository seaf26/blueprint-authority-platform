export type MetricDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";

export type DesignMetricCounts = {
  drawings: number;
  approved: number;
  inReview: number;
  awaitingCeo: number;
  needsResubmission: number;
  inProgress: number;
  openComments: number;
  openMajorComments: number;
  decidedReviews: number;
  approvedPercent: number | null;
  averageReviewDays: number | null;
  lastSubmissionAt: string | null;
};

export type DesignMetrics = {
  projectId: string;
  totals: DesignMetricCounts & { disciplines: number };
  disciplines: (DesignMetricCounts & { discipline: MetricDiscipline })[];
};

export declare const METRIC_DISCIPLINES: readonly MetricDiscipline[];
export declare function parseDesignMetrics(value: unknown): DesignMetrics | null;
export declare function reviewDuration(
  days: number | null,
): { unit: "days" | "hours" | "under-hour"; value: number } | null;
export declare function metricsCoverage(metrics: DesignMetrics): "all" | "some";

export type CombinedDesignMetrics = {
  projects: number;
  partial: boolean;
  drawings: number;
  approved: number;
  inReview: number;
  awaitingCeo: number;
  needsResubmission: number;
  openComments: number;
  decidedReviews: number;
  approvedPercent: number | null;
  averageReviewDays: number | null;
};

export declare function combineDesignMetrics(list: DesignMetrics[]): CombinedDesignMetrics | null;
