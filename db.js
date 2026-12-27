import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';

const dbDirectory = process.env.WEBSITE_SITE_NAME ? '/home/data' : '.';
const dbPath = path.join(dbDirectory, 'data.db');

fs.mkdirSync(dbDirectory, { recursive: true });

const database = new sqlite3.Database(
  dbPath,
  sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE,
  (error) => {
    if (error) {
      console.error(`無法開啟 SQLite 資料庫：${error.message}`);
      return;
    }

    console.log(`SQLite 資料庫已成功開啟：${dbPath}`);
  },
);

export default database;
export { database as db };
