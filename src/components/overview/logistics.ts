interface LogisticsJob {
  status: string;
  pickup_requested: boolean;
  delivery_requested: boolean;
}

/** Labels for the pickup/delivery request, until the car has left the workshop. */
export function logisticsLabels(job: LogisticsJob): string[] {
  if (job.status === "handed_over" || job.status === "cancelled") return [];
  return [
    ...(job.pickup_requested ? ["Minta dijemput"] : []),
    ...(job.delivery_requested ? ["Minta diantar"] : []),
  ];
}
