import { Redis } from 'ioredis';
import { env } from './env.js';
import logger from '../utils/logger.js';

// Enable TLS automatically when the URL uses the rediss:// scheme (AWS ElastiCache / Valkey Serverless)
const isTLS = env.REDIS_URL.startsWith('rediss://');

const redisClient = new Redis(env.REDIS_URL, {
  // Don't connect on instantiation — avoids startup crash if Redis is down
  lazyConnect: true,
  // Skip the ready check so a slow/unreachable Redis doesn't block the event loop
  enableReadyCheck: false,
  // One retry per command max — keeps fail-open latency low before throwing
  maxRetriesPerRequest: 1,
  // Required for AWS ElastiCache / Valkey Serverless with in-transit encryption
  ...(isTLS && { tls: {} }),
});

redisClient.on('connect', () => logger.info('[Redis] Connected to Valkey/ElastiCache'));
redisClient.on('error', (err: Error) =>
  logger.warn('[Redis] Connection error (non-fatal, falling through to DB):', err.message)
);

export default redisClient;
