import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_CODES = new Set(['57P01', '57P02', '57P03', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT', '08006', '08003']);

export function isTransientDbDisconnect(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err && typeof err.code === 'string' ? err.code : '';
  const message = 'message' in err && typeof err.message === 'string' ? err.message : '';
  return (
    TRANSIENT_PG_CODES.has(code) ||
    message.includes('Connection terminated unexpectedly') ||
    message.includes('Connection terminated due to connection timeout') ||
    message.includes('server closed the connection unexpectedly')
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      min: 0,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 5000,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL Developer edition scales to zero and closes idle TCP sockets;
      // pg.Pool automatically discards the dead client and reconnects on the next query.
      if (isTransientDbDisconnect(err)) {
        console.warn(`Idle SQL pool connection closed (${err.message}); pool will reconnect on next query.`);
        return;
      }
      console.error(`Unexpected SQL pool error: ${err.message}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export { pool };
export const db = drizzle(pool, { schema });
