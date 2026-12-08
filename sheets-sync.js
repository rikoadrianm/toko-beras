(function (global) {
  'use strict';

  const QUEUE_KEY = 'toko_beras_sheets_queue_v1';

  const APPS_SCRIPT_CODE = `/**
 * Google Apps Script untuk Auto-Sync Toko Beras Keluarga
 * Tempel seluruh isi file ini ke: Google Sheet -> Ekstensi -> Apps Script
 * Lalu Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 */

function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return jsonResponse({
    ok: true,
    message: 'Koneksi Google Sheets Toko Beras aktif.',
    spreadsheetName: ss.getName(),
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = payload.action || 'ping';
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'ping') {
      ensureSheets(ss);
      return jsonResponse({
        ok: true,
        message: 'Terhubung ke "' + ss.getName() + '"',
        spreadsheetName: ss.getName(),
      });
    }

    if (action === 'upsertTransaction' && payload.transaction) {
      upsertTransactions(ss, [payload.transaction]);
      return jsonResponse({ ok: true, action: action, count: 1 });
    }

    if (action === 'deleteTransaction' && payload.id) {
      deleteTransactionRows(ss, payload.id);
      return jsonResponse({ ok: true, action: action, id: payload.id });
    }

    if (action === 'addPriceHistory' && payload.entry) {
      upsertPriceHistory(ss, [payload.entry]);
      return jsonResponse({ ok: true, action: action });
    }

    if (action === 'syncProducts' && Array.isArray(payload.products)) {
      replaceProducts(ss, payload.products);
      return jsonResponse({ ok: true, action: action, count: payload.products.length });
    }

    if (action === 'syncAll') {
      var txCount = Array.isArray(payload.transactions)
        ? upsertTransactions(ss, payload.transactions)
        : 0;
      var phCount = Array.isArray(payload.priceHistory)
        ? upsertPriceHistory(ss, payload.priceHistory)
        : 0;
      if (Array.isArray(payload.products)) {
        replaceProducts(ss, payload.products);
      }
      return jsonResponse({
        ok: true,
        action: action,
        transactionsSynced: txCount,
        priceHistorySynced: phCount,
      });
    }

    return jsonResponse({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#dcfce7');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureSheets(ss) {
  ensureSheet(ss, 'Transaksi', [
    'ID Transaksi', 'Tanggal', 'Jam', 'Item Terjual', 'Metode Bayar',
    'Total Omzet', 'Total Modal', 'Total Laba', 'Margin (%)', 'Catatan', 'Disinkronkan Pada'
  ]);
  ensureSheet(ss, 'Detail_Item', [
    'ID Transaksi', 'Tanggal', 'Kategori', 'Produk', 'Qty', 'Satuan',
    'Modal Satuan', 'Jual Satuan', 'Subtotal Omzet', 'Subtotal Modal', 'Subtotal Laba'
  ]);
  ensureSheet(ss, 'Riwayat_Harga_Telur', [
    'ID', 'Waktu', 'Produk', 'Modal Lama', 'Modal Baru', 'Jual Lama', 'Jual Baru', 'Catatan'
  ]);
  ensureSheet(ss, 'Daftar_Produk', [
    'ID Produk', 'Kategori', 'Nama Produk', 'Merk', 'Satuan',
    'Harga Modal', 'Harga Jual', 'Margin Rp', 'Status'
  ]);
}

function getExistingIdSet(sheet) {
  var lastRow = sheet.getLastRow();
  var set = {};
  if (lastRow <= 1) return set;
  var vals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    var id = String(vals[i][0] || '').trim();
    if (id) set[id] = true;
  }
  return set;
}

function formatTimeWIB(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Jakarta', 'HH:mm');
}

function formatDateTimeWIB(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
}

function upsertTransactions(ss, transactions) {
  ensureSheets(ss);
  var txSheet = ss.getSheetByName('Transaksi');
  var itemSheet = ss.getSheetByName('Detail_Item');
  var existingTxIds = getExistingIdSet(txSheet);
  var existingItemTxIds = getExistingIdSet(itemSheet);

  var txRows = [];
  var itemRows = [];
  var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

  for (var i = 0; i < transactions.length; i++) {
    var tx = transactions[i];
    if (!tx || !tx.id) continue;
    var items = tx.items || [];
    if (!existingTxIds[tx.id]) {
      var summaryParts = [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        summaryParts.push(it.productNameSnapshot + ' (' + it.qty + ' ' + (it.unitSnapshot || '') + ')');
      }
      var rev = Number(tx.totalRevenue) || 0;
      var cost = Number(tx.totalCost) || 0;
      var prof = Number(tx.totalProfit) || 0;
      var marginPct = rev > 0 ? Number(((prof / rev) * 100).toFixed(1)) : 0;

      txRows.push([
        tx.id, tx.dateKey || '', formatTimeWIB(tx.createdAt),
        summaryParts.join(', '), tx.paymentMethod || 'Tunai',
        rev, cost, prof, marginPct, tx.note || '', nowStr
      ]);
      existingTxIds[tx.id] = true;
    }

    if (!existingItemTxIds[tx.id]) {
      for (var k = 0; k < items.length; k++) {
        var item = items[k];
        itemRows.push([
          tx.id, tx.dateKey || '', item.categorySnapshot || '',
          item.productNameSnapshot || '', Number(item.qty) || 0,
          item.unitSnapshot || '', Number(item.unitCostSnapshot) || 0,
          Number(item.unitSellSnapshot) || 0, Number(item.subtotalRevenue) || 0,
          Number(item.subtotalCost) || 0, Number(item.subtotalProfit) || 0
        ]);
      }
      existingItemTxIds[tx.id] = true;
    }
  }

  if (txRows.length > 0) {
    txSheet.getRange(txSheet.getLastRow() + 1, 1, txRows.length, txRows[0].length).setValues(txRows);
  }
  if (itemRows.length > 0) {
    itemSheet.getRange(itemSheet.getLastRow() + 1, 1, itemRows.length, itemRows[0].length).setValues(itemRows);
  }
  return txRows.length;
}

function deleteRowsById(sheet, targetId) {
  if (!sheet || sheet.getLastRow() <= 1) return;
  var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0] || '').trim() === String(targetId)) {
      sheet.deleteRow(i + 2);
    }
  }
}

function deleteTransactionRows(ss, txId) {
  ensureSheets(ss);
  deleteRowsById(ss.getSheetByName('Transaksi'), txId);
  deleteRowsById(ss.getSheetByName('Detail_Item'), txId);
}

function upsertPriceHistory(ss, entries) {
  ensureSheets(ss);
  var sheet = ss.getSheetByName('Riwayat_Harga_Telur');
  var existingIds = getExistingIdSet(sheet);
  var rows = [];

  for (var i = 0; i < entries.length; i++) {
    var h = entries[i];
    if (!h || !h.id || existingIds[h.id]) continue;
    rows.push([
      h.id, formatDateTimeWIB(h.changedAt), h.productName || '',
      Number(h.oldCost) || 0, Number(h.newCost) || 0,
      Number(h.oldSell) || 0, Number(h.newSell) || 0, h.note || ''
    ]);
    existingIds[h.id] = true;
  }

  if (rows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  }
  return rows.length;
}

function replaceProducts(ss, products) {
  ensureSheets(ss);
  var sheet = ss.getSheetByName('Daftar_Produk');
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
  }
  if (!products || products.length === 0) return;

  var rows = [];
  for (var i = 0; i < products.length; i++) {
    var p = products[i];
    var cost = Number(p.costPrice) || 0;
    var sell = Number(p.sellPrice) || 0;
    rows.push([
      p.id || '', p.category || '', p.name || '', p.brand || '', p.unit || '',
      cost, sell, sell - cost, p.isActive === false ? 'Nonaktif' : 'Aktif'
    ]);
  }
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}`;

  function isValidUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(\?.*)?$/i.test(url.trim());
  }

  function readQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeQueue(list) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(list));
    } catch (_) {
      // ignore storage quota errors
    }
  }

  function clearQueue() {
    writeQueue([]);
  }

  function getPendingCount() {
    return readQueue().length;
  }

  async function postPayload(url, payload) {
    if (!isValidUrl(url)) {
      throw new Error('URL Web App Apps Script tidak valid (harus berakhiran /exec).');
    }
    const res = await fetch(url.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error(`Server Google merespons HTTP ${res.status}`);
    }
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error('Respons Apps Script bukan JSON. Pastikan akses Web App disetel ke "Anyone".');
    }
    if (!json || !json.ok) {
      throw new Error((json && json.error) || 'Gagal menyinkronkan ke Google Sheets.');
    }
    return json;
  }

  async function testConnection(url) {
    return postPayload(url, { action: 'ping' });
  }

  function enqueue(payload) {
    const queue = readQueue();
    queue.push({
      queuedAt: new Date().toISOString(),
      payload,
    });
    writeQueue(queue);
  }

  let isFlushing = false;

  async function flushQueue(settings) {
    if (isFlushing) return { flushed: 0, remaining: getPendingCount() };
    if (!settings || !settings.sheetsEnabled || !isValidUrl(settings.sheetsUrl)) {
      return { flushed: 0, remaining: getPendingCount() };
    }

    const queue = readQueue();
    if (queue.length === 0) return { flushed: 0, remaining: 0 };

    isFlushing = true;
    let flushed = 0;
    try {
      const remaining = [];
      for (let i = 0; i < queue.length; i++) {
        const entry = queue[i];
        try {
          await postPayload(settings.sheetsUrl, entry.payload);
          flushed += 1;
        } catch (err) {
          // Stop on first network failure and keep this + subsequent ops in order
          for (let j = i; j < queue.length; j++) {
            remaining.push(queue[j]);
          }
          writeQueue(remaining);
          return { flushed, remaining: remaining.length, error: err.message };
        }
      }
      writeQueue([]);
      return { flushed, remaining: 0 };
    } finally {
      isFlushing = false;
    }
  }

  async function pushOrQueue(settings, payload) {
    if (!settings || !settings.sheetsEnabled || !isValidUrl(settings.sheetsUrl)) {
      return { status: 'disabled' };
    }
    if (!global.navigator || global.navigator.onLine === false) {
      enqueue(payload);
      return { status: 'queued' };
    }
    try {
      // Flush older queued items first so order is preserved
      await flushQueue(settings);
      if (getPendingCount() > 0) {
        enqueue(payload);
        return { status: 'queued' };
      }
      await postPayload(settings.sheetsUrl, payload);
      return { status: 'synced' };
    } catch (_) {
      enqueue(payload);
      return { status: 'queued' };
    }
  }

  async function syncAll(url, data) {
    const result = await postPayload(url, {
      action: 'syncAll',
      transactions: data.transactions || [],
      priceHistory: data.priceHistory || [],
      products: data.products || [],
    });
    clearQueue();
    return result;
  }

  global.TokoSheetsSync = {
    APPS_SCRIPT_CODE,
    isValidUrl,
    getPendingCount,
    clearQueue,
    testConnection,
    flushQueue,
    pushOrQueue,
    syncAll,
  };
})(window);
