import { config } from 'dotenv';
import * as path from 'node:path';

config({
  path: path.join(__dirname, '..', '.env.test'),
  override: true,
  quiet: true,
});

if (!process.env.DATABASE_URL?.includes('test')) {
  throw new Error(
    'DATABASE_URL має вказувати на тестову БД (backend/.env.test)',
  );
}
