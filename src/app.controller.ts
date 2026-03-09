import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller()
export class AppController {
  /**
   * Returns service health information for quick availability checks.
   * Exposes minimal static payload used by monitoring and smoke tests.
   * @returns {{status: string; service: string; sourceType: string}} Health status response
   */
  @Get('health')
  @ApiOkResponse({
    schema: {
      example: {
        status: 'ok',
        service: 'amazon-parser-demo',
        sourceType: 'snapshot',
      },
    },
  })
  health() {
    return {
      status: 'ok',
      service: 'amazon-parser-demo',
      sourceType: 'snapshot',
    };
  }
}
