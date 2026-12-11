import { execSync } from 'node:child_process';
import './load-env';

export default function globalSetup() {
  execSync('npx prisma migrate deploy --config prisma7.config.ts', {
    stdio: 'pipe',
  });
}
