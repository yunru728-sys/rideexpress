const form = document.querySelector('form');
const resultMessage = document.querySelector('#result-message');
const submitButton = form.querySelector('button[type="submit"]');
const priceData = document.querySelector('#price-data');
const priceDataStatus = document.querySelector('#price-data-status');

// 用來存放目前的圖表實例，避免重複繪製時重疊
let priceChartInstance = null;

function formatDateLabel(dateValue) {
  if (!dateValue) return '';
  return String(dateValue).slice(0, 10);
}

function renderChart(rows) {
  const canvas = document.getElementById('priceChart');
  if (!canvas || typeof Chart === 'undefined') return;

  if (!Array.isArray(rows) || rows.length === 0) {
    if (priceChartInstance) {
      priceChartInstance.destroy();
      priceChartInstance = null;
    }
    return;
  }

  // 1. 確保資料是依照「日期由舊到新」排序，折線圖才會從左到右正確延伸
  const sortedRows = [...rows].sort((a, b) =>
    formatDateLabel(a.adjustment_date).localeCompare(formatDateLabel(b.adjustment_date))
  );

  // 2. 拆解出 X 軸（日期）與 Y 軸（92、95 油價）
  const labels = sortedRows.map((item) => formatDateLabel(item.adjustment_date));
  const data92 = sortedRows.map((item) => Number(item.unleaded_92));
  const data95 = sortedRows.map((item) => Number(item.unleaded_95));

  // 3. 如果已經有舊圖表，先銷毀再重畫（新增資料後圖表會即時更新）
  if (priceChartInstance) {
    priceChartInstance.destroy();
  }

  const ctx = canvas.getContext('2d');

  // 4. 建立科技風淺藍/灰折線圖
  priceChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: '92 無鉛汽油',
          data: data92,
          borderColor: '#38bdf8', // 科技淺藍
          backgroundColor: 'rgba(56, 189, 248, 0.15)',
          borderWidth: 2.5,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#0ea5e9',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.25,
          fill: true,
        },
        {
          label: '95 無鉛汽油',
          data: data95,
          borderColor: '#475569', // 科技冷灰藍
          backgroundColor: 'rgba(71, 85, 105, 0.08)',
          borderWidth: 2.5,
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#475569',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.25,
          fill: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: {
            color: '#334155',
            usePointStyle: true,
            boxWidth: 8,
            font: { size: 13 },
          },
        },
        tooltip: {
          backgroundColor: '#1e293b',
          titleColor: '#f8fafc',
          bodyColor: '#e2e8f0',
          padding: 10,
          cornerRadius: 6,
          callbacks: {
            label: (context) => {
              const value = Number(context.parsed.y);
              const formatted = Number.isFinite(value) ? value.toFixed(1) : '-';
              return ` ${context.dataset.label}: ${formatted} 元/L`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: {
            color: 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: '#64748b',
          },
        },
        y: {
          beginAtZero: false,
          grid: {
            color: 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: '#64748b',
            callback: (value) => Number(value).toFixed(1),
          },
        },
      },
    },
  });
}

async function loadPrices() {
  try {
    const response = await fetch('/api/data');
    const rows = await response.json();

    if (!response.ok) {
      throw new Error(rows.error || '載入油價資料失敗。');
    }

    priceData.replaceChildren();
    for (const row of rows) {
      const tableRow = document.createElement('tr');
      for (const value of [
        formatDateLabel(row.adjustment_date),
        row.unleaded_92,
        row.unleaded_95,
      ]) {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        tableRow.append(cell);
      }
      priceData.append(tableRow);
    }

    renderChart(rows);
    priceDataStatus.textContent = `共 ${rows.length} 筆資料`;
  } catch (error) {
    priceDataStatus.textContent = error instanceof Error
      ? `載入油價資料失敗：${error.message}`
      : '載入油價資料失敗。';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  resultMessage.textContent = '';
  submitButton.disabled = true;

  try {
    const formData = new FormData(form);
    const response = await fetch('/api/insert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(formData)),
    });
    const result = await response.json();

    resultMessage.textContent = result.message;

    if (!response.ok) {
      return;
    }

    form.reset();
    await loadPrices();
  } catch (error) {
    resultMessage.textContent = error instanceof Error
      ? error.message
      : '送出資料時發生錯誤。';
  } finally {
    submitButton.disabled = false;
  }
});

loadPrices();

