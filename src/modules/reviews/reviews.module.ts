import { Module } from '@nestjs/common';

import { MongoPrismaModule } from '../../infrastructure/persistence/mongo/mongo-prisma.module';
import { ReviewDocumentRepository } from './repositories/review-document.repository';

@Module({
  imports: [MongoPrismaModule],
  providers: [ReviewDocumentRepository],
  exports: [ReviewDocumentRepository],
})
export class ReviewsModule {}
