export interface SnapshotDescriptor {
  path: string;
  checksum: string;
  capturedAt: Date;
}

export interface LoadedSnapshot {
  descriptor: SnapshotDescriptor;
  html: string;
}

export interface SnapshotImportSource {
  externalProductId: string | null;
  productSnapshot: LoadedSnapshot;
  reviewSnapshots: LoadedSnapshot[];
}
