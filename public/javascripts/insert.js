const form = document.querySelector('#insert-form');
const resultMessage = document.querySelector('#result-message');
const submitButton = form.querySelector('button[type="submit"]');
const syncButton = document.querySelector('#sync-cpc-prices');
const queryForm = document.querySelector('#date-query-form');
const queryDateInput = document.querySelector('#query-adjustment-date');
const priceData = document.querySelector('#price-data');
const priceDataStatus = document.querySelector('#price-data-status');
const priceTable = document.querySelector('#price-table');
const deleteConfirmDialog = document.querySelector('#delete-confirm-dialog');
const deleteConfirmDescription = document.querySelector('#delete-confirm-description');
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let priceRows = [];
let queryDate = '';
let sortKey = 'adjustment_date';
let sortDirection = 'descending';
let pendingDeleteButton = null;

function normalizeDate(value) {
  const match = String(value).match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!match) return '';

  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function compareValues(left, right, type) {
  if (type === 'number') {
    return Number(left) - Number(right);
  }

  const leftDate = normalizeDate(left);
  const rightDate = normalizeDate(right);

  if (leftDate && rightDate) {
    return leftDate < rightDate ? -1 : leftDate > rightDate ? 1 : 0;
  }

  return collator.compare(String(left), String(right));
}

function updateSortHeaders() {
  for (const header of priceTable.tHead.rows[0].cells) {
    header.removeAttribute('aria-sort');
    if (header.dataset.sortKey === sortKey) {
      header.setAttribute('aria-sort', sortDirection);
    }
  }
}

function renderPriceRows() {
  const factor = sortDirection === 'ascending' ? 1 : -1;
  const matchingRows = queryDate
    ? priceRows.filter((row) => normalizeDate(row.adjustment_date) === queryDate)
    : priceRows;
  const rows = [...matchingRows].sort((left, right) => (
    factor * compareValues(
      left[sortKey],
      right[sortKey],
      sortKey === 'adjustment_date' ? 'date' : 'number',
    )
  ));

  priceData.replaceChildren();
  for (const row of rows) {
    const tableRow = document.createElement('tr');
    for (const value of [
      formatDateLabel(row.adjustment_date),
      row.unleaded_92,
      row.unleaded_95,
    ]) {
      const cell = document.createElement('td');
      cell.dataset.value = String(value);
      cell.textContent = String(value);
      tableRow.append(cell);
    }
    const actionCell = document.createElement('td');
    actionCell.className = 'action-cell';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'delete-button';
    deleteButton.dataset.adjustmentDate = formatDateLabel(row.adjustment_date);
    deleteButton.title = '移除資料';
    deleteButton.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-2 6h10l-.7 9.2A2 2 0 0 1 14.3 20H9.7a2 2 0 0 1-2-1.8L7 9Zm3 2v6m4-6v6" />
      </svg>
      <span class="visually-hidden">移除</span>
    `;
    deleteButton.setAttribute(
      'aria-label',
      `移除 ${formatDateLabel(row.adjustment_date)} 的油價資料`,
    );
    actionCell.append(deleteButton);
    tableRow.append(actionCell);
    priceData.append(tableRow);
  }

  return rows.length;
}

function updatePriceDataStatus(count) {
  priceDataStatus.textContent = queryDate
    ? count
      ? `${queryDate} 查詢結果：${count} 筆資料`
      : `${queryDate} 查無油價資料`
    : `共 ${count} 筆資料`;
}

function sortTable(button) {
  const header = button.closest('th');
  const key = header.dataset.sortKey;
  const direction = key === sortKey
    ? sortDirection === 'ascending' ? 'descending' : 'ascending'
    : 'ascending';
  const factor = direction === 'ascending' ? 1 : -1;
  const columnIndex = header.cellIndex;

  sortKey = key;
  sortDirection = direction;
  updateSortHeaders();

  const rows = [...priceData.rows].sort((left, right) => (
    factor * compareValues(
      left.cells[columnIndex].dataset.value,
      right.cells[columnIndex].dataset.value,
      header.dataset.type,
    )
  ));
  for (const row of rows) {
    priceData.append(row);
  }

  const columnName = button.querySelector('.sort-label-full')?.textContent.trim()
    || button.textContent.trim();
  const directionName = direction === 'ascending' ? '升冪' : '降冪';
  const queryLabel = queryDate ? `${queryDate} 查詢結果，` : '';
  priceDataStatus.textContent = `${queryLabel}依${columnName}${directionName}排序，共 ${rows.length} 筆資料`;
}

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
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.25,
          fill: false,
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
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.25,
          fill: false,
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

    priceRows = rows;
    const visibleCount = renderPriceRows();
    renderChart(rows);
    updateSortHeaders();
    updatePriceDataStatus(visibleCount);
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

syncButton.addEventListener('click', async () => {
  syncButton.disabled = true;
  syncButton.textContent = '同步中...';
  resultMessage.textContent = '正在向中油查詢最新油價...';

  try {
    const response = await fetch('/api/sync-prices', { method: 'POST' });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || '同步中油油價失敗。');
    }

    resultMessage.textContent = result.message;
    await loadPrices();
  } catch (error) {
    resultMessage.textContent = error instanceof Error
      ? error.message
      : '同步中油油價時發生錯誤。';
  } finally {
    syncButton.disabled = false;
    syncButton.textContent = '同步中油最新油價';
  }
});

queryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  queryDate = queryDateInput.value;
  updatePriceDataStatus(renderPriceRows());
});

queryForm.addEventListener('reset', () => {
  queryDate = '';
  updatePriceDataStatus(renderPriceRows());
});

priceData.addEventListener('click', async (event) => {
  const deleteButton = event.target.closest('.delete-button');
  if (!deleteButton) return;

  const adjustmentDate = deleteButton.dataset.adjustmentDate;
  pendingDeleteButton = deleteButton;
  deleteConfirmDescription.textContent =
    `確定要移除 ${adjustmentDate} 的油價資料嗎？此操作無法復原。`;
  deleteConfirmDialog.showModal();
});

deleteConfirmDialog.addEventListener('close', async () => {
  const shouldDelete = deleteConfirmDialog.returnValue === 'delete';
  const deleteButton = pendingDeleteButton;
  pendingDeleteButton = null;
  deleteConfirmDialog.returnValue = '';

  if (!shouldDelete || !deleteButton) return;

  const adjustmentDate = deleteButton.dataset.adjustmentDate;
  deleteButton.disabled = true;
  try {
    const params = new URLSearchParams({ adjustment_date: adjustmentDate });
    const response = await fetch(`/api/data?${params}`, { method: 'DELETE' });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || '移除油價資料失敗。');
    }

    priceDataStatus.textContent = result.message;
    await loadPrices();
  } catch (error) {
    priceDataStatus.textContent = error instanceof Error
      ? error.message
      : '移除油價資料失敗。';
  } finally {
    deleteButton.disabled = false;
  }
});

priceTable.addEventListener('command', (event) => {
  if (event.command === '--sort') {
    sortTable(event.source);
  }
});

if (!('commandForElement' in HTMLButtonElement.prototype)) {
  for (const button of priceTable.querySelectorAll('thead button[command="--sort"]')) {
    button.addEventListener('click', () => sortTable(button));
  }
}

loadPrices();

