import { Body, Controller, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ImportProductDto } from '../dto/import-product.dto';
import { ImportResultDto } from '../dto/import-result.dto';
import { ImportSnapshotsDto } from '../dto/import-snapshots.dto';
import { AdminService } from '../services/admin.service';

@ApiTags('admin-write')
@Controller('admin/import')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * Import product and its review snapshots by ASIN.
   * Triggers ingestion pipeline using locally stored HTML snapshots.
   * @param body {ImportProductDto} Request payload containing product ASIN
   * @returns {Promise<ImportResultDto>} Result of import operation
   */
  @Post('product')
  @ApiOperation({
    summary: 'Import product and review snapshots by ASIN.',
  })
  @ApiOkResponse({ type: ImportResultDto })
  async importByProduct(@Body() body: ImportProductDto) {
    return this.adminService.importByAsin(body.externalProductId);
  }

  /**
   * Import product and review snapshots by explicit file paths.
   * Bypasses ASIN-based discovery and uses provided snapshot locations.
   * @param body {ImportSnapshotsDto} Request payload containing snapshot paths
   * @returns {Promise<ImportResultDto>} Result of import operation
   */
  @Post('snapshots')
  @ApiOperation({
    summary:
      'Import product and review snapshots by explicit filesystem paths.',
  })
  @ApiOkResponse({ type: ImportResultDto })
  async importBySnapshotPaths(@Body() body: ImportSnapshotsDto) {
    return this.adminService.importBySnapshotPaths(body);
  }
}
