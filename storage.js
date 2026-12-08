(function (global) {
  'use strict';

  const DB_NAME = 'TokoBerasDB';
  const DB_VERSION = 1;
  const LS_FALLBACK_KEY = 'toko_beras_fallback_v1';

  const DEFAULT_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbykhheClj3XGEeqrsB2o4Fs7bbW1_B1-BYQFYbLUbD1ZC7Jl2LqP6qKEYurxcyxhjaL/exec';

  const DEFAULT_SETTINGS = {
    storeName: 'Toko Beras Keluarga',
    storeOwner: 'Kasir Toko Sembako',
    seededProducts: false,
    sheetsUrl: DEFAULT_SHEETS_URL,
    sheetsEnabled: true,
    sheetsConfiguredByUser: false,
    lastSheetsSyncAt: '',
  };

  function getSeedProducts() {
    const berasTiers = [
      { price: 11000, cost: 9800, label: 'Beras 11rb', brand: 'Ekonomis' },
      { price: 12000, cost: 10700, label: 'Beras 12rb', brand: 'Standar' },
      { price: 13000, cost: 11600, label: 'Beras 13rb', brand: 'IR 64' },
      { price: 14000, cost: 12500, label: 'Beras 14rb', brand: 'Pulen Harian' },
      { price: 15000, cost: 13400, label: 'Beras 15rb', brand: 'Ramos' },
      { price: 16000, cost: 14300, label: 'Beras 16rb', brand: 'Setra Ramos' },
      { price: 17000, cost: 15200, label: 'Beras 17rb', brand: 'Pulen Super' },
      { price: 18000, cost: 16000, label: 'Beras 18rb', brand: 'Pandan Wangi' },
      { price: 19000, cost: 16900, label: 'Beras 19rb', brand: 'Premium' },
      { price: 20000, cost: 17800, label: 'Beras 20rb', brand: 'Super Premium' },
    ];

    const products = berasTiers.map((tier, idx) => ({
      id: `beras-${tier.price}`,
      category: 'beras',
      name: tier.label,
      brand: tier.brand,
      unit: 'liter',
      costPrice: tier.cost,
      sellPrice: tier.price,
      isActive: true,
      sortOrder: idx + 1,
    }));

    products.push({
      id: 'telur-negeri',
      category: 'telur',
      name: 'Telur Ayam Negeri',
      brand: 'Agen Telur',
      unit: 'kg',
      costPrice: 23000,
      sellPrice: 25000,
      isActive: true,
      sortOrder: 20,
    });

    products.push(
      {
        id: 'minyak-sunco-1l',
        category: 'minyak',
        name: 'Minyak Sunco 1L',
        brand: 'Sunco',
        unit: 'pcs',
        costPrice: 18200,
        sellPrice: 20000,
        isActive: true,
        sortOrder: 30,
      },
      {
        id: 'minyak-sunco-2l',
        category: 'minyak',
        name: 'Minyak Sunco 2L',
        brand: 'Sunco',
        unit: 'pcs',
        costPrice: 35800,
        sellPrice: 39000,
        isActive: true,
        sortOrder: 31,
      },
      {
        id: 'minyak-kita-1l',
        category: 'minyak',
        name: 'MinyakKita 1L',
        brand: 'MinyakKita',
        unit: 'pcs',
        costPrice: 14500,
        sellPrice: 16000,
        isActive: true,
        sortOrder: 32,
      },
      {
        id: 'minyak-kita-2l',
        category: 'minyak',
        name: 'MinyakKita 2L',
        brand: 'MinyakKita',
        unit: 'pcs',
        costPrice: 28800,
        sellPrice: 31500,
        isActive: true,
        sortOrder: 33,
      }
    );

    return products;
  }

  function toLocalDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  let dbPromise = null;
  let useLocalFallback = false;

  function readFallback() {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // ignore storage parse failure
    }
    return {
      products: [],
      transactions: [],
      priceHistory: [],
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  function writeFallback(data) {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (!global.indexedDB) {
        useLocalFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains('products')) {
            db.createObjectStore('products', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('transactions')) {
            const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
            txStore.createIndex('dateKey', 'dateKey', { unique: false });
            txStore.createIndex('monthKey', 'monthKey', { unique: false });
          }
          if (!db.objectStoreNames.contains('priceHistory')) {
            const phStore = db.createObjectStore('priceHistory', { keyPath: 'id' });
            phStore.createIndex('productId', 'productId', { unique: false });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          useLocalFallback = true;
          resolve(null);
        };
      } catch (_) {
        useLocalFallback = true;
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function idbGetAll(storeName) {
    const db = await openDB();
    if (!db || useLocalFallback) {
      const data = readFallback();
      if (storeName === 'settings') {
        return [{ key: 'app', ...data.settings }];
      }
      return data[storeName] || [];
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, item) {
    const db = await openDB();
    if (!db || useLocalFallback) {
      const data = readFallback();
      if (storeName === 'settings') {
        data.settings = { ...data.settings, ...item };
      } else {
        const list = data[storeName] || [];
        const idx = list.findIndex((x) => x.id === item.id);
        if (idx >= 0) list[idx] = item;
        else list.push(item);
        data[storeName] = list;
      }
      writeFallback(data);
      return item;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbBulkPut(storeName, items) {
    const db = await openDB();
    if (!db || useLocalFallback) {
      const data = readFallback();
      const list = data[storeName] || [];
      items.forEach((item) => {
        const idx = list.findIndex((x) => x.id === item.id);
        if (idx >= 0) list[idx] = item;
        else list.push(item);
      });
      data[storeName] = list;
      writeFallback(data);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach((item) => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbDelete(storeName, id) {
    const db = await openDB();
    if (!db || useLocalFallback) {
      const data = readFallback();
      data[storeName] = (data[storeName] || []).filter((x) => x.id !== id);
      writeFallback(data);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbClear(storeName) {
    const db = await openDB();
    if (!db || useLocalFallback) {
      const data = readFallback();
      if (storeName === 'settings') data.settings = { ...DEFAULT_SETTINGS };
      else data[storeName] = [];
      writeFallback(data);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getSettings() {
    const rows = await idbGetAll('settings');
    const found = rows.find((r) => r.key === 'app');
    if (!found) return { ...DEFAULT_SETTINGS };
    const merged = { ...DEFAULT_SETTINGS, ...found };
    if (!found.sheetsUrl && !found.sheetsConfiguredByUser) {
      merged.sheetsUrl = DEFAULT_SHEETS_URL;
      merged.sheetsEnabled = true;
    }
    return merged;
  }

  async function saveSettings(partial) {
    const current = await getSettings();
    const updated = { ...current, ...partial, key: 'app' };
    await idbPut('settings', updated);
    return updated;
  }

  async function initStorage() {
    await openDB();
    const products = await idbGetAll('products');
    const settings = await getSettings();
    if (products.length === 0 && !settings.seededProducts) {
      await idbBulkPut('products', getSeedProducts());
      await saveSettings({ seededProducts: true });
    }
  }

  async function getProducts() {
    const list = await idbGetAll('products');
    return list.sort((a, b) => (a.sortOrder || 999) - (b.sortOrder || 999) || a.name.localeCompare(b.name));
  }

  async function saveProduct(product) {
    const toSave = {
      ...product,
      id: product.id || uid(product.category || 'prod'),
      costPrice: Number(product.costPrice) || 0,
      sellPrice: Number(product.sellPrice) || 0,
      isActive: product.isActive !== false,
    };
    await idbPut('products', toSave);
    return toSave;
  }

  async function getTransactions() {
    const list = await idbGetAll('transactions');
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async function saveTransaction(tx) {
    const record = {
      ...tx,
      id: tx.id || uid('tx'),
    };
    await idbPut('transactions', record);
    return record;
  }

  async function deleteTransaction(id) {
    await idbDelete('transactions', id);
  }

  async function getPriceHistory() {
    const list = await idbGetAll('priceHistory');
    return list.sort((a, b) => new Date(b.changedAt) - new Date(a.changedAt));
  }

  async function addPriceHistory(entry) {
    const record = {
      ...entry,
      id: entry.id || uid('ph'),
      changedAt: entry.changedAt || new Date().toISOString(),
    };
    await idbPut('priceHistory', record);
    return record;
  }

  async function seedDemoTransactions() {
    const products = await getProducts();
    if (products.length === 0) {
      await idbBulkPut('products', getSeedProducts());
    }
    const activeProducts = (await getProducts()).filter((p) => p.isActive !== false);
    const berasList = activeProducts.filter((p) => p.category === 'beras');
    const telurItem = activeProducts.find((p) => p.category === 'telur');
    const minyakList = activeProducts.filter((p) => p.category === 'minyak');

    const now = new Date();
    const demoTx = [];
    const demoHistory = [];

    // Simulasi fluktuasi harga agen telur selama 60 hari
    const eggPhases = [
      { daysAgoStart: 60, daysAgoEnd: 41, cost: 21500, sell: 23500, note: 'Harga agen stabil rendah' },
      { daysAgoStart: 40, daysAgoEnd: 21, cost: 23000, sell: 25000, note: 'Agen telur naik Rp1.500/kg' },
      { daysAgoStart: 20, daysAgoEnd: 8, cost: 24500, sell: 26500, note: 'Kiriman agen naik menjelang akhir bulan' },
      { daysAgoStart: 7, daysAgoEnd: 0, cost: 23000, sell: 25000, note: 'Harga agen turun kembali normal' },
    ];

    eggPhases.forEach((phase, idx) => {
      if (idx > 0 && telurItem) {
        const prev = eggPhases[idx - 1];
        const d = new Date(now);
        d.setDate(d.getDate() - phase.daysAgoStart);
        demoHistory.push({
          id: `demo-ph-${idx}`,
          productId: telurItem.id,
          productName: telurItem.name,
          oldCost: prev.cost,
          newCost: phase.cost,
          oldSell: prev.sell,
          newSell: phase.sell,
          note: phase.note,
          changedAt: d.toISOString(),
        });
      }
    });

    // Generate 60 hari transaksi dengan tren bertahap naik (~15% lebih ramai di 30 hari terakhir)
    for (let daysAgo = 59; daysAgo >= 0; daysAgo--) {
      const d = new Date(now);
      d.setDate(d.getDate() - daysAgo);
      const dateKey = toLocalDateKey(d);
      const monthKey = dateKey.slice(0, 7);

      const phase = eggPhases.find((p) => daysAgo <= p.daysAgoStart && daysAgo >= p.daysAgoEnd) || eggPhases[3];
      const growthFactor = daysAgo < 30 ? 1.18 : 1.0;
      const txCountToday = Math.max(2, Math.round((3 + ((59 - daysAgo) % 4)) * growthFactor));

      for (let t = 0; t < txCountToday; t++) {
        const items = [];
        // Selalu ada beras atau kombinasi produk
        const berasPick = berasList[(daysAgo + t * 3) % berasList.length];
        if (berasPick) {
          const qtyOptions = [1, 2, 2, 3, 5, 1.5, 4];
          const qty = qtyOptions[(daysAgo + t) % qtyOptions.length];
          items.push({
            productId: berasPick.id,
            productNameSnapshot: berasPick.name,
            categorySnapshot: 'beras',
            unitSnapshot: berasPick.unit,
            qty,
            unitCostSnapshot: berasPick.costPrice,
            unitSellSnapshot: berasPick.sellPrice,
            subtotalRevenue: Math.round(berasPick.sellPrice * qty),
            subtotalCost: Math.round(berasPick.costPrice * qty),
            subtotalProfit: Math.round((berasPick.sellPrice - berasPick.costPrice) * qty),
          });
        }

        if (telurItem && (t % 2 === 0 || daysAgo % 3 === 0)) {
          const eggQtyOptions = [0.5, 1, 1, 1.5, 2];
          const qty = eggQtyOptions[(daysAgo + t) % eggQtyOptions.length];
          items.push({
            productId: telurItem.id,
            productNameSnapshot: telurItem.name,
            categorySnapshot: 'telur',
            unitSnapshot: telurItem.unit,
            qty,
            unitCostSnapshot: phase.cost,
            unitSellSnapshot: phase.sell,
            subtotalRevenue: Math.round(phase.sell * qty),
            subtotalCost: Math.round(phase.cost * qty),
            subtotalProfit: Math.round((phase.sell - phase.cost) * qty),
          });
        }

        if (minyakList.length > 0 && (t % 2 === 1 || daysAgo % 2 === 0)) {
          const minyakPick = minyakList[(daysAgo + t) % minyakList.length];
          const qty = (daysAgo + t) % 4 === 0 ? 2 : 1;
          items.push({
            productId: minyakPick.id,
            productNameSnapshot: minyakPick.name,
            categorySnapshot: 'minyak',
            unitSnapshot: minyakPick.unit,
            qty,
            unitCostSnapshot: minyakPick.costPrice,
            unitSellSnapshot: minyakPick.sellPrice,
            subtotalRevenue: Math.round(minyakPick.sellPrice * qty),
            subtotalCost: Math.round(minyakPick.costPrice * qty),
            subtotalProfit: Math.round((minyakPick.sellPrice - minyakPick.costPrice) * qty),
          });
        }

        const totalRevenue = items.reduce((s, it) => s + it.subtotalRevenue, 0);
        const totalCost = items.reduce((s, it) => s + it.subtotalCost, 0);
        const totalProfit = totalRevenue - totalCost;

        const txDate = new Date(d);
        txDate.setHours(8 + ((t * 2) % 11), (t * 17) % 60, 0, 0);

        const methods = ['Tunai', 'Tunai', 'Tunai', 'QRIS', 'Transfer'];
        demoTx.push({
          id: `demo-tx-${dateKey}-${t}`,
          createdAt: txDate.toISOString(),
          dateKey,
          monthKey,
          items,
          totalRevenue,
          totalCost,
          totalProfit,
          paymentMethod: methods[(daysAgo + t) % methods.length],
          note: t === 0 ? 'Pelanggan pagi' : '',
        });
      }
    }

    await idbBulkPut('transactions', demoTx);
    if (demoHistory.length > 0) {
      await idbBulkPut('priceHistory', demoHistory);
    }
    return demoTx.length;
  }

  async function clearTransactionsOnly() {
    await idbClear('transactions');
    await idbClear('priceHistory');
  }

  async function resetFactory() {
    await idbClear('products');
    await idbClear('transactions');
    await idbClear('priceHistory');
    await idbClear('settings');
    await idbBulkPut('products', getSeedProducts());
    await saveSettings({ ...DEFAULT_SETTINGS, seededProducts: true });
  }

  async function exportAllData() {
    const [products, transactions, priceHistory, settings] = await Promise.all([
      getProducts(),
      getTransactions(),
      getPriceHistory(),
      getSettings(),
    ]);
    return {
      app: 'TokoBerasPOS',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      products,
      transactions,
      priceHistory,
    };
  }

  async function importAllData(payload) {
    if (!payload || !Array.isArray(payload.products) || !Array.isArray(payload.transactions)) {
      throw new Error('Format file backup tidak valid.');
    }
    await idbClear('products');
    await idbClear('transactions');
    await idbClear('priceHistory');
    await idbBulkPut('products', payload.products);
    await idbBulkPut('transactions', payload.transactions);
    if (Array.isArray(payload.priceHistory) && payload.priceHistory.length > 0) {
      await idbBulkPut('priceHistory', payload.priceHistory);
    }
    if (payload.settings) {
      await saveSettings({ ...DEFAULT_SETTINGS, ...payload.settings, seededProducts: true });
    }
  }

  global.TokoStorage = {
    initStorage,
    getSettings,
    saveSettings,
    getProducts,
    saveProduct,
    getTransactions,
    saveTransaction,
    deleteTransaction,
    getPriceHistory,
    addPriceHistory,
    seedDemoTransactions,
    clearTransactionsOnly,
    resetFactory,
    exportAllData,
    importAllData,
    toLocalDateKey,
    uid,
  };
})(window);
