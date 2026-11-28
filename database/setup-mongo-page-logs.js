/**
 * Non-destructive MongoDB setup & index script for Route & Page Logs + Redirects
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
  const { RouteErrorLog, RouteRedirect } = await import(pathToFileURL(path.join(cwd, 'lib/models.js')).href);

  await connectMongo();
  await Promise.all([RouteErrorLog.createIndexes(), RouteRedirect.createIndexes()]);

  const [errIndexes, redirIndexes, totalLogs, totalRedirects] = await Promise.all([
    RouteErrorLog.collection.indexes(),
    RouteRedirect.collection.indexes(),
    RouteErrorLog.countDocuments({}),
    RouteRedirect.countDocuments({}),
  ]);

  console.log(
    JSON.stringify(
      {
        success: true,
        routeErrorLogs: {
          collection: 'route_error_logs',
          indexesCount: errIndexes.length,
          indexNames: errIndexes.map((i) => i.name),
          totalLogs,
        },
        routeRedirects: {
          collection: 'route_redirects',
          indexesCount: redirIndexes.length,
          indexNames: redirIndexes.map((i) => i.name),
          totalRedirects,
        },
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
