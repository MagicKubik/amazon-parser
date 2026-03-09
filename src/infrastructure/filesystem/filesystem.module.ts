import { Module } from '@nestjs/common';

import { HashingService } from '../hashing/hashing.service';
import { LocalSnapshotSourceService } from './local-snapshot-source.service';

@Module({
  providers: [HashingService, LocalSnapshotSourceService],
  exports: [LocalSnapshotSourceService],
})
export class FilesystemModule {}
