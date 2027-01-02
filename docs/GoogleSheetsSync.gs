/**
 * Daily Accounts — Google Sheets Two-Way Sync Web App
 *
 * SETUP:
 * 1. Go to https://script.google.com/ and click "New Project".
 * 2. Paste this entire file into Code.gs.
 * 3. Optional: Set SECRET_KEY below to match what you enter in the app's
 *    Settings -> Google Sheet Sync screen.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and paste it into the app.
 *
 * SAFETY GUARANTEES:
 * - Never calls sheet.appendRow() (which would write below your bottom Total row).
 * - Transactional / Categorized / Payment tabs write into the next row after
 *   the last row with a real Date in column A, leaving formulas & Total intact.
 * - Account - YYYY monthly tabs fill an empty 0.00/dashed placeholder row for
 *   the matching date, or insert a row right after the last row for that date
 *   to preserve chronological order and the bottom Total formula.
 * - Adds a hidden "Sync ID" column at the far right of each synced tab
 *   without shifting any of your existing columns (A–E).
 */

const SECRET_KEY = ''; // Optional: set a secret string and enter the same in the app

const TRANSACTIONAL_SKIP_TABS = new Set([
  'total balance',
  'monthly',
  'yearly',
  'additional bank accounts',
  'epfo',
]);

const EXPENSE_MONTH_TABS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const CATEGORY_SKIP_TABS = new Set(['categorized', 'blank']);
const PAYMENT_SKIP_TABS = new Set(['payment mode', 'blank']);

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({ ok: true, service: 'DailyAccountsSheetSync', version: '1.0.0' });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');

    if (SECRET_KEY && body.secretKey !== SECRET_KEY) {
      return jsonResponse({ ok: false, error: 'Invalid secret key.' });
    }

    const action = body.action;
    if (action === 'ping') {
      return jsonResponse({ ok: true, message: 'Connected to Google Sheets Sync Web App.' });
    }
    if (action === 'syncTransactional') {
      return jsonResponse(handleSyncTransactional(body.spreadsheetId, body.records || [], body.direction || 'push'));
    }
    if (action === 'syncExpensesYear') {
      return jsonResponse(handleSyncExpensesYear(body.spreadsheetId, body.year, body.records || [], body.direction || 'push'));
    }
    if (action === 'syncCategorized') {
      return jsonResponse(handleMirrorSheet(body.spreadsheetId, body.records || [], 'category'));
    }
    if (action === 'syncPayments') {
      return jsonResponse(handleMirrorSheet(body.spreadsheetId, body.records || [], 'payment'));
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeName(str) {
  return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function isPlaceholderDescription(desc) {
  const s = String(desc || '').trim();
  if (!s) return true;
  if (/^-{3,}$/.test(s)) return true;
  return false;
}

function parseNumber(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val || '').replace(/,/g, '').trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function parseSheetDate(val, timeZone) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    const tz = timeZone || Session.getScriptTimeZone();
    const formatted = Utilities.formatDate(val, tz, 'yyyy-MM-dd');
    const parts = formatted.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    return { year, month, day, iso: formatted };
  }
  const s = String(val).trim();
  if (!s || normalizeName(s) === 'total') return null;

  // Match DD-MM-YY or DD-MM-YYYY or DD/MM/YY or DD/MM/YYYY
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    let year = parseInt(m[3], 10);
    if (year < 100) year += 2000;
    return { year, month, day, iso: toIsoDate(year, month, day) };
  }

  // Match YYYY-MM-DD
  const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (mIso) {
    const year = parseInt(mIso[1], 10);
    const month = parseInt(mIso[2], 10);
    const day = parseInt(mIso[3], 10);
    return { year, month, day, iso: toIsoDate(year, month, day) };
  }

  return null;
}

function isoToSheetDateValue(isoStr, timeZone) {
  const d = parseSheetDate(isoStr, timeZone);
  if (!d) return '';
  const tz = timeZone || Session.getScriptTimeZone();
  // Noon in the spreadsheet's own timezone: 100% immune to UTC/script timezone rollback
  return Utilities.parseDate(d.iso + ' 12:00:00', tz, 'yyyy-MM-dd HH:mm:ss');
}

function toIsoDate(year, month, day) {
  return (
    String(year) + '-' +
    String(month).padStart(2, '0') + '-' +
    String(day).padStart(2, '0')
  );
}

function formatDDMMYY(isoStr) {
  const d = parseSheetDate(isoStr);
  if (!d) return '';
  return (
    String(d.day).padStart(2, '0') + '-' +
    String(d.month).padStart(2, '0') + '-' +
    String(d.year).slice(-2)
  );
}

function ensureHiddenSyncIdColumn(sheet, colIndex) {
  const headerCell = sheet.getRange(1, colIndex);
  if (String(headerCell.getValue() || '').trim() !== 'Sync ID') {
    headerCell.setValue('Sync ID');
  }
  // Force entire Sync ID column to Plain Text so numeric IDs never get rounded or formatted with commas
  try {
    sheet.getRange(2, colIndex, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  } catch (e) {
    // Ignore
  }
  try {
    sheet.hideColumns(colIndex);
  } catch (e) {
    // Ignore if sheet permissions/UI don't allow hiding
  }
}

function setSyncIdCell(sheet, rowNumber, colIndex, syncId) {
  const cell = sheet.getRange(rowNumber, colIndex);
  cell.setNumberFormat('@');
  cell.setValue(String(syncId));
}

function getMaxSerialNumber(values, colIndex, endRow) {
  let maxNum = 0;
  for (let r = 1; r < endRow - 1; r++) {
    const raw = String(values[r][colIndex - 1] || '').trim();
    if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return maxNum;
}

function toAppScopedId(scope, sheetId) {
  const s = String(sheetId || '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return scope + '#' + s;
  return s;
}

function toSheetSerialOrRawId(scope, appId, nextSerialFn) {
  const s = String(appId || '').trim();
  const prefix = scope + '#';
  if (s.indexOf(prefix) === 0) {
    return s.slice(prefix.length);
  }
  if (/^\d+$/.test(s)) return s;
  return String(nextSerialFn());
}

function buildCompositeKey(isoDate, amount, description) {
  return [
    isoDate || '',
    Number(amount || 0).toFixed(2),
    normalizeName(description),
  ].join('|');
}

function findTotalRow(values) {
  for (let i = values.length - 1; i >= 1; i--) {
    const first = normalizeName(values[i][0]);
    const second = String(values[i][1] || '').trim();
    if (first === 'total' || /^-{5,}$/.test(second)) {
      return i + 1; // 1-indexed row number
    }
  }
  return values.length + 1;
}

// ---------------------------------------------------------------------------
// 1. Transactional Accounts (Two-Way)
//    Columns: A=Date | B=Description | C=Debit | D=Credit | E=Available Balance | F=Sync ID (hidden)
// ---------------------------------------------------------------------------

function handleSyncTransactional(spreadsheetId, appRecords, direction) {
  if (!spreadsheetId) return { ok: false, error: 'Missing Transactional spreadsheet ID.' };
  const mode = direction === 'pull' ? 'pull' : 'push';
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const tz = ss.getSpreadsheetTimeZone();
  const sheets = ss.getSheets();
  const SYNC_COL = 6; // Col F (hidden)

  const pulled = [];
  const syncedAccounts = [];
  let pushed = 0;
  let updated = 0;

  // Group app records by normalized account name
  const appByAccount = {};
  appRecords.forEach(rec => {
    const key = normalizeName(rec.account);
    if (!appByAccount[key]) appByAccount[key] = [];
    appByAccount[key].push(rec);
  });

  sheets.forEach(sheet => {
    const tabName = sheet.getName();
    if (TRANSACTIONAL_SKIP_TABS.has(normalizeName(tabName))) return;

    const lastRow = sheet.getLastRow();
    if (lastRow < 1) return;

    ensureHiddenSyncIdColumn(sheet, SYNC_COL);
    const numCols = Math.max(sheet.getLastColumn(), SYNC_COL);
    const values = sheet.getRange(1, 1, lastRow, numCols).getValues();
    const totalRow = findTotalRow(values);

    const sheetEntries = [];
    const sheetBySyncId = {};
    const sheetByComposite = {};
    let lastDataRow = 1; // row 1 is header

    for (let r = 1; r < totalRow - 1; r++) {
      const row = values[r];
      const dateInfo = parseSheetDate(row[0], tz);
      if (!dateInfo) continue;

      const desc = String(row[1] || '').trim();
      const debit = parseNumber(row[2]);
      const credit = parseNumber(row[3]);
      if (debit === 0 && credit === 0 && isPlaceholderDescription(desc)) continue;

      lastDataRow = r + 1;
      const rawSyncId = String(row[SYNC_COL - 1] || '').trim();
      const syncId = toAppScopedId(tabName, rawSyncId);
      const type = credit > 0 && debit === 0 ? 'Credit' : 'Debit';
      const amount = type === 'Credit' ? credit : debit;
      const compKey = buildCompositeKey(dateInfo.iso, amount, desc) + '|' + type;

      const entry = {
        rowNumber: r + 1,
        rawSyncId,
        syncId,
        account: tabName,
        date: dateInfo.iso,
        description: desc,
        amount,
        type,
      };
      sheetEntries.push(entry);
      if (syncId) sheetBySyncId[syncId] = entry;
      if (rawSyncId && rawSyncId !== syncId) sheetBySyncId[rawSyncId] = entry;
      if (!sheetByComposite[compKey]) sheetByComposite[compKey] = [];
      sheetByComposite[compKey].push(entry);
    }

    syncedAccounts.push(tabName);
    let nextSerial = getMaxSerialNumber(values, SYNC_COL, totalRow);
    const getNextSerial = () => {
      nextSerial += 1;
      return String(nextSerial);
    };

    if (mode === 'pull') {
      // Sheet -> App: never touch columns A–E; assign clean 1,2,3...N serial IDs on blank cells
      sheetEntries.forEach(entry => {
        if (!entry.rawSyncId) {
          const serial = getNextSerial();
          setSyncIdCell(sheet, entry.rowNumber, SYNC_COL, serial);
          entry.rawSyncId = serial;
          entry.syncId = toAppScopedId(tabName, serial);
        }
        pulled.push(entry);
      });
      return;
    }

    // Push: App -> Sheet
    const tabAppRecords = appByAccount[normalizeName(tabName)] || [];
    const matchedSheetRows = {};
    let currentTotalRow = totalRow;

    tabAppRecords.forEach(rec => {
      const dateInfo = parseSheetDate(rec.date);
      if (!dateInfo) return;

      const debit = rec.type === 'Debit' ? Number(rec.amount || 0) : 0;
      const credit = rec.type === 'Credit' ? Number(rec.amount || 0) : 0;
      const compKey = buildCompositeKey(dateInfo.iso, rec.amount, rec.description) + '|' + rec.type;

      let match = sheetBySyncId[rec.id];
      if (match && matchedSheetRows[match.rowNumber]) {
        match = null;
      }
      if (!match) {
        const candidates = sheetByComposite[compKey] || [];
        const compCandidate = candidates.find(c => !matchedSheetRows[c.rowNumber]);
        if (compCandidate) {
          match = compCandidate;
          if (!match.syncId || String(match.syncId).indexOf('gs_') === 0) {
            setSyncIdCell(sheet, match.rowNumber, SYNC_COL, rec.id);
            match.syncId = rec.id;
          }
        }
      }

      if (match) {
        matchedSheetRows[match.rowNumber] = true;
        const changed =
          match.date !== dateInfo.iso ||
          normalizeName(match.description) !== normalizeName(rec.description) ||
          Math.abs(match.amount - Number(rec.amount || 0)) > 0.001 ||
          match.type !== rec.type;
        if (changed) {
          sheet.getRange(match.rowNumber, 1, 1, 4).setValues([[
            isoToSheetDateValue(dateInfo.iso, tz),
            rec.description,
            debit,
            credit,
          ]]);
          sheet.getRange(match.rowNumber, 1).setNumberFormat('dd-MM-yy');
          updated++;
        }
      } else {
        let targetRow = lastDataRow + 1;
        if (targetRow >= currentTotalRow) {
          sheet.insertRowAfter(lastDataRow);
          targetRow = lastDataRow + 1;
          currentTotalRow += 1;
        }
        sheet.getRange(targetRow, 1, 1, 4).setValues([[
          isoToSheetDateValue(dateInfo.iso, tz),
          rec.description,
          debit,
          credit,
        ]]);
        sheet.getRange(targetRow, 1).setNumberFormat('dd-MM-yy');
        setSyncIdCell(sheet, targetRow, SYNC_COL, toSheetSerialOrRawId(tabName, rec.id, getNextSerial));
        lastDataRow = targetRow;
        matchedSheetRows[targetRow] = true;
        pushed++;
      }
    });
  });

  return { ok: true, pulled, pushed, updated, syncedAccounts };
}

// ---------------------------------------------------------------------------
// 2. Expenses Accounts — Account - YYYY (Two-Way)
//    Columns: A=Date | B=Amount Spent | C=Description | D=Category | E=Payment Mode | F=Sync ID (hidden)
// ---------------------------------------------------------------------------

function handleSyncExpensesYear(spreadsheetId, year, appRecords, direction) {
  if (!spreadsheetId) return { ok: false, error: 'Missing spreadsheet ID for year ' + year };
  const mode = direction === 'pull' ? 'pull' : 'push';
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const tz = ss.getSpreadsheetTimeZone();
  const SYNC_COL = 6; // Col F (hidden)

  const pulled = [];
  let pushed = 0;
  let updated = 0;

  // Group app records by month index (0..11)
  const appByMonth = {};
  appRecords.forEach(rec => {
    const d = parseSheetDate(rec.date);
    if (!d || d.year !== Number(year)) return;
    const mIdx = d.month - 1;
    if (!appByMonth[mIdx]) appByMonth[mIdx] = [];
    appByMonth[mIdx].push(rec);
  });

  EXPENSE_MONTH_TABS.forEach((monthName, mIdx) => {
    const sheet = ss.getSheetByName(monthName);
    if (!sheet) return;

    const lastRow = sheet.getLastRow();
    if (lastRow < 1) return;

    ensureHiddenSyncIdColumn(sheet, SYNC_COL);
    const numCols = Math.max(sheet.getLastColumn(), SYNC_COL);
    const values = sheet.getRange(1, 1, lastRow, numCols).getValues();
    const totalRow = findTotalRow(values);

    const sheetEntries = [];
    const sheetBySyncId = {};
    const sheetByComposite = {};
    const placeholderByDate = {};
    const lastRowByDate = {};
    let lastDataRow = 1;

    for (let r = 1; r < totalRow - 1; r++) {
      const row = values[r];
      const dateInfo = parseSheetDate(row[0], tz);
      if (!dateInfo) continue;

      const rowNum = r + 1;
      lastRowByDate[dateInfo.iso] = rowNum;
      lastDataRow = rowNum;

      const amount = parseNumber(row[1]);
      const desc = String(row[2] || '').trim();
      const category = String(row[3] || '').trim();
      const paymentMode = String(row[4] || '').trim();
      const rawSyncId = String(row[SYNC_COL - 1] || '').trim();
      const monthScope = year + '_' + (mIdx + 1);
      const syncId = toAppScopedId(monthScope, rawSyncId);

      if (amount === 0 && isPlaceholderDescription(desc)) {
        if (!placeholderByDate[dateInfo.iso]) {
          placeholderByDate[dateInfo.iso] = rowNum;
        }
        continue;
      }

      const compKey = buildCompositeKey(dateInfo.iso, amount, desc);
      const entry = {
        rowNumber: rowNum,
        rawSyncId,
        syncId,
        date: dateInfo.iso,
        amount,
        description: desc,
        category,
        paymentMode,
      };
      sheetEntries.push(entry);
      if (syncId) sheetBySyncId[syncId] = entry;
      if (rawSyncId && rawSyncId !== syncId) sheetBySyncId[rawSyncId] = entry;
      if (!sheetByComposite[compKey]) sheetByComposite[compKey] = [];
      sheetByComposite[compKey].push(entry);
    }

    const monthScope = year + '_' + (mIdx + 1);
    let nextSerial = getMaxSerialNumber(values, SYNC_COL, totalRow);
    const getNextSerial = () => {
      nextSerial += 1;
      return String(nextSerial);
    };

    if (mode === 'pull') {
      // Sheet -> App: never touch columns A–E; assign clean 1,2,3...N serial IDs on blank cells
      sheetEntries.forEach(entry => {
        if (!entry.rawSyncId) {
          const serial = getNextSerial();
          setSyncIdCell(sheet, entry.rowNumber, SYNC_COL, serial);
          entry.rawSyncId = serial;
          entry.syncId = toAppScopedId(monthScope, serial);
        }
        pulled.push(entry);
      });
      return;
    }

    // Push: App -> Sheet
    const monthAppRecords = appByMonth[mIdx] || [];
    const matchedSheetRows = {};

    monthAppRecords.forEach(rec => {
      const dateInfo = parseSheetDate(rec.date);
      if (!dateInfo) return;

      const compKey = buildCompositeKey(dateInfo.iso, rec.amount, rec.description);
      let match = sheetBySyncId[rec.id];
      if (match && matchedSheetRows[match.rowNumber]) {
        match = null;
      }
      if (!match) {
        const candidates = sheetByComposite[compKey] || [];
        const compCandidate = candidates.find(c => !matchedSheetRows[c.rowNumber]);
        if (compCandidate) {
          match = compCandidate;
          if (!match.syncId || String(match.syncId).indexOf('gs_') === 0) {
            setSyncIdCell(sheet, match.rowNumber, SYNC_COL, rec.id);
            match.syncId = rec.id;
          }
        }
      }

      if (match) {
        matchedSheetRows[match.rowNumber] = true;
        const changed =
          Math.abs(match.amount - Number(rec.amount || 0)) > 0.001 ||
          normalizeName(match.description) !== normalizeName(rec.description) ||
          normalizeName(match.category) !== normalizeName(rec.category) ||
          normalizeName(match.paymentMode) !== normalizeName(rec.paymentMode);
        if (changed) {
          sheet.getRange(match.rowNumber, 1, 1, 5).setValues([[
            isoToSheetDateValue(dateInfo.iso, tz),
            Number(rec.amount || 0),
            rec.description,
            rec.category || '',
            rec.paymentMode || '',
          ]]);
          sheet.getRange(match.rowNumber, 1).setNumberFormat('dd-MM-yy');
          updated++;
        }
      } else {
        let targetRow = placeholderByDate[dateInfo.iso];
        if (targetRow) {
          delete placeholderByDate[dateInfo.iso];
        } else {
          const anchor = lastRowByDate[dateInfo.iso] || lastDataRow;
          sheet.insertRowAfter(anchor);
          targetRow = anchor + 1;
          lastRowByDate[dateInfo.iso] = targetRow;
          if (targetRow > lastDataRow) lastDataRow = targetRow;
          Object.keys(lastRowByDate).forEach(k => {
            if (k !== dateInfo.iso && lastRowByDate[k] > anchor) {
              lastRowByDate[k] += 1;
            }
          });
          Object.keys(placeholderByDate).forEach(k => {
            if (placeholderByDate[k] > anchor) {
              placeholderByDate[k] += 1;
            }
          });
        }
        sheet.getRange(targetRow, 1, 1, 5).setValues([[
          isoToSheetDateValue(dateInfo.iso, tz),
          Number(rec.amount || 0),
          rec.description,
          rec.category || '',
          rec.paymentMode || '',
        ]]);
        sheet.getRange(targetRow, 1).setNumberFormat('dd-MM-yy');
        setSyncIdCell(sheet, targetRow, SYNC_COL, toSheetSerialOrRawId(monthScope, rec.id, getNextSerial));
        matchedSheetRows[targetRow] = true;
        pushed++;
      }
    });
  });

  return { ok: true, pulled, pushed, updated };
}

// ---------------------------------------------------------------------------
// 3. Categorized Accounts & Payment Accounts (App -> Sheet Mirror)
//    Categorized columns: A=Date | B=Description | C=Amount Spent | D=Payment Mode | E=Sync ID (hidden)
//    Payment columns:     A=Date | B=Description | C=Amount Spent | D=Category     | E=Sync ID (hidden)
// ---------------------------------------------------------------------------

function handleMirrorSheet(spreadsheetId, appRecords, mode) {
  if (!spreadsheetId) return { ok: false, error: 'Missing spreadsheet ID for ' + mode };
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const tz = ss.getSpreadsheetTimeZone();
  const skipSet = mode === 'category' ? CATEGORY_SKIP_TABS : PAYMENT_SKIP_TABS;
  const SYNC_COL = 5; // Col E (hidden)

  let pushed = 0;
  let updated = 0;

  const grouped = {};
  appRecords.forEach(rec => {
    const tabKey = normalizeName(mode === 'category' ? rec.category : rec.paymentMode);
    if (!tabKey) return;
    if (!grouped[tabKey]) grouped[tabKey] = [];
    grouped[tabKey].push(rec);
  });

  ss.getSheets().forEach(sheet => {
    const tabName = sheet.getName();
    if (skipSet.has(normalizeName(tabName))) return;

    const recs = grouped[normalizeName(tabName)];
    if (!recs || recs.length === 0) return;

    const lastRow = sheet.getLastRow();
    if (lastRow < 1) return;

    ensureHiddenSyncIdColumn(sheet, SYNC_COL);
    const numCols = Math.max(sheet.getLastColumn(), SYNC_COL);
    const values = sheet.getRange(1, 1, lastRow, numCols).getValues();
    const totalRow = findTotalRow(values);

    const existingBySyncId = {};
    const existingByComposite = {};
    const matchedMirrorRows = {};
    let lastDataRow = 1;
    let currentTotalRow = totalRow;

    for (let r = 1; r < totalRow - 1; r++) {
      const row = values[r];
      const dateInfo = parseSheetDate(row[0], tz);
      if (!dateInfo) continue;

      const rowNum = r + 1;
      const desc = String(row[1] || '').trim();
      const amount = parseNumber(row[2]);
      if (amount === 0 && isPlaceholderDescription(desc)) continue;

      lastDataRow = rowNum;
      const syncId = String(row[SYNC_COL - 1] || '').trim();
      const compKey = buildCompositeKey(dateInfo.iso, amount, desc);
      const entry = { rowNumber: rowNum, syncId, date: dateInfo.iso, description: desc, amount, col4: String(row[3] || '').trim() };
      if (syncId) existingBySyncId[syncId] = entry;
      if (!existingByComposite[compKey]) existingByComposite[compKey] = [];
      existingByComposite[compKey].push(entry);
    }

    recs.forEach(rec => {
      const dateInfo = parseSheetDate(rec.date);
      if (!dateInfo) return;

      const col4Value = mode === 'category' ? (rec.paymentMode || '') : (rec.category || '');
      const compKey = buildCompositeKey(dateInfo.iso, rec.amount, rec.description);

      let match = existingBySyncId[rec.id];
      if (match && matchedMirrorRows[match.rowNumber]) {
        match = null;
      }
      if (!match) {
        const candidates = existingByComposite[compKey] || [];
        const candidate = candidates.find(c => !matchedMirrorRows[c.rowNumber]);
        if (candidate) {
          match = candidate;
          if (!match.syncId || String(match.syncId).indexOf('gs_') === 0) {
            setSyncIdCell(sheet, match.rowNumber, SYNC_COL, rec.id);
            match.syncId = rec.id;
          }
        }
      }

      if (match) {
        matchedMirrorRows[match.rowNumber] = true;
        const changed =
          match.date !== dateInfo.iso ||
          normalizeName(match.description) !== normalizeName(rec.description) ||
          Math.abs(match.amount - Number(rec.amount || 0)) > 0.001 ||
          normalizeName(match.col4) !== normalizeName(col4Value);
        if (changed) {
          sheet.getRange(match.rowNumber, 1, 1, 4).setValues([[
            isoToSheetDateValue(dateInfo.iso, tz),
            rec.description,
            Number(rec.amount || 0),
            col4Value,
          ]]);
          sheet.getRange(match.rowNumber, 1).setNumberFormat('dd-MM-yy');
          updated++;
        }
      } else {
        let targetRow = lastDataRow + 1;
        if (targetRow >= currentTotalRow) {
          sheet.insertRowAfter(lastDataRow);
          targetRow = lastDataRow + 1;
          currentTotalRow += 1;
        }
        sheet.getRange(targetRow, 1, 1, 4).setValues([[
          isoToSheetDateValue(dateInfo.iso, tz),
          rec.description,
          Number(rec.amount || 0),
          col4Value,
        ]]);
        sheet.getRange(targetRow, 1).setNumberFormat('dd-MM-yy');
        setSyncIdCell(sheet, targetRow, SYNC_COL, rec.id);
        lastDataRow = targetRow;
        matchedMirrorRows[targetRow] = true;
        pushed++;
      }
    });
  });

  return { ok: true, pushed, updated };
}
