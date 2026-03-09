import { Global, Module } from '@nestjs/common';

import {
  PG_PRISMA_READ,
  PG_PRISMA_WRITE,
} from '@/common/constants/prisma-tokens';
import { PrismaClient } from './generated/client';

let client: PrismaClient | null = null;

/**
 * Creates configured Prisma client instance for PostgreSQL access.
 * Enables query logging when corresponding environment flag is set.
 * @param url {string} PostgreSQL connection string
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
      console.log(`[PG] ${event.query} ${event.params}`);
    });
  }

  return prismaClient;
}

/**
 * Returns singleton PostgreSQL Prisma client instance.
 * Lazily initializes client on first access.
 * @returns {PrismaClient} Shared PostgreSQL Prisma client
 */
function getClient(): PrismaClient {
  if (!client) {
    const url = process.env.POSTGRES_URL ?? process.env.DATABASE_URL ?? '';
    client = createClient(url);
  }

  return client;
}

@Global()
@Module({
  providers: [
    {
      provide: PG_PRISMA_WRITE,
      useFactory: () => getClient(),
    },
    {
      provide: PG_PRISMA_READ,
      useFactory: () => getClient(),
    },
  ],
  exports: [PG_PRISMA_WRITE, PG_PRISMA_READ],
})
export class PostgresPrismaModule {}
