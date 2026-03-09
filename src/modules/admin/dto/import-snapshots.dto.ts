import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, Matches } from 'class-validator';

export class ImportSnapshotsDto {
  @ApiProperty({
    example: 'snapshots/products/B0BS1QCFHX.html',
    description: 'Path to the product snapshot HTML file.',
  })
  @IsString()
  productSnapshotPath!: string;

  @ApiPropertyOptional({
    example: ['snapshots/reviews/B0BS1QCFHX-page-1.html'],
    description: 'Optional list of review snapshot HTML files.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  reviewSnapshotPaths?: string[];

  @ApiPropertyOptional({
    example: 'B0BS1QCFHX',
    description:
      'Optional ASIN override when the snapshot filename does not expose it clearly.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9]{10}$/i)
  externalProductId?: string;
}
