// Shared test harness: throwaway MongoDB (mongodb-memory-server) seeded with the real migrated content.
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
export async function startStack() {
  mongod = await MongoMemoryServer.create({ binary: { version: '8.0.12' } });
  const { connectDb } = await import('../../src/server/db.js');
  await connectDb(mongod.getUri('aioeh_test'));
  const { seed } = await import('../../src/server/seed.js');
  process.env.ADMIN_EMAIL = 'super@test.local';
  process.env.ADMIN_PASSWORD = 'Sup3r-Secret-Pass!';
  await seed({ quiet: true });
  const { createApp } = await import('../../src/server/app.js');
  return { app: createApp().node, M: await import('../../src/server/models/index.js') };
}
export async function stopStack() {
  const { disconnectDb } = await import('../../src/server/db.js');
  await disconnectDb();
  await mongod?.stop();
}
