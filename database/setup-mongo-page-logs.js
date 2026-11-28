/**
 * Non-destructive MongoDB setup & index script for Route & Page Logs (Phase 1 & 3)
 *
 * Usage:
 *   node database/setup-mongo-page-logs.js
 *
 * Review:
 *   - Creates indexes on `route_error_logs` only (zero drops, zero deletes, zero schema rewrites).
 *   - Safe and idempotent to re-run multiple times.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

async function main() {
  const cwd = process.cwd();
  loadEnvFile(path.join(cwd, '.env.local'));

  const { default: connectMongo } = await import(pathToFileURL(path.join(cwd, 'lib/mongodb.js')).href);
  const { RouteErrorLog } = await import(pathToFileURL(path.join(cwd, 'lib/models.js')).href);

  await connectMongo();
  await RouteErrorLog.createIndexes();

  const indexes = await RouteErrorLog.collection.indexes();
  const totalLogs = await RouteErrorLog.countDocuments({});

  console.log(
    JSON.stringify(
      {
        success: true,
        collection: 'route_error_logs',
        indexesCount: indexes.length,
        indexNames: indexes.map((i) => i.name),
        totalLogs,
      },
      null,
      2
    )
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('SETUP_PAGE_LOGS_ERROR:', err);
  process.exit(1);
});
