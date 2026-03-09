import { ApiProperty } from '@nestjs/swagger';

export class ImportResultDto {
  @ApiProperty()
  runId!: string;

  @ApiProperty()
  externalProductId!: string;

  @ApiProperty({ enum: ['COMPLETED'] })
  status!: 'COMPLETED';

  @ApiProperty()
  productSnapshotPath!: string;

  @ApiProperty({ type: [String] })
  reviewSnapshotPaths!: string[];

  @ApiProperty()
  found!: number;

  @ApiProperty()
  inserted!: number;

  @ApiProperty()
  updated!: number;

  @ApiProperty()
  unchanged!: number;
}
