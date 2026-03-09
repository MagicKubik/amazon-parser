import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class ImportProductDto {
  @ApiProperty({
    example: 'B0BS1QCFHX',
    description: 'Amazon ASIN used as the cross-db external_product_id.',
  })
  @IsString()
  @Matches(/^[A-Z0-9]{10}$/i)
  externalProductId!: string;
}
