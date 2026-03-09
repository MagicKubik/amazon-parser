import { Test, TestingModule } from '@nestjs/testing';

import { AppController } from './app.controller';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return health payload', () => {
    expect(appController.health()).toEqual({
      status: 'ok',
      service: 'amazon-parser-demo',
      sourceType: 'snapshot',
    });
  });
});
