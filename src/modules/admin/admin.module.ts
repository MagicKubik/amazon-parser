import { Module } from '@nestjs/common';

import { FilesystemModule } from '../../infrastructure/filesystem/filesystem.module';
import { AppLogger } from '../../infrastructure/logging/app-logger.service';
import { CatalogModule } from '../catalog/catalog.module';
import { ParserModule } from '../parser/parser.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AdminController } from './controllers/admin.controller';
import { AdminService } from './services/admin.service';

@Module({
  imports: [FilesystemModule, CatalogModule, ParserModule, ReviewsModule],
  controllers: [AdminController],
  providers: [AppLogger, AdminService],
})
export class AdminModule {}
