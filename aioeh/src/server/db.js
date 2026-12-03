// @ts-check
import mongoose from 'mongoose';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import dns from 'dns';
dns.setServers(['1.1.1.1', '8.8.8.8']);

mongoose.set('strictQuery', true);
// Query inputs are always coerced/validated (Zod, String()) before reaching filters — no raw request objects in queries.

export async function connectDb(uri = config.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}
export const disconnectDb = () => mongoose.disconnect();

/** Connect once per process; concurrent callers share the same attempt (route handlers, server components, start-up). */
export function ensureDb() {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose.connection);
  globalThis.__aioehDb ||= connectDb().catch((e) => { globalThis.__aioehDb = null; throw e; });
  return globalThis.__aioehDb;
}
