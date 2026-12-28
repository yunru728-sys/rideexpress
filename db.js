import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sqlite3 from 'sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isAzureApp = Boolean(process.env.WEBSITE_SITE_NAME);
const dbDirectory = isAzureApp
  ? process.env.WEBSITE_DATA_DIR || '/home/data'
  : '.';
const dbPath = path.join(dbDirectory, 'data.db');
const bundledDbPath = path.join(__dirname, 'data.db');
const bundledDataMigration = 'sync_oil_prices_from_bundle_2026_12_29';

fs.mkdirSync(dbDirectory, { recursive: true });

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, params, function (error) {
      if (error) {
        reject(error);
        return;
      }

      resolve(this.changes);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });
}

async function syncBundledData() {
  if (!isAzureApp || path.resolve(dbPath) === bundledDbPath) return;
  if (!fs.existsSync(bundledDbPath)) {
    throw new Error(`Bundled SQLite database not found: ${bundledDbPath}`);
  }

  await run(
    `CREATE TABLE IF NOT EXISTS app_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`,
  );

  const migration = await get(
    'SELECT name FROM app_migrations WHERE name = ?',
    [bundledDataMigration],
  );
  if (migration) return;

  await run('ATTACH DATABASE ? AS bundled', [bundledDbPath]);

  let transactionStarted = false;
  try {
    await run('BEGIN IMMEDIATE');
    transactionStarted = true;
    await run('DELETE FROM oil_prices');
    const importedRows = await run(
      `INSERT INTO oil_prices (adjustment_date, unleaded_92, unleaded_95)
       SELECT adjustment_date, unleaded_92, unleaded_95
       FROM bundled.oil_prices`,
    );
    await run(
      'INSERT INTO app_migrations (name, applied_at) VALUES (?, ?)',
      [bundledDataMigration, new Date().toISOString()],
    );
    await run('COMMIT');
    transactionStarted = false;
    console.log(`Azure oil prices synchronized from data.db: ${importedRows} rows`);
  } catch (error) {
    if (transactionStarted) {
      await run('ROLLBACK');
    }
    throw error;
  } finally {
    await run('DETACH DATABASE bundled');
  }
}

const database = new sqlite3.Database(
  dbPath,
  sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE,
  (error) => {
    if (error) {
      console.error(`無法開啟 SQLite 資料庫：${error.message}`);
      return;
    }

    database.run(
      `CREATE TABLE IF NOT EXISTS oil_prices (
        adjustment_date TEXT NOT NULL,
        unleaded_92 REAL NOT NULL,
        unleaded_95 REAL NOT NULL
      )`,
      (schemaError) => {
        if (schemaError) {
          console.error(`無法初始化 SQLite 資料表：${schemaError.message}`);
          return;
        }

        syncBundledData()
          .then(() => {
            console.log(`SQLite 資料庫已成功開啟：${dbPath}`);
          })
          .catch((syncError) => {
            console.error(`同步 SQLite 初始資料失敗：${syncError.message}`);
          });
      },
    );
  },
);

export default database;
export { database as db };
