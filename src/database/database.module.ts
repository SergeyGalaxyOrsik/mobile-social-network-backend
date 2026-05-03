import { Module, Global } from '@nestjs/common';
import { Pool } from 'pg';
import { PostgresRoutinesRepository } from './postgres-routines.repository';

@Global()
@Module({
  providers: [
    {
      provide: 'PG_POOL',
      useFactory: () => {
        return new Pool({
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT),
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_NAME,
          max: 10,
          idleTimeoutMillis: 30000,
        });
      },
    },
    PostgresRoutinesRepository,
  ],
  exports: ['PG_POOL', PostgresRoutinesRepository],
})
export class DatabaseModule {}
