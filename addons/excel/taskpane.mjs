import { fetchHistory, fetchQuote, historyRows, quoteRows } from './data.mjs';

function literalCell(value) {
  if (typeof value !== 'string') return value;
  return /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
}

export async function writeWorkbookSheet(excel, rows) {
  return excel.run(async (context) => {
    const sheet = context.workbook.worksheets.add();
    const lastColumn = String.fromCharCode(64 + rows[0].length);
    const target = sheet.getRange(`A1:${lastColumn}${rows.length}`);
    target.values = rows.map((row) => row.map(literalCell));
    const header = sheet.getRange(`A1:${lastColumn}1`);
    header.format.font.bold = true;
    header.format.font.color = '#FFFFFF';
    header.format.fill.color = '#20344D';
    target.format.autofitColumns();
    sheet.activate();
    sheet.load('name');
    await context.sync();
    return sheet.name;
  });
}

async function setupPane(office, document) {
  const form = document.getElementById('import-form');
  const status = document.getElementById('status');
  const buttons = [...form.querySelectorAll('button')];
  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.dataset.error = String(isError);
  };

  try {
    const { host } = await office.onReady();
    if (host !== office.HostType.Excel || !globalThis.Excel) {
      setStatus('Open this add-in from the Excel ribbon.');
      return;
    }
  } catch {
    setStatus('Excel did not start the add-in runtime.', true);
    return;
  }

  buttons.forEach((button) => { button.disabled = false; });
  setStatus('Ready to import.');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    buttons.forEach((button) => { button.disabled = true; });
    setStatus('Fetching BOOMberg data…');
    try {
      const { symbol, range } = form.elements;
      const isHistory = event.submitter?.value === 'history';
      const result = isHistory ? await fetchHistory(symbol.value, range.value) : await fetchQuote(symbol.value);
      const rows = isHistory ? historyRows(result) : quoteRows(result);
      const sheetName = await writeWorkbookSheet(globalThis.Excel, rows);
      const warning = result.warnings?.[0];
      setStatus(`Added ${sheetName} with ${rows.length - 1} data row(s). ${result.mode} · ${result.source}.${warning ? ` ${warning}` : ''}`);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
}

if (globalThis.document) {
  if (globalThis.Office) {
    setupPane(globalThis.Office, globalThis.document);
  } else {
    globalThis.document.getElementById('status').textContent = 'Open this add-in from the Excel ribbon.';
  }
}
