import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import logger from 'morgan';

import indexRouter from './routes/index.js';
import usersRouter from './routes/users.js';
import database from './db.js';
import { fetchCpcGasolinePrices } from './cpcPriceScraper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/', indexRouter);
app.use('/users', usersRouter);

function parseAdjustmentDate(value) {
  if (typeof value !== 'string') return null;

  const match = value.match(/^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[3]);
  const day = Number(match[4]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31, leapYear ? 29 : 28, 31, 30, 31, 30,
    31, 31, 30, 31, 30, 31,
  ];

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
    return null;
  }

  return {
    databaseDate: `${year}/${month}/${day}`,
    isoDate: `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

app.post('/api/insert', (req, res) => {
  const { adjustment_date, unleaded_92, unleaded_95 } = req.body;
  const parsedDate = parseAdjustmentDate(adjustment_date);
  const price92 = Number(unleaded_92);
  const price95 = Number(unleaded_95);
  const validPriceInput = (value) => (
    (typeof value === 'string' || typeof value === 'number')
    && String(value).trim() !== ''
    && Number.isFinite(Number(value))
    && Number(value) >= 0
  );

  if (
    !parsedDate
    || !validPriceInput(unleaded_92)
    || !validPriceInput(unleaded_95)
  ) {
    res.status(400).json({ message: '請輸入有效的調價日期與油價。' });
    return;
  }

  database.run(
    'INSERT INTO oil_prices (adjustment_date, unleaded_92, unleaded_95) VALUES (?, ?, ?)',
    [parsedDate.databaseDate, price92, price95],
    (error) => {
      if (error) {
        console.error(`新增油價資料失敗：${error.message}`);
        res.status(500).json({ message: '新增油價資料失敗。' });
        return;
      }

      res.status(201).json({ message: '油價資料新增成功。' });
    },
  );
});

app.post('/api/sync-prices', async (req, res) => {
  let prices;
  try {
    prices = await fetchCpcGasolinePrices();
  } catch (error) {
    console.error(`取得中油最新油價失敗：${error.message}`);
    res.status(502).json({ message: '取得中油最新油價失敗，請稍後再試。' });
    return;
  }

  const parsedDate = parseAdjustmentDate(prices.adjustment_date);
  if (!parsedDate) {
    console.error('中油 API 回傳的牌價生效日期無效。');
    res.status(502).json({ message: '中油 API 回傳的牌價生效日期無效。' });
    return;
  }

  const [year, month, day] = parsedDate.databaseDate.split('/');
  const paddedDate = `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}`;
  const dateValues = [
    parsedDate.databaseDate,
    parsedDate.isoDate,
    paddedDate,
  ];

  database.get(
    `SELECT rowid FROM oil_prices
     WHERE adjustment_date IN (?, ?, ?)
     ORDER BY rowid DESC
     LIMIT 1`,
    dateValues,
    (findError, existingRow) => {
      if (findError) {
        console.error(`查詢既有中油油價失敗：${findError.message}`);
        res.status(500).json({ message: '儲存中油油價時發生錯誤。' });
        return;
      }

      const statement = existingRow
        ? 'UPDATE oil_prices SET unleaded_92 = ?, unleaded_95 = ? WHERE rowid = ?'
        : 'INSERT INTO oil_prices (adjustment_date, unleaded_92, unleaded_95) VALUES (?, ?, ?)';
      const values = existingRow
        ? [prices.unleaded_92, prices.unleaded_95, existingRow.rowid]
        : [parsedDate.databaseDate, prices.unleaded_92, prices.unleaded_95];

      database.run(statement, values, (saveError) => {
        if (saveError) {
          console.error(`儲存中油油價失敗：${saveError.message}`);
          res.status(500).json({ message: '儲存中油油價時發生錯誤。' });
          return;
        }

        res.json({
          message: `中油油價已${existingRow ? '更新' : '新增'}：${parsedDate.databaseDate}，92 無鉛 ${prices.unleaded_92} 元/L、95 無鉛 ${prices.unleaded_95} 元/L。`,
          ...prices,
        });
      });
    },
  );
});

app.delete('/api/data', (req, res) => {
  const { adjustment_date } = req.query;
  const parsedDate = parseAdjustmentDate(adjustment_date);

  if (!parsedDate) {
    res.status(400).json({ message: '請提供有效的調價日期。' });
    return;
  }

  database.run(
    `DELETE FROM oil_prices
     WHERE adjustment_date IN (?, ?, ?)`,
    [adjustment_date, parsedDate.databaseDate, parsedDate.isoDate],
    function (error) {
      if (error) {
        console.error(`移除油價資料失敗：${error.message}`);
        res.status(500).json({ message: '移除油價資料失敗。' });
        return;
      }

      if (this.changes === 0) {
        res.status(404).json({ message: '找不到要移除的油價資料。' });
        return;
      }

      res.json({
        message: `${parsedDate.databaseDate} 油價資料移除成功。`,
        removed: this.changes,
      });
    },
  );
});

app.get('/api/data', (req, res) => {
  database.all(
    'SELECT adjustment_date, unleaded_92, unleaded_95 FROM oil_prices ORDER BY adjustment_date',
    (error, rows) => {
      if (error) {
        console.error(`查詢油價資料失敗：${error.message}`);
        res.status(500).json({ error: '查詢油價資料失敗' });
        return;
      }

      res.json(rows);
    },
  );
});

app.get('/api/date', (req, res) => {
  database.all(
    'SELECT adjustment_date FROM oil_prices ORDER BY adjustment_date',
    (error, rows) => {
      if (error) {
        console.error(`查詢油價日期失敗：${error.message}`);
        res.status(500).json({ error: '查詢油價日期失敗' });
        return;
      }

      res.json(rows);
    },
  );
});

app.get('/api/prices', (req, res) => {
  database.all(
    'SELECT adjustment_date, unleaded_92, unleaded_95 FROM oil_prices ORDER BY adjustment_date',
    (error, rows) => {
      if (error) {
        console.error(`查詢油價資料失敗：${error.message}`);
        res.status(500).json({ error: '查詢油價資料失敗' });
        return;
      }

      res.json(rows);
    },
  );
});

export default app;
export { database as db };
