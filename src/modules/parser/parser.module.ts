import { Module } from '@nestjs/common';

import { HashingService } from '../../infrastructure/hashing/hashing.service';
import { NormalizationService } from '../../infrastructure/normalization/normalization.service';
import { ProductPageParserService } from './services/product-page-parser.service';
import { ReviewPageParserService } from './services/review-page-parser.service';

@Module({
  providers: [
    HashingService,
    NormalizationService,
    ProductPageParserService,
    ReviewPageParserService,
  ],
  exports: [ProductPageParserService, ReviewPageParserService],
})
export class ParserModule {}
