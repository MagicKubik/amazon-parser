import { Global, Module } from '@nestjs/common';

import {
  MONGO_PRISMA_READ,
  MONGO_PRISMA_WRITE,
} from '../../../common/constants/prisma-tokens';
import { PrismaClient } from './generated/client';

let client: PrismaClient | null = null;

/**
 * Creates configured Prisma client instance for MongoDB access.
 * Enables query logging when corresponding environment flag is set.
 * @param url {string} MongoDB connection string
 * @returns {PrismaClient} Configured Prisma client
 */
function createClient(url: string): PrismaClient {
  const isQueryLoggingEnabled = process.env.PRISMA_QUERY_LOG === 'true';
  const prismaClient = new PrismaClient({
    datasources: {
      db: {
        url,
      },
    },
    errorFormat: 'pretty',
    log: isQueryLoggingEnabled ? [{ emit: 'event', level: 'query' }] : [],
  });

  if (isQueryLoggingEnabled) {
    prismaClient.$on('query', (event) => {
      console.log(`[MONGO] ${event.query} ${event.params}`);
    });
  }

  return prismaClient;
}

/**
 * Returns singleton MongoDB Prisma client instance.
 * Lazily initializes client on first access.
 * @returns {PrismaClient} Shared MongoDB Prisma client
 */
function getClient(): PrismaClient {
  if (!client) {
    client = createClient(process.env.MONGO_URL ?? '');
  }

  return client;
}

@Global()
@Module({
  providers: [
    {
      provide: MONGO_PRISMA_WRITE,
      useFactory: () => getClient(),
    },
    {
      provide: MONGO_PRISMA_READ,
      useFactory: () => getClient(),
    },
  ],
  exports: [MONGO_PRISMA_WRITE, MONGO_PRISMA_READ],
})
export class MongoPrismaModule {}
