const CPC_PRICE_API_URL = 'https://vipmbr.cpc.com.tw/openData/MainProdListPrice';

function parseEffectiveDate(value) {
  const match = String(value ?? '').trim().match(/^(\d{3,4})(\d{2})(\d{2})$/);
  if (!match) {
    throw new Error('中油 API 回傳的牌價生效日期格式無效。');
  }

  const year = Number(match[1]) + (match[1].length === 3 ? 1911 : 0);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new Error('中油 API 回傳的牌價生效日期無效。');
  }

  return `${year}/${month}/${day}`;
}

function findGasolinePrice(items, octane) {
  const product = items.find((item) => (
    item?.型別名稱 === '汽柴油零售'
    && typeof item?.產品名稱 === 'string'
    && item.產品名稱.trim() === `${octane}無鉛汽油`
  ));

  if (!product) {
    throw new Error(`中油 API 未提供 ${octane} 無鉛汽油價格。`);
  }

  const rawPrice = product['參考牌價_金額'];
  if (
    typeof rawPrice !== 'number'
    && (typeof rawPrice !== 'string' || rawPrice.trim() === '')
  ) {
    throw new Error(`中油 API 回傳的 ${octane} 無鉛汽油價格無效。`);
  }

  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error(`中油 API 回傳的 ${octane} 無鉛汽油價格無效。`);
  }

  return {
    price,
    adjustmentDate: parseEffectiveDate(product['牌價生效日期']),
  };
}

export async function fetchCpcGasolinePrices() {
  const response = await fetch(CPC_PRICE_API_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`中油油價 API 回應錯誤：HTTP ${response.status}`);
  }

  const items = await response.json();
  if (!Array.isArray(items)) {
    throw new Error('中油油價 API 回傳格式無效。');
  }

  const price92 = findGasolinePrice(items, 92);
  const price95 = findGasolinePrice(items, 95);
  if (price92.adjustmentDate !== price95.adjustmentDate) {
    throw new Error('中油 API 回傳的 92 與 95 油價生效日期不一致。');
  }

  return {
    adjustment_date: price92.adjustmentDate,
    unleaded_92: price92.price,
    unleaded_95: price95.price,
  };
}
