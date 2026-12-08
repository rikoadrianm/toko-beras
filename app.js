(function (global) {
  'use strict';

  const S = global.TokoStorage;
  const P = global.TokoPricing;
  const C = global.TokoCharts;
  const GS = global.TokoSheetsSync;

  const state = {
    page: 'dashboard',
    settings: null,
    products: [],
    transactions: [],
    priceHistory: [],
    dash: {
      category: 'all',
      dailyRange: 30,
      chartType: 'bar',
      year: new Date().getFullYear(),
      donutMetric: 'revenue',
    },
    kasir: {
      category: 'all',
      search: '',
      privacy: false,
      cart: [], // { product, qty }
      paymentMethod: 'Tunai',
    },
    produk: {
      category: 'all',
      search: '',
      showEggHistory: false,
    },
    laporan: {
      tab: 'tx',
      startDate: '',
      endDate: '',
      category: 'all',
    },
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  function formatDateDisplay(isoOrDateKey) {
    if (!isoOrDateKey) return '-';
    const d = isoOrDateKey.length === 10
      ? new Date(`${isoOrDateKey}T00:00:00`)
      : new Date(isoOrDateKey);
    if (Number.isNaN(d.getTime())) return isoOrDateKey;
    return `${d.getDate()} ${P.MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatDateTimeDisplay(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${formatDateDisplay(iso)} ${hh}:${mm}`;
  }

  async function reloadData() {
    const [settings, products, transactions, priceHistory] = await Promise.all([
      S.getSettings(),
      S.getProducts(),
      S.getTransactions(),
      S.getPriceHistory(),
    ]);
    state.settings = settings;
    state.products = products;
    state.transactions = transactions;
    state.priceHistory = priceHistory;
    applySettingsToChrome();
    renderEggTicker();
    renderCurrentPage();
  }

  function applySettingsToChrome() {
    const storeName = (state.settings && state.settings.storeName) || 'Toko Beras Keluarga';
    $('sidebarStoreName').textContent = storeName;
    document.title = `${storeName} — Pencatatan Penjualan`;
    $('settingStoreName').value = storeName;
    $('settingStoreOwner').value = (state.settings && state.settings.storeOwner) || '';
    $('settingSheetsUrl').value = (state.settings && state.settings.sheetsUrl) || '';
    $('settingSheetsEnabled').checked = Boolean(state.settings && state.settings.sheetsEnabled);
    renderSheetsStatus();
  }

  function renderSheetsStatus() {
    if (!GS) return;
    const s = state.settings || {};
    const pending = GS.getPendingCount();
    const valid = GS.isValidUrl(s.sheetsUrl);
    const dot = $('sidebarSheetsDot');
    const txt = $('sidebarSheetsText');
    const box = $('sheetsStatusBox');

    dot.className = 'dot-sheets';
    box.className = 'sheets-status-box';

    if (!valid || !s.sheetsEnabled) {
      txt.textContent = valid ? 'Google Sheets: Nonaktif' : 'Google Sheets: Belum diatur';
      box.textContent = valid
        ? 'Status: URL tersimpan, tetapi Auto-Sync sedang nonaktif.'
        : 'Status: Belum terhubung ke Google Sheets. Klik "Panduan & Salin Script" untuk mulai.';
      return;
    }

    if (pending > 0) {
      dot.classList.add('pending');
      box.classList.add('is-warn');
      txt.textContent = `Google Sheets: ${pending} antrean`;
      box.textContent = `Status: ${pending} perubahan menunggu koneksi internet untuk masuk ke Google Sheets.`;
      return;
    }

    dot.classList.add('ok');
    box.classList.add('is-ok');
    const lastText = s.lastSheetsSyncAt
      ? ` • Terakhir sinkron ${formatDateTimeDisplay(s.lastSheetsSyncAt)}`
      : '';
    txt.textContent = 'Google Sheets: Auto-Sync aktif';
    box.textContent = `Status: Auto-Sync aktif ke Google Sheets${lastText}`;
  }

  async function syncOpInBackground(payload) {
    if (!GS || !state.settings || !state.settings.sheetsEnabled) return;
    const res = await GS.pushOrQueue(state.settings, payload);
    if (res.status === 'synced') {
      state.settings = await S.saveSettings({ lastSheetsSyncAt: new Date().toISOString() });
    } else if (res.status === 'queued') {
      toast('Disimpan lokal — akan otomatis masuk Google Sheets saat online.', 'warn');
    }
    renderSheetsStatus();
  }

  function renderEggTicker() {
    const egg = state.products.find((p) => p.category === 'telur' && p.isActive !== false)
      || state.products.find((p) => p.category === 'telur');
    if (!egg) {
      $('sidebarEggSell').textContent = 'Belum ada item telur';
      $('sidebarEggMargin').textContent = '';
      return;
    }
    const m = P.calcMargin(egg.costPrice, egg.sellPrice);
    $('sidebarEggSell').textContent = `${P.formatRp(egg.sellPrice)} / ${egg.unit}`;
    $('sidebarEggMargin').textContent = `Modal ${P.formatRp(egg.costPrice)} • Margin ${P.formatRp(m.marginRp)}`;
  }

  const PAGE_META = {
    dashboard: {
      title: 'Dashboard Perkembangan Toko',
      sub: 'Pantau omzet, modal, dan keuntungan harian maupun bulanan',
    },
    kasir: {
      title: 'Kasir & Catat Penjualan Harian',
      sub: 'Pilih Beras, Telur, atau Minyak lalu simpan transaksi dengan cepat',
    },
    produk: {
      title: 'Produk, Harga Modal & Margin',
      sub: 'Atur harga jual beras 11rb–20rb, update harga agen telur, serta merk minyak',
    },
    laporan: {
      title: 'Laporan & Riwayat Penjualan',
      sub: 'Lihat rincian transaksi, rekap harian/bulanan, dan ekspor ke Excel/CSV',
    },
    pengaturan: {
      title: 'Pengaturan & Backup Data',
      sub: 'Kelola nama toko, backup file JSON, dan data uji coba',
    },
  };

  function navigateTo(page) {
    state.page = page;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === page);
    });
    document.querySelectorAll('.page').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `page-${page}`);
    });
    const meta = PAGE_META[page] || PAGE_META.dashboard;
    $('pageTitle').textContent = meta.title;
    $('pageSubtitle').textContent = meta.sub;
    renderCurrentPage();
  }

  function renderCurrentPage() {
    if (state.page === 'dashboard') renderDashboard();
    else if (state.page === 'kasir') renderKasir();
    else if (state.page === 'produk') renderProdukPage();
    else if (state.page === 'laporan') renderLaporanPage();
  }

  // ==================== DASHBOARD ====================
  function sumPeriod(txList) {
    let revenue = 0;
    let cost = 0;
    let profit = 0;
    txList.forEach((tx) => {
      revenue += Number(tx.totalRevenue) || 0;
      cost += Number(tx.totalCost) || 0;
      profit += Number(tx.totalProfit) || 0;
    });
    return { count: txList.length, revenue, cost, profit };
  }

  function setTrendPill(el, growth) {
    el.className = 'trend-pill';
    if (growth.direction === 'up') {
      el.classList.add('up');
      el.textContent = `▲ ${growth.label}`;
    } else if (growth.direction === 'down') {
      el.classList.add('down');
      el.textContent = `▼ ${growth.label}`;
    } else {
      el.textContent = growth.label;
    }
  }

  function populateYearOptions() {
    const select = $('dashYearFilter');
    const years = new Set([new Date().getFullYear()]);
    state.transactions.forEach((tx) => {
      if (tx.monthKey) years.add(Number(tx.monthKey.slice(0, 4)));
    });
    const sorted = Array.from(years).sort((a, b) => b - a);
    const prevVal = Number(select.value) || state.dash.year;
    select.innerHTML = sorted
      .map((y) => `<option value="${y}">${y}</option>`)
      .join('');
    if (sorted.includes(prevVal)) {
      state.dash.year = prevVal;
      select.value = String(prevVal);
    } else {
      state.dash.year = sorted[0];
      select.value = String(sorted[0]);
    }
  }

  function renderDashboard() {
    $('demoOnboardingBanner').classList.toggle('hidden', state.transactions.length > 0);
    populateYearOptions();

    const now = new Date();
    const todayKey = S.toLocalDateKey(now);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = S.toLocalDateKey(yesterday);

    const thisMonthKey = todayKey.slice(0, 7);
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthKey = S.toLocalDateKey(prevMonthDate).slice(0, 7);

    const daySum = sumPeriod(state.transactions.filter((t) => t.dateKey === todayKey));
    const prevDaySum = sumPeriod(state.transactions.filter((t) => t.dateKey === yesterdayKey));
    const monthSum = sumPeriod(state.transactions.filter((t) => t.monthKey === thisMonthKey));
    const prevMonthSum = sumPeriod(state.transactions.filter((t) => t.monthKey === prevMonthKey));

    const dayMarginPct = daySum.revenue > 0 ? ((daySum.profit / daySum.revenue) * 100).toFixed(1) : '0.0';
    const monthMarginPct = monthSum.revenue > 0 ? ((monthSum.profit / monthSum.revenue) * 100).toFixed(1) : '0.0';

    $('kpiDayRevenue').textContent = P.formatRp(daySum.revenue);
    $('kpiDayMeta').textContent = `${daySum.count} transaksi • Modal ${P.formatRp(daySum.cost)}`;
    $('kpiDayProfit').textContent = P.formatRp(daySum.profit);
    $('kpiDayMarginPct').textContent = `Margin rata-rata ${dayMarginPct}%`;

    $('kpiMonthRevenue').textContent = P.formatRp(monthSum.revenue);
    $('kpiMonthMeta').textContent = `${monthSum.count} transaksi • Modal ${P.formatRp(monthSum.cost)}`;
    $('kpiMonthProfit').textContent = P.formatRp(monthSum.profit);
    $('kpiMonthMarginPct').textContent = `Margin rata-rata ${monthMarginPct}%`;

    const dayRevGrowth = P.calcGrowth(daySum.revenue, prevDaySum.revenue);
    const dayProfGrowth = P.calcGrowth(daySum.profit, prevDaySum.profit);
    const monthRevGrowth = P.calcGrowth(monthSum.revenue, prevMonthSum.revenue);
    const monthProfGrowth = P.calcGrowth(monthSum.profit, prevMonthSum.profit);

    setTrendPill($('kpiDayRevTrend'), dayRevGrowth);
    setTrendPill($('kpiDayProfTrend'), dayProfGrowth);
    setTrendPill($('kpiMonthRevTrend'), monthRevGrowth);
    setTrendPill($('kpiMonthProfTrend'), monthProfGrowth);

    // Banner Status Kemajuan Toko
    const banner = $('growthStatusBanner');
    const badge = $('growthBadgeIcon');
    const head = $('growthHeadline');
    const sub = $('growthSubline');
    banner.classList.remove('is-down');

    if (state.transactions.length === 0) {
      badge.textContent = '📝';
      head.textContent = 'Siap mencatat penjualan harian toko';
      sub.textContent = 'Setiap transaksi yang Anda simpan otomatis menghitung omzet, modal, laba bersih, dan tren kemajuan toko.';
    } else if (prevMonthSum.revenue === 0) {
      badge.textContent = '🚀';
      head.textContent = `Omzet bulan ini ${P.formatRp(monthSum.revenue)} dengan laba ${P.formatRp(monthSum.profit)}`;
      sub.textContent = `Hari ini tercatat ${daySum.count} transaksi (${P.formatRp(daySum.revenue)}). Perbandingan bulanan akan muncul otomatis setelah ada data bulan sebelumnya.`;
    } else if (monthRevGrowth.direction === 'up') {
      badge.textContent = '📈';
      head.textContent = `Toko Maju! Omzet bulan ini naik ${monthRevGrowth.label} dibanding bulan lalu`;
      sub.textContent = `Laba bulan ini ${P.formatRp(monthSum.profit)} (${monthProfGrowth.label} vs bulan lalu: ${P.formatRp(prevMonthSum.profit)}).`;
    } else if (monthRevGrowth.direction === 'down') {
      banner.classList.add('is-down');
      badge.textContent = '📉';
      head.textContent = `Perlu Perhatian: Omzet bulan ini turun ${monthRevGrowth.label} dibanding bulan lalu`;
      sub.textContent = `Bulan ini ${P.formatRp(monthSum.revenue)} vs bulan lalu ${P.formatRp(prevMonthSum.revenue)}. Cek grafik harian & kontribusi item di bawah.`;
    } else {
      badge.textContent = '📊';
      head.textContent = 'Performa toko stabil dibanding bulan lalu';
      sub.textContent = `Omzet bulan ini ${P.formatRp(monthSum.revenue)} dengan margin rata-rata ${monthMarginPct}%.`;
    }

    // Grafik Harian & Bulanan
    const dailySeries = P.buildDailySeries(
      state.transactions,
      state.dash.dailyRange,
      state.dash.category,
      now
    );
    C.renderSeriesChart($('dailyChartWrap'), dailySeries, { chartType: state.dash.chartType });

    const monthlySeries = P.buildMonthlySeries(
      state.transactions,
      state.dash.year,
      state.dash.category
    );
    C.renderSeriesChart($('monthlyChartWrap'), monthlySeries, { chartType: state.dash.chartType });

    // Donut & Top Products (Bulan ini)
    const breakdown = P.buildCategoryBreakdown(state.transactions, thisMonthKey);
    C.renderDonutChart($('categoryDonutWrap'), $('categoryDonutLegend'), breakdown, state.dash.donutMetric);

    const topProducts = P.buildTopProducts(state.transactions, thisMonthKey).slice(0, 7);
    const topBody = $('topProductsBody');
    if (topProducts.length === 0) {
      topBody.innerHTML = '<tr><td colspan="4" class="text-muted">Belum ada penjualan bulan ini.</td></tr>';
    } else {
      topBody.innerHTML = topProducts
        .map((tp) => `
          <tr>
            <td><strong>${escapeHtml(tp.name)}</strong></td>
            <td class="num">${P.formatQty(tp.qty)} ${escapeHtml(tp.unit)}</td>
            <td class="num">${P.formatRp(tp.revenue)}</td>
            <td class="num text-profit"><strong>${P.formatRp(tp.profit)}</strong></td>
          </tr>
        `)
        .join('');
    }
  }

  // ==================== KASIR HARIAN ====================
  function getQtyPresets(category) {
    if (category === 'beras') return [0.5, 1, 2, 5, 10];
    if (category === 'telur') return [0.25, 0.5, 1, 2, 5];
    return [1, 2, 3, 6];
  }

  function renderKasir() {
    const grid = $('kasirProductGrid');
    const search = state.kasir.search.trim().toLowerCase();
    const activeProducts = state.products.filter((p) => {
      if (p.isActive === false) return false;
      if (state.kasir.category !== 'all' && p.category !== state.kasir.category) return false;
      if (search && !`${p.name} ${p.brand || ''} ${p.category}`.toLowerCase().includes(search)) return false;
      return true;
    });

    if (activeProducts.length === 0) {
      grid.innerHTML = '<div class="card empty-cart">Produk tidak ditemukan atau nonaktif.</div>';
    } else {
      grid.innerHTML = activeProducts
        .map((p) => {
          const meta = P.CATEGORY_META[p.category] || { label: p.category, icon: '📦' };
          const m = P.calcMargin(p.costPrice, p.sellPrice);
          const marginLine = state.kasir.privacy
            ? ''
            : `<div class="prod-tile-margin">Modal ${P.formatRp(p.costPrice)} • Laba ${P.formatRp(m.marginRp)}</div>`;
          return `
            <button type="button" class="prod-tile" data-add-product="${escapeHtml(p.id)}">
              <span class="prod-cat-badge badge-${escapeHtml(p.category)}">${meta.icon} ${meta.label}</span>
              <div class="prod-tile-name">${escapeHtml(p.name)}</div>
              <div class="prod-tile-price">${P.formatRp(p.sellPrice)} <span>/${escapeHtml(p.unit)}</span></div>
              ${marginLine}
            </button>
          `;
        })
        .join('');
    }

    renderCart();
  }

  function addToCart(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    const existing = state.kasir.cart.find((item) => item.product.id === productId);
    if (existing) {
      existing.qty = Math.round((existing.qty + 1) * 100) / 100;
    } else {
      state.kasir.cart.push({ product, qty: 1 });
    }
    renderCart();
  }

  function renderCart() {
    const wrap = $('kasirCartItems');
    const countLabel = $('cartItemCountLabel');
    const cart = state.kasir.cart;

    countLabel.textContent = `${cart.length} item dipilih`;
    $('cartProfitRow').classList.toggle('hidden', state.kasir.privacy);

    if (cart.length === 0) {
      wrap.innerHTML = '<div class="empty-cart"><p>Klik produk di sebelah kiri untuk menambahkan ke transaksi.</p></div>';
      $('cartTotalRevenue').textContent = 'Rp0';
      $('cartTotalProfit').textContent = 'Rp0 (0%)';
      $('saveTransactionBtn').disabled = true;
      $('quickCashButtons').innerHTML = '';
      updateChangeDisplay(0);
      return;
    }

    let totalRevenue = 0;
    let totalCost = 0;

    wrap.innerHTML = cart
      .map((entry, idx) => {
        const p = entry.product;
        const subRev = Math.round(p.sellPrice * entry.qty);
        const subCost = Math.round(p.costPrice * entry.qty);
        totalRevenue += subRev;
        totalCost += subCost;

        const presets = getQtyPresets(p.category)
          .map(
            (val) => `<button type="button" class="preset-chip" data-cart-preset="${idx}" data-val="${val}">${val}</button>`
          )
          .join('');

        return `
          <div class="cart-item">
            <div class="cart-item-top">
              <div>
                <div class="cart-item-title">${escapeHtml(p.name)}</div>
                <div class="cart-item-unit-price">${P.formatRp(p.sellPrice)} / ${escapeHtml(p.unit)}</div>
              </div>
              <button type="button" class="cart-item-remove" data-cart-remove="${idx}" aria-label="Hapus item">&times;</button>
            </div>
            <div class="cart-item-controls">
              <div class="qty-stepper">
                <button type="button" data-cart-step="${idx}" data-delta="-0.5">-</button>
                <input type="number" min="0.01" step="any" value="${entry.qty}" data-cart-input="${idx}" aria-label="Jumlah" />
                <button type="button" data-cart-step="${idx}" data-delta="0.5">+</button>
              </div>
              <div class="cart-item-subtotal">${P.formatRp(subRev)}</div>
            </div>
            <div class="qty-presets">${presets}</div>
          </div>
        `;
      })
      .join('');

    const totalProfit = totalRevenue - totalCost;
    const marginPct = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : '0.0';

    $('cartTotalRevenue').textContent = P.formatRp(totalRevenue);
    $('cartTotalProfit').textContent = `${P.formatRp(totalProfit)} (${marginPct}%)`;
    $('saveTransactionBtn').disabled = false;

    // Quick cash buttons
    const suggestions = Array.from(
      new Set([
        totalRevenue,
        Math.ceil(totalRevenue / 10000) * 10000,
        Math.ceil(totalRevenue / 50000) * 50000,
        100000,
      ])
    )
      .filter((v) => v >= totalRevenue)
      .sort((a, b) => a - b)
      .slice(0, 4);

    $('quickCashButtons').innerHTML = suggestions
      .map(
        (amt, i) => `<button type="button" class="cash-chip" data-cash-amt="${amt}">${i === 0 ? 'Pas ' : ''}${P.formatRp(amt)}</button>`
      )
      .join('');

    updateChangeDisplay(totalRevenue);
  }

  function getCartTotalRevenue() {
    return state.kasir.cart.reduce(
      (sum, entry) => sum + Math.round(entry.product.sellPrice * entry.qty),
      0
    );
  }

  function updateChangeDisplay(totalRevenue) {
    const rev = typeof totalRevenue === 'number' ? totalRevenue : getCartTotalRevenue();
    const received = Number($('kasirCashReceived').value) || 0;
    const changeEl = $('kasirChangeAmount');
    if (!received) {
      changeEl.textContent = 'Rp0';
      changeEl.className = '';
      return;
    }
    const diff = received - rev;
    changeEl.textContent = P.formatRp(diff);
    changeEl.className = diff < 0 ? 'text-danger' : 'text-profit';
  }

  async function submitTransaction() {
    if (state.kasir.cart.length === 0) return;

    const dateVal = $('kasirTxDate').value || S.toLocalDateKey(new Date());
    const now = new Date();
    const todayKey = S.toLocalDateKey(now);
    const txDate =
      dateVal === todayKey
        ? now
        : new Date(`${dateVal}T12:00:00`);

    const items = state.kasir.cart.map((entry) => {
      const p = entry.product;
      const qty = Math.max(0.01, Number(entry.qty) || 0);
      const subtotalRevenue = Math.round(p.sellPrice * qty);
      const subtotalCost = Math.round(p.costPrice * qty);
      return {
        productId: p.id,
        productNameSnapshot: p.name,
        categorySnapshot: p.category,
        unitSnapshot: p.unit,
        qty,
        unitCostSnapshot: p.costPrice,
        unitSellSnapshot: p.sellPrice,
        subtotalRevenue,
        subtotalCost,
        subtotalProfit: subtotalRevenue - subtotalCost,
      };
    });

    const totalRevenue = items.reduce((s, it) => s + it.subtotalRevenue, 0);
    const totalCost = items.reduce((s, it) => s + it.subtotalCost, 0);
    const totalProfit = totalRevenue - totalCost;

    const savedTx = await S.saveTransaction({
      createdAt: txDate.toISOString(),
      dateKey: dateVal,
      monthKey: dateVal.slice(0, 7),
      items,
      totalRevenue,
      totalCost,
      totalProfit,
      paymentMethod: state.kasir.paymentMethod,
      note: $('kasirNote').value.trim(),
    });

    state.kasir.cart = [];
    $('kasirCashReceived').value = '';
    $('kasirNote').value = '';
    toast(`Transaksi ${P.formatRp(totalRevenue)} tersimpan!`);
    await reloadData();
    syncOpInBackground({ action: 'upsertTransaction', transaction: savedTx });
  }

  // ==================== PRODUK, MODAL & HARGA AGEN TELUR ====================
  function renderProdukPage() {
    populateEggAgentPanel();
    renderEggHistoryTable();
    renderProductsTable();
  }

  function populateEggAgentPanel() {
    const eggItems = state.products.filter((p) => p.category === 'telur');
    const select = $('eggSelectProduct');
    if (eggItems.length === 0) {
      select.innerHTML = '<option value="">Belum ada item telur</option>';
      return;
    }
    const prevId = select.value;
    select.innerHTML = eggItems
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)}</option>`)
      .join('');
    if (eggItems.some((e) => e.id === prevId)) select.value = prevId;

    const chosen = eggItems.find((e) => e.id === select.value) || eggItems[0];
    $('eggCostInput').value = chosen.costPrice;
    $('eggSellInput').value = chosen.sellPrice;
    const m = P.calcMargin(chosen.costPrice, chosen.sellPrice);
    $('eggMarginRpInput').value = m.marginRp;
    $('eggMarginPctInput').value = m.marginPct.toFixed(1);
    updateEggPreviewText(chosen.costPrice, chosen.sellPrice);
  }

  function updateEggPreviewText(cost, sell) {
    const m = P.calcMargin(cost, sell);
    const el = $('eggMarginPreviewText');
    el.textContent = `${P.formatRp(m.marginRp)}/kg (${m.marginPct.toFixed(1)}%)`;
    el.style.color = m.isLoss ? '#dc2626' : '#78350f';
  }

  function recalcEggForm(source) {
    const cost = Number($('eggCostInput').value) || 0;
    const mode = $('eggCalcMode').value;
    const roundStep = Number($('eggRoundMode').value) || 0;

    $('eggMarginRpField').classList.toggle('hidden', mode !== 'marginRp');
    $('eggMarginPctField').classList.toggle('hidden', mode !== 'marginPct');

    if (mode === 'marginRp' && source !== 'sell') {
      const targetRp = Number($('eggMarginRpInput').value) || 0;
      const sell = P.calcSellFromMarginRp(cost, targetRp, roundStep);
      $('eggSellInput').value = sell;
      const m = P.calcMargin(cost, sell);
      $('eggMarginPctInput').value = m.marginPct.toFixed(1);
    } else if (mode === 'marginPct' && source !== 'sell') {
      const targetPct = Number($('eggMarginPctInput').value) || 0;
      const sell = P.calcSellFromMarginPct(cost, targetPct, roundStep);
      $('eggSellInput').value = sell;
      const m = P.calcMargin(cost, sell);
      $('eggMarginRpInput').value = m.marginRp;
    } else {
      const sell = Number($('eggSellInput').value) || 0;
      const m = P.calcMargin(cost, sell);
      $('eggMarginRpInput').value = m.marginRp;
      $('eggMarginPctInput').value = m.marginPct.toFixed(1);
    }

    updateEggPreviewText(cost, Number($('eggSellInput').value) || 0);
  }

  function renderEggHistoryTable() {
    const box = $('eggHistoryBox');
    box.classList.toggle('hidden', !state.produk.showEggHistory);
    const body = $('eggHistoryBody');
    const eggIds = new Set(state.products.filter((p) => p.category === 'telur').map((p) => p.id));
    const list = state.priceHistory.filter((h) => eggIds.has(h.productId));

    if (list.length === 0) {
      body.innerHTML = '<tr><td colspan="5" class="text-muted">Belum ada riwayat perubahan harga agen telur.</td></tr>';
      return;
    }

    body.innerHTML = list
      .slice(0, 20)
      .map(
        (h) => `
        <tr>
          <td>${formatDateTimeDisplay(h.changedAt)}</td>
          <td><strong>${escapeHtml(h.productName || 'Telur')}</strong></td>
          <td class="num">${P.formatRp(h.oldCost)} &rarr; <strong>${P.formatRp(h.newCost)}</strong></td>
          <td class="num">${P.formatRp(h.oldSell)} &rarr; <strong>${P.formatRp(h.newSell)}</strong></td>
          <td>${escapeHtml(h.note || '-')}</td>
        </tr>
      `
      )
      .join('');
  }

  function renderProductsTable() {
    const body = $('productsTableBody');
    const search = state.produk.search.trim().toLowerCase();
    const list = state.products.filter((p) => {
      if (state.produk.category !== 'all' && p.category !== state.produk.category) return false;
      if (search && !`${p.name} ${p.brand || ''} ${p.category}`.toLowerCase().includes(search)) return false;
      return true;
    });

    if (list.length === 0) {
      body.innerHTML = '<tr><td colspan="9" class="text-muted">Tidak ada produk yang cocok.</td></tr>';
      return;
    }

    body.innerHTML = list
      .map((p) => {
        const meta = P.CATEGORY_META[p.category] || { label: p.category, icon: '📦' };
        const m = P.calcMargin(p.costPrice, p.sellPrice);
        const active = p.isActive !== false;
        return `
          <tr>
            <td>
              <strong>${escapeHtml(p.name)}</strong>
              ${p.brand ? `<div class="text-muted" style="font-size:12px">${escapeHtml(p.brand)}</div>` : ''}
            </td>
            <td><span class="prod-cat-badge badge-${escapeHtml(p.category)}">${meta.icon} ${meta.label}</span></td>
            <td>${escapeHtml(p.unit)}</td>
            <td class="num">${P.formatRp(p.costPrice)}</td>
            <td class="num"><strong>${P.formatRp(p.sellPrice)}</strong></td>
            <td class="num ${m.isLoss ? 'text-danger' : 'text-profit'}"><strong>${P.formatRp(m.marginRp)}</strong></td>
            <td class="num">${m.marginPct.toFixed(1)}%</td>
            <td>
              <span class="status-pill ${active ? 'status-active' : 'status-inactive'}">
                ${active ? 'Aktif' : 'Nonaktif'}
              </span>
            </td>
            <td class="num" style="white-space:nowrap">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
              <button type="button" class="btn btn-ghost btn-sm" data-toggle-prod="${escapeHtml(p.id)}">
                ${active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function openProductModal(product) {
    const isEdit = Boolean(product);
    $('productModalTitle').textContent = isEdit ? `Edit Produk: ${product.name}` : 'Tambah Produk Baru';
    $('prodId').value = isEdit ? product.id : '';
    $('prodCategory').value = isEdit ? product.category : 'beras';
    $('prodUnit').value = isEdit ? product.unit : 'liter';
    $('prodName').value = isEdit ? product.name : '';
    $('prodBrand').value = isEdit ? (product.brand || '') : '';
    $('prodCost').value = isEdit ? product.costPrice : '';
    $('prodSell').value = isEdit ? product.sellPrice : '';
    $('prodTargetMarginPct').value = '';
    updateProductModalMarginPreview();
    $('productModal').classList.remove('hidden');
  }

  function closeProductModal() {
    $('productModal').classList.add('hidden');
  }

  function updateProductModalMarginPreview() {
    const cost = Number($('prodCost').value) || 0;
    const sell = Number($('prodSell').value) || 0;
    const m = P.calcMargin(cost, sell);
    const box = $('prodMarginLiveBox');
    box.classList.toggle('is-loss', m.isLoss);
    $('prodMarginPreview').textContent = `${P.formatRp(m.marginRp)} (${m.marginPct.toFixed(1)}%)`;
  }

  // ==================== LAPORAN & EKSPOR ====================
  function getFilteredReportRows() {
    const start = state.laporan.startDate;
    const end = state.laporan.endDate;
    const cat = state.laporan.category;

    const filteredTx = [];
    state.transactions.forEach((tx) => {
      if (start && tx.dateKey < start) return;
      if (end && tx.dateKey > end) return;
      const m = P.extractTxMetrics(tx, cat);
      if (!m.matched) return;
      filteredTx.push({
        tx,
        revenue: m.revenue,
        cost: m.cost,
        profit: m.profit,
      });
    });

    return filteredTx;
  }

  function renderLaporanPage() {
    const rows = getFilteredReportRows();
    let sumRev = 0;
    let sumCost = 0;
    let sumProfit = 0;
    rows.forEach((r) => {
      sumRev += r.revenue;
      sumCost += r.cost;
      sumProfit += r.profit;
    });
    const avgMargin = sumRev > 0 ? ((sumProfit / sumRev) * 100).toFixed(1) : '0.0';

    $('repSumCount').textContent = `${rows.length}x`;
    $('repSumRevenue').textContent = P.formatRp(sumRev);
    $('repSumCost').textContent = P.formatRp(sumCost);
    $('repSumProfit').textContent = P.formatRp(sumProfit);
    $('repSumMargin').textContent = `${avgMargin}%`;

    const container = $('reportTableContainer');
    if (state.laporan.tab === 'tx') {
      renderTxHistoryTable(container, rows);
    } else if (state.laporan.tab === 'daily') {
      renderDailyRecapTable(container, rows);
    } else {
      renderMonthlyRecapTable(container, rows);
    }
  }

  function renderTxHistoryTable(container, rows) {
    if (rows.length === 0) {
      container.innerHTML = '<div class="empty-cart">Tidak ada transaksi pada filter ini.</div>';
      return;
    }
    const htmlRows = rows
      .map(({ tx, revenue, cost, profit }) => {
        const itemsSummary = (tx.items || [])
          .filter((it) => state.laporan.category === 'all' || it.categorySnapshot === state.laporan.category)
          .map((it) => `${escapeHtml(it.productNameSnapshot)} (${P.formatQty(it.qty)} ${escapeHtml(it.unitSnapshot)})`)
          .join(', ');
        return `
          <tr>
            <td style="white-space:nowrap">${formatDateTimeDisplay(tx.createdAt)}</td>
            <td>
              <div>${itemsSummary}</div>
              ${tx.note ? `<div class="text-muted" style="font-size:12px">Catatan: ${escapeHtml(tx.note)}</div>` : ''}
            </td>
            <td>${escapeHtml(tx.paymentMethod || 'Tunai')}</td>
            <td class="num">${P.formatRp(revenue)}</td>
            <td class="num">${P.formatRp(cost)}</td>
            <td class="num text-profit"><strong>${P.formatRp(profit)}</strong></td>
            <td class="num" style="white-space:nowrap">
              <button type="button" class="btn btn-secondary btn-sm" data-view-tx="${escapeHtml(tx.id)}">Detail</button>
              <button type="button" class="btn btn-ghost btn-sm text-danger" data-del-tx="${escapeHtml(tx.id)}">Hapus</button>
            </td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Tanggal &amp; Jam</th>
            <th>Item Terjual</th>
            <th>Bayar</th>
            <th class="num">Omzet</th>
            <th class="num">Modal</th>
            <th class="num">Laba</th>
            <th class="num">Aksi</th>
          </tr>
        </thead>
        <tbody>${htmlRows}</tbody>
      </table>
    `;
  }

  function groupReportRows(rows, keyFn) {
    const map = new Map();
    rows.forEach((r) => {
      const k = keyFn(r.tx);
      const cur = map.get(k) || { key: k, count: 0, revenue: 0, cost: 0, profit: 0 };
      cur.count += 1;
      cur.revenue += r.revenue;
      cur.cost += r.cost;
      cur.profit += r.profit;
      map.set(k, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }

  function renderDailyRecapTable(container, rows) {
    const daily = groupReportRows(rows, (tx) => tx.dateKey);
    if (daily.length === 0) {
      container.innerHTML = '<div class="empty-cart">Belum ada rekap harian pada filter ini.</div>';
      return;
    }
    const htmlRows = daily
      .map((d) => {
        const pct = d.revenue > 0 ? ((d.profit / d.revenue) * 100).toFixed(1) : '0.0';
        return `
          <tr>
            <td><strong>${formatDateDisplay(d.key)}</strong></td>
            <td class="num">${d.count}x</td>
            <td class="num">${P.formatRp(d.revenue)}</td>
            <td class="num">${P.formatRp(d.cost)}</td>
            <td class="num text-profit"><strong>${P.formatRp(d.profit)}</strong></td>
            <td class="num">${pct}%</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Tanggal</th>
            <th class="num">Transaksi</th>
            <th class="num">Omzet</th>
            <th class="num">Modal</th>
            <th class="num">Laba Bersih</th>
            <th class="num">Margin %</th>
          </tr>
        </thead>
        <tbody>${htmlRows}</tbody>
      </table>
    `;
  }

  function renderMonthlyRecapTable(container, rows) {
    const monthly = groupReportRows(rows, (tx) => tx.monthKey);
    if (monthly.length === 0) {
      container.innerHTML = '<div class="empty-cart">Belum ada rekap bulanan pada filter ini.</div>';
      return;
    }
    const htmlRows = monthly
      .map((m, idx) => {
        const pct = m.revenue > 0 ? ((m.profit / m.revenue) * 100).toFixed(1) : '0.0';
        const prev = monthly[idx + 1];
        const growth = prev ? P.calcGrowth(m.revenue, prev.revenue) : { label: '—', direction: 'flat' };
        const [yr, mo] = m.key.split('-');
        const label = `${P.MONTH_NAMES_ID[Number(mo) - 1] || mo} ${yr}`;
        return `
          <tr>
            <td><strong>${label}</strong></td>
            <td class="num">${m.count}x</td>
            <td class="num">${P.formatRp(m.revenue)}</td>
            <td class="num">${P.formatRp(m.cost)}</td>
            <td class="num text-profit"><strong>${P.formatRp(m.profit)}</strong></td>
            <td class="num">${pct}%</td>
            <td class="num">${growth.label}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Bulan</th>
            <th class="num">Transaksi</th>
            <th class="num">Omzet</th>
            <th class="num">Modal</th>
            <th class="num">Laba Bersih</th>
            <th class="num">Margin %</th>
            <th class="num">Tren Omzet</th>
          </tr>
        </thead>
        <tbody>${htmlRows}</tbody>
      </table>
    `;
  }

  function exportReportCsv() {
    const rows = getFilteredReportRows();
    if (rows.length === 0) {
      toast('Tidak ada data untuk diekspor.', 'warn');
      return;
    }

    const csvEscape = (val) => `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
    let lines = [];
    let filename = 'laporan-toko-beras.csv';

    if (state.laporan.tab === 'tx') {
      filename = `transaksi-toko-${S.toLocalDateKey(new Date())}.csv`;
      lines.push(['Tanggal', 'Jam', 'Item', 'Metode', 'Omzet', 'Modal', 'Laba', 'Catatan'].map(csvEscape).join(','));
      rows.forEach(({ tx, revenue, cost, profit }) => {
        const d = new Date(tx.createdAt);
        const jam = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const items = (tx.items || []).map((i) => `${i.productNameSnapshot} (${i.qty} ${i.unitSnapshot})`).join('; ');
        lines.push([tx.dateKey, jam, items, tx.paymentMethod || 'Tunai', revenue, cost, profit, tx.note || ''].map(csvEscape).join(','));
      });
    } else if (state.laporan.tab === 'daily') {
      filename = `rekap-harian-${S.toLocalDateKey(new Date())}.csv`;
      const daily = groupReportRows(rows, (tx) => tx.dateKey);
      lines.push(['Tanggal', 'Jumlah Transaksi', 'Omzet', 'Modal', 'Laba Bersih', 'Margin (%)'].map(csvEscape).join(','));
      daily.forEach((d) => {
        const pct = d.revenue > 0 ? ((d.profit / d.revenue) * 100).toFixed(1) : '0.0';
        lines.push([d.key, d.count, d.revenue, d.cost, d.profit, pct].map(csvEscape).join(','));
      });
    } else {
      filename = `rekap-bulanan-${S.toLocalDateKey(new Date())}.csv`;
      const monthly = groupReportRows(rows, (tx) => tx.monthKey);
      lines.push(['Bulan', 'Jumlah Transaksi', 'Omzet', 'Modal', 'Laba Bersih', 'Margin (%)'].map(csvEscape).join(','));
      monthly.forEach((m) => {
        const pct = m.revenue > 0 ? ((m.profit / m.revenue) * 100).toFixed(1) : '0.0';
        lines.push([m.key, m.count, m.revenue, m.cost, m.profit, pct].map(csvEscape).join(','));
      });
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, filename);
    toast('File CSV berhasil diunduh.');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showTxDetailModal(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    const itemRows = (tx.items || [])
      .map(
        (it) => `
        <tr>
          <td>${escapeHtml(it.productNameSnapshot)}</td>
          <td class="num">${P.formatQty(it.qty)} ${escapeHtml(it.unitSnapshot)}</td>
          <td class="num">${P.formatRp(it.unitCostSnapshot)}</td>
          <td class="num">${P.formatRp(it.unitSellSnapshot)}</td>
          <td class="num">${P.formatRp(it.subtotalRevenue)}</td>
          <td class="num text-profit"><strong>${P.formatRp(it.subtotalProfit)}</strong></td>
        </tr>
      `
      )
      .join('');

    $('txDetailContent').innerHTML = `
      <p style="margin:0 0 10px">
        <strong>Waktu:</strong> ${formatDateTimeDisplay(tx.createdAt)}<br/>
        <strong>Pembayaran:</strong> ${escapeHtml(tx.paymentMethod || 'Tunai')}<br/>
        ${tx.note ? `<strong>Catatan:</strong> ${escapeHtml(tx.note)}` : ''}
      </p>
      <div class="table-responsive">
        <table class="data-table compact">
          <thead>
            <tr>
              <th>Produk</th>
              <th class="num">Qty</th>
              <th class="num">Modal</th>
              <th class="num">Jual</th>
              <th class="num">Subtotal</th>
              <th class="num">Laba</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>
      </div>
      <div style="margin-top:12px;display:flex;justify-content:space-between;font-weight:700">
        <span>Total Omzet: ${P.formatRp(tx.totalRevenue)}</span>
        <span class="text-profit">Total Laba: ${P.formatRp(tx.totalProfit)}</span>
      </div>
    `;
    $('txDetailModal').classList.remove('hidden');
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    // Nav & shortcut buttons
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.page));
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.goto));
    });
    $('quickKasirBtn').addEventListener('click', () => navigateTo('kasir'));

    // Dashboard controls
    $('dashCategoryFilter').addEventListener('change', (e) => {
      state.dash.category = e.target.value;
      renderDashboard();
    });
    $('dashDailyRange').addEventListener('change', (e) => {
      state.dash.dailyRange = Number(e.target.value) || 30;
      renderDashboard();
    });
    $('dashChartType').addEventListener('change', (e) => {
      state.dash.chartType = e.target.value;
      renderDashboard();
    });
    $('dashYearFilter').addEventListener('change', (e) => {
      state.dash.year = Number(e.target.value) || new Date().getFullYear();
      renderDashboard();
    });
    $('donutMetricToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-metric]');
      if (!btn) return;
      state.dash.donutMetric = btn.dataset.metric;
      $('donutMetricToggle').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderDashboard();
    });

    $('bannerLoadDemoBtn').addEventListener('click', async () => {
      const count = await S.seedDemoTransactions();
      toast(`Berhasil mengisi ${count} transaksi contoh selama 60 hari!`);
      await reloadData();
    });

    // Kasir controls
    $('kasirCategoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.kasir.category = btn.dataset.cat;
      $('kasirCategoryTabs').querySelectorAll('.tab-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderKasir();
    });
    $('kasirSearch').addEventListener('input', (e) => {
      state.kasir.search = e.target.value;
      renderKasir();
    });
    $('kasirPrivacyToggle').addEventListener('change', (e) => {
      state.kasir.privacy = e.target.checked;
      renderKasir();
    });
    $('kasirProductGrid').addEventListener('click', (e) => {
      const tile = e.target.closest('[data-add-product]');
      if (!tile) return;
      addToCart(tile.dataset.addProduct);
    });
    $('kasirCartItems').addEventListener('click', (e) => {
      const rem = e.target.closest('[data-cart-remove]');
      if (rem) {
        state.kasir.cart.splice(Number(rem.dataset.cartRemove), 1);
        renderCart();
        return;
      }
      const stepBtn = e.target.closest('[data-cart-step]');
      if (stepBtn) {
        const idx = Number(stepBtn.dataset.cartStep);
        const delta = Number(stepBtn.dataset.delta);
        const item = state.kasir.cart[idx];
        if (!item) return;
        const nextQty = Math.round((item.qty + delta) * 100) / 100;
        if (nextQty <= 0) state.kasir.cart.splice(idx, 1);
        else item.qty = nextQty;
        renderCart();
        return;
      }
      const presetBtn = e.target.closest('[data-cart-preset]');
      if (presetBtn) {
        const idx = Number(presetBtn.dataset.cartPreset);
        const val = Number(presetBtn.dataset.val);
        if (state.kasir.cart[idx]) {
          state.kasir.cart[idx].qty = val;
          renderCart();
        }
      }
    });
    $('kasirCartItems').addEventListener('change', (e) => {
      const input = e.target.closest('[data-cart-input]');
      if (!input) return;
      const idx = Number(input.dataset.cartInput);
      const val = Number(input.value);
      if (!state.kasir.cart[idx]) return;
      if (val <= 0 || Number.isNaN(val)) state.kasir.cart.splice(idx, 1);
      else state.kasir.cart[idx].qty = val;
      renderCart();
    });
    $('clearCartBtn').addEventListener('click', () => {
      state.kasir.cart = [];
      renderCart();
    });
    $('kasirPaymentMethod').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-method]');
      if (!btn) return;
      state.kasir.paymentMethod = btn.dataset.method;
      $('kasirPaymentMethod').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('kasirCashCalc').classList.toggle('hidden', state.kasir.paymentMethod !== 'Tunai');
    });
    $('kasirCashReceived').addEventListener('input', () => updateChangeDisplay());
    $('quickCashButtons').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cash-amt]');
      if (!chip) return;
      $('kasirCashReceived').value = chip.dataset.cashAmt;
      updateChangeDisplay();
    });
    $('saveTransactionBtn').addEventListener('click', submitTransaction);

    // Produk & Egg Agent Panel
    $('eggSelectProduct').addEventListener('change', populateEggAgentPanel);
    $('eggCalcMode').addEventListener('change', () => recalcEggForm('mode'));
    $('eggRoundMode').addEventListener('change', () => recalcEggForm('round'));
    $('eggCostInput').addEventListener('input', () => recalcEggForm('cost'));
    $('eggMarginRpInput').addEventListener('input', () => recalcEggForm('marginRp'));
    $('eggMarginPctInput').addEventListener('input', () => recalcEggForm('marginPct'));
    $('eggSellInput').addEventListener('input', () => recalcEggForm('sell'));

    $('toggleEggHistoryBtn').addEventListener('click', () => {
      state.produk.showEggHistory = !state.produk.showEggHistory;
      $('toggleEggHistoryBtn').textContent = state.produk.showEggHistory
        ? 'Sembunyikan Riwayat Agen'
        : 'Lihat Riwayat Harga Agen';
      renderEggHistoryTable();
    });

    $('eggAgentForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const prodId = $('eggSelectProduct').value;
      const product = state.products.find((p) => p.id === prodId);
      if (!product) return;
      const newCost = Number($('eggCostInput').value);
      const newSell = Number($('eggSellInput').value);
      if (Number.isNaN(newCost) || newCost < 0 || Number.isNaN(newSell) || newSell < 0) {
        toast('Harga modal dan harga jual harus berupa angka 0 atau lebih.', 'error');
        return;
      }
      const note = $('eggNoteInput').value.trim() || 'Update harga agen telur';

      const savedHistory = await S.addPriceHistory({
        productId: product.id,
        productName: product.name,
        oldCost: product.costPrice,
        newCost,
        oldSell: product.sellPrice,
        newSell,
        note,
      });

      await S.saveProduct({
        ...product,
        costPrice: newCost,
        sellPrice: newSell,
      });

      $('eggNoteInput').value = '';
      toast(`Harga ${product.name} diperbarui: Jual ${P.formatRp(newSell)}/kg`);
      await reloadData();
      await syncOpInBackground({ action: 'addPriceHistory', entry: savedHistory });
      await syncOpInBackground({ action: 'syncProducts', products: state.products });
    });

    $('prodCategoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.produk.category = btn.dataset.cat;
      $('prodCategoryTabs').querySelectorAll('.tab-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderProductsTable();
    });
    $('prodSearchInput').addEventListener('input', (e) => {
      state.produk.search = e.target.value;
      renderProductsTable();
    });
    $('addProductBtn').addEventListener('click', () => openProductModal(null));
    $('closeProductModalBtn').addEventListener('click', closeProductModal);
    $('cancelProductModalBtn').addEventListener('click', closeProductModal);

    $('prodCost').addEventListener('input', () => {
      const pct = Number($('prodTargetMarginPct').value);
      if ($('prodTargetMarginPct').value !== '' && pct >= 0) {
        $('prodSell').value = P.calcSellFromMarginPct(Number($('prodCost').value) || 0, pct, 100);
      }
      updateProductModalMarginPreview();
    });
    $('prodSell').addEventListener('input', () => {
      $('prodTargetMarginPct').value = '';
      updateProductModalMarginPreview();
    });
    $('prodTargetMarginPct').addEventListener('input', (e) => {
      if (e.target.value === '') return;
      const cost = Number($('prodCost').value) || 0;
      $('prodSell').value = P.calcSellFromMarginPct(cost, Number(e.target.value) || 0, 100);
      updateProductModalMarginPreview();
    });
    $('prodCategory').addEventListener('change', (e) => {
      if (!$('prodId').value) {
        $('prodUnit').value = e.target.value === 'beras' ? 'liter' : e.target.value === 'telur' ? 'kg' : 'pcs';
      }
    });

    $('productForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('prodId').value;
      const existing = id ? state.products.find((p) => p.id === id) : null;
      const newCost = Number($('prodCost').value) || 0;
      const newSell = Number($('prodSell').value) || 0;

      if (existing && (existing.costPrice !== newCost || existing.sellPrice !== newSell)) {
        await S.addPriceHistory({
          productId: existing.id,
          productName: $('prodName').value.trim(),
          oldCost: existing.costPrice,
          newCost,
          oldSell: existing.sellPrice,
          newSell,
          note: 'Edit harga produk',
        });
      }

      await S.saveProduct({
        ...(existing || {}),
        id: id || undefined,
        category: $('prodCategory').value,
        unit: $('prodUnit').value.trim(),
        name: $('prodName').value.trim(),
        brand: $('prodBrand').value.trim(),
        costPrice: newCost,
        sellPrice: newSell,
        isActive: existing ? existing.isActive !== false : true,
        sortOrder: existing ? existing.sortOrder : state.products.length + 1,
      });

      closeProductModal();
      toast('Data produk tersimpan.');
      await reloadData();
      syncOpInBackground({ action: 'syncProducts', products: state.products });
    });

    $('productsTableBody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-prod]');
      if (editBtn) {
        const prod = state.products.find((p) => p.id === editBtn.dataset.editProd);
        if (prod) openProductModal(prod);
        return;
      }
      const toggleBtn = e.target.closest('[data-toggle-prod]');
      if (toggleBtn) {
        const prod = state.products.find((p) => p.id === toggleBtn.dataset.toggleProd);
        if (!prod) return;
        await S.saveProduct({ ...prod, isActive: prod.isActive === false });
        toast(prod.isActive === false ? `${prod.name} diaktifkan.` : `${prod.name} dinonaktifkan.`);
        await reloadData();
        syncOpInBackground({ action: 'syncProducts', products: state.products });
      }
    });

    // Laporan
    $('reportViewTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      state.laporan.tab = btn.dataset.tab;
      $('reportViewTabs').querySelectorAll('.tab-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderLaporanPage();
    });
    $('repStartDate').addEventListener('change', (e) => {
      state.laporan.startDate = e.target.value;
      renderLaporanPage();
    });
    $('repEndDate').addEventListener('change', (e) => {
      state.laporan.endDate = e.target.value;
      renderLaporanPage();
    });
    $('repCatFilter').addEventListener('change', (e) => {
      state.laporan.category = e.target.value;
      renderLaporanPage();
    });
    $('exportCsvBtn').addEventListener('click', exportReportCsv);

    $('reportTableContainer').addEventListener('click', async (e) => {
      const viewBtn = e.target.closest('[data-view-tx]');
      if (viewBtn) {
        showTxDetailModal(viewBtn.dataset.viewTx);
        return;
      }
      const delBtn = e.target.closest('[data-del-tx]');
      if (delBtn) {
        if (!confirm('Hapus transaksi ini dari catatan?')) return;
        const deletedId = delBtn.dataset.delTx;
        await S.deleteTransaction(deletedId);
        toast('Transaksi dihapus.');
        await reloadData();
        syncOpInBackground({ action: 'deleteTransaction', id: deletedId });
      }
    });
    $('closeTxDetailBtn').addEventListener('click', () => $('txDetailModal').classList.add('hidden'));

    // Pengaturan
    $('sheetsSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = $('settingSheetsUrl').value.trim();
      const enabled = $('settingSheetsEnabled').checked;
      if (enabled && !GS.isValidUrl(url)) {
        toast('URL Web App Apps Script harus valid dan berakhiran /exec.', 'error');
        return;
      }
      state.settings = await S.saveSettings({
        sheetsUrl: url,
        sheetsEnabled: enabled,
        sheetsConfiguredByUser: true,
      });
      toast(enabled ? 'Auto-Sync Google Sheets diaktifkan.' : 'Pengaturan Google Sheets disimpan.');
      renderSheetsStatus();
      if (enabled && GS.getPendingCount() > 0) {
        const res = await GS.flushQueue(state.settings);
        if (res.flushed > 0) {
          state.settings = await S.saveSettings({ lastSheetsSyncAt: new Date().toISOString() });
          toast(`${res.flushed} antrean data berhasil dikirim ke Google Sheets.`);
          renderSheetsStatus();
        }
      }
    });

    $('testSheetsBtn').addEventListener('click', async () => {
      const url = $('settingSheetsUrl').value.trim();
      if (!GS.isValidUrl(url)) {
        toast('Masukkan URL Web App Apps Script (/exec) terlebih dahulu.', 'warn');
        return;
      }
      const btn = $('testSheetsBtn');
      btn.disabled = true;
      btn.textContent = 'Menghubungkan...';
      try {
        const res = await GS.testConnection(url);
        toast(res.message || 'Berhasil terhubung ke Google Sheets!');
      } catch (err) {
        toast(err.message || 'Gagal terhubung ke Google Sheets.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Tes Koneksi';
      }
    });

    $('syncAllSheetsBtn').addEventListener('click', async () => {
      const url = $('settingSheetsUrl').value.trim();
      if (!GS.isValidUrl(url)) {
        toast('Masukkan URL Web App Apps Script (/exec) terlebih dahulu.', 'warn');
        return;
      }
      const btn = $('syncAllSheetsBtn');
      btn.disabled = true;
      btn.textContent = 'Menyinkronkan...';
      try {
        const res = await GS.syncAll(url, {
          transactions: state.transactions,
          priceHistory: state.priceHistory,
          products: state.products,
        });
        state.settings = await S.saveSettings({
          sheetsUrl: url,
          sheetsEnabled: $('settingSheetsEnabled').checked,
          lastSheetsSyncAt: new Date().toISOString(),
        });
        renderSheetsStatus();
        toast(`Sinkron selesai: ${res.transactionsSynced || 0} transaksi baru & ${state.products.length} produk dikirim.`);
      } catch (err) {
        toast(err.message || 'Gagal sinkronisasi ke Google Sheets.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sinkronkan Semua Data ke Sheets';
      }
    });

    $('openSheetsGuideBtn').addEventListener('click', () => {
      $('appsScriptPreview').value = GS.APPS_SCRIPT_CODE;
      $('sheetsGuideModal').classList.remove('hidden');
    });
    $('closeSheetsGuideBtn').addEventListener('click', () => {
      $('sheetsGuideModal').classList.add('hidden');
    });
    $('copyAppsScriptBtn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(GS.APPS_SCRIPT_CODE);
        toast('Kode Apps Script disalin! Tempel di Google Sheet -> Ekstensi -> Apps Script.');
      } catch (_) {
        const area = $('appsScriptPreview');
        area.select();
        document.execCommand('copy');
        toast('Kode Apps Script disalin!');
      }
    });

    window.addEventListener('online', async () => {
      if (state.settings && state.settings.sheetsEnabled && GS.getPendingCount() > 0) {
        const res = await GS.flushQueue(state.settings);
        if (res.flushed > 0) {
          state.settings = await S.saveSettings({ lastSheetsSyncAt: new Date().toISOString() });
          toast(`Koneksi kembali: ${res.flushed} data tersinkron ke Google Sheets.`);
          renderSheetsStatus();
        }
      }
    });

    $('storeSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await S.saveSettings({
        storeName: $('settingStoreName').value.trim() || 'Toko Beras Keluarga',
        storeOwner: $('settingStoreOwner').value.trim(),
      });
      toast('Profil toko disimpan.');
      await reloadData();
    });

    $('exportJsonBtn').addEventListener('click', async () => {
      const payload = await S.exportAllData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      downloadBlob(blob, `backup-toko-beras-${S.toLocalDateKey(new Date())}.json`);
      toast('File backup JSON berhasil diunduh.');
    });

    $('importJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        await S.importAllData(parsed);
        toast('Data berhasil dipulihkan dari backup!');
        await reloadData();
      } catch (err) {
        toast(err.message || 'Gagal membaca file backup.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    $('loadDemoDataBtn').addEventListener('click', async () => {
      const count = await S.seedDemoTransactions();
      toast(`Berhasil mengisi ${count} transaksi contoh selama 60 hari!`);
      await reloadData();
    });

    $('clearTransactionsBtn').addEventListener('click', async () => {
      if (!confirm('Hapus semua riwayat transaksi & histori harga, tetapi pertahankan daftar produk?')) return;
      await S.clearTransactionsOnly();
      GS.clearQueue();
      toast('Semua transaksi dikosongkan.');
      await reloadData();
    });

    $('resetAllBtn').addEventListener('click', async () => {
      if (!confirm('Reset pabrik akan mengembalikan produk & menghapus seluruh transaksi. Lanjutkan?')) return;
      await S.resetFactory();
      GS.clearQueue();
      toast('Aplikasi dikembalikan ke pengaturan awal.');
      await reloadData();
    });

    // Resize charts gracefully
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.page === 'dashboard') renderDashboard();
      }, 150);
    });
  }

  async function bootstrap() {
    const today = new Date();
    const todayKey = S.toLocalDateKey(today);
    $('todayDateLabel').textContent = formatDateDisplay(todayKey);
    $('kasirTxDate').value = todayKey;

    await S.initStorage();
    bindEvents();
    await reloadData();

    if (GS && state.settings && state.settings.sheetsEnabled && GS.getPendingCount() > 0 && navigator.onLine) {
      const res = await GS.flushQueue(state.settings);
      if (res.flushed > 0) {
        state.settings = await S.saveSettings({ lastSheetsSyncAt: new Date().toISOString() });
        renderSheetsStatus();
      }
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
