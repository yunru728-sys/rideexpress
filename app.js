import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import logger from 'morgan';

import indexRouter from './routes/index.js';
import usersRouter from './routes/users.js';
import database from './db.js';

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

app.post('/api/insert', (req, res) => {
  const { adjustment_date, unleaded_92, unleaded_95 } = req.body;
  const date = new Date(`${adjustment_date}T00:00:00.000Z`);
  const price92 = Number(unleaded_92);
  const price95 = Number(unleaded_95);
  const validPriceInput = (value) => (
    (typeof value === 'string' || typeof value === 'number')
    && String(value).trim() !== ''
    && Number.isFinite(Number(value))
    && Number(value) >= 0
  );

  if (
    typeof adjustment_date !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(adjustment_date)
    || Number.isNaN(date.getTime())
    || date.toISOString().slice(0, 10) !== adjustment_date
    || !validPriceInput(unleaded_92)
    || !validPriceInput(unleaded_95)
  ) {
    res.status(400).json({ message: '請輸入有效的調價日期與油價。' });
    return;
  }

  database.run(
    'INSERT INTO oil_prices (adjustment_date, unleaded_92, unleaded_95) VALUES (?, ?, ?)',
    [adjustment_date, price92, price95],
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
