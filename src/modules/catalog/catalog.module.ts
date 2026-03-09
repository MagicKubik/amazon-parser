import { Module } from '@nestjs/common';

import { PostgresPrismaModule } from '../../infrastructure/persistence/postgres/postgres-prisma.module';
import { CatalogMetadataRepository } from './repositories/catalog-metadata.repository';
import { IngestionRunRepository } from './repositories/ingestion-run.repository';

@Module({
  imports: [PostgresPrismaModule],
  providers: [CatalogMetadataRepository, IngestionRunRepository],
  exports: [CatalogMetadataRepository, IngestionRunRepository],
})
export class CatalogModule {}
