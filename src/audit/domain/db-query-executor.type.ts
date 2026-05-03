import type { Pool } from 'pg';

/** Minimal DB surface for transactional audit writes. */
export type DbQueryExecutor = Pick<Pool, 'query'>;
