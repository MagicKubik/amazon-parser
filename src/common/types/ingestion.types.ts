export type IngestionRunStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export interface ReviewWriteCounters {
  found: number;
  inserted: number;
  updated: number;
  unchanged: number;
  latestReviewedAt: Date | null;
}

export interface ImportProductSnapshotsResult extends ReviewWriteCounters {
  runId: string;
  externalProductId: string;
  status: IngestionRunStatus;
  productSnapshotPath: string;
  reviewSnapshotPaths: string[];
}
