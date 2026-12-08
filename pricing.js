(function (global) {
  'use strict';

  const CATEGORY_META = {
    beras: { label: 'Beras', icon: '🌾', color: '#16a34a' },
    telur: { label: 'Telur', icon: '🥚', color: '#d97706' },
    minyak: { label: 'Minyak', icon: '🧴', color: '#0284c7' },
  };

  const MONTH_NAMES_ID = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];

  function formatRp(value) {
    const num = Math.round(Number(value) || 0);
    const prefix = num < 0 ? '-Rp' : 'Rp';
    return prefix + Math.abs(num).toLocaleString('id-ID');
  }

  function formatCompactRp(value) {
    const num = Number(value) || 0;
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}Rp${(abs / 1e9).toFixed(1).replace('.', ',')}M`;
    if (abs >= 1e6) return `${sign}Rp${(abs / 1e6).toFixed(1).replace('.', ',')}jt`;
    if (abs >= 1e3) return `${sign}Rp${Math.round(abs / 1e3)}rb`;
    return formatRp(num);
  }

  function formatQty(qty) {
    const n = Number(qty) || 0;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  }

  function roundToStep(value, step) {
    const s = Number(step) || 0;
    if (s <= 0) return Math.round(value);
    return Math.round(value / s) * s;
  }

  function calcMargin(costPrice, sellPrice) {
    const cost = Number(costPrice) || 0;
    const sell = Number(sellPrice) || 0;
    const marginRp = sell - cost;
    const marginPct = sell > 0 ? (marginRp / sell) * 100 : 0;
    const markupPct = cost > 0 ? (marginRp / cost) * 100 : 0;
    return {
      cost,
      sell,
      marginRp,
      marginPct,
      markupPct,
      isLoss: marginRp < 0,
    };
  }

  function calcSellFromMarginRp(costPrice, marginRp, roundStep) {
    const raw = (Number(costPrice) || 0) + (Number(marginRp) || 0);
    return Math.max(0, roundToStep(raw, roundStep));
  }

  function calcSellFromMarginPct(costPrice, marginPct, roundStep) {
    const cost = Number(costPrice) || 0;
    const pct = Math.min(90, Math.max(0, Number(marginPct) || 0));
    const raw = pct >= 90 ? cost * 10 : cost / (1 - pct / 100);
    return Math.max(0, roundToStep(raw, roundStep));
  }

  function extractTxMetrics(tx, category) {
    if (!category || category === 'all') {
      return {
        revenue: Number(tx.totalRevenue) || 0,
        cost: Number(tx.totalCost) || 0,
        profit: Number(tx.totalProfit) || 0,
        matched: true,
      };
    }
    const matchingItems = (tx.items || []).filter((it) => it.categorySnapshot === category);
    if (matchingItems.length === 0) {
      return { revenue: 0, cost: 0, profit: 0, matched: false };
    }
    let revenue = 0;
    let cost = 0;
    let profit = 0;
    matchingItems.forEach((it) => {
      revenue += Number(it.subtotalRevenue) || 0;
      cost += Number(it.subtotalCost) || 0;
      profit += Number(it.subtotalProfit) || 0;
    });
    return { revenue, cost, profit, matched: true };
  }

  function calcGrowth(currentVal, prevVal) {
    if (prevVal <= 0) {
      if (currentVal > 0) return { pct: null, direction: 'up', label: 'Baru' };
      return { pct: 0, direction: 'flat', label: '0%' };
    }
    const pct = ((currentVal - prevVal) / prevVal) * 100;
    const rounded = Math.abs(pct) < 0.05 ? 0 : pct;
    const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
    const sign = rounded > 0 ? '+' : '';
    return {
      pct: rounded,
      direction,
      label: `${sign}${rounded.toFixed(1)}%`,
    };
  }

  function buildDailySeries(transactions, daysCount, category, refDate) {
    const end = refDate ? new Date(refDate) : new Date();
    end.setHours(0, 0, 0, 0);
    const map = new Map();
    const keys = [];

    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(end);
      d.setDate(d.getDate() - i);
      const key = global.TokoStorage.toLocalDateKey(d);
      keys.push(key);
      map.set(key, {
        key,
        label: `${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]}`,
        shortLabel: `${d.getDate()}/${d.getMonth() + 1}`,
        revenue: 0,
        cost: 0,
        profit: 0,
        txCount: 0,
      });
    }

    transactions.forEach((tx) => {
      const bucket = map.get(tx.dateKey);
      if (!bucket) return;
      const m = extractTxMetrics(tx, category);
      if (!m.matched) return;
      bucket.revenue += m.revenue;
      bucket.cost += m.cost;
      bucket.profit += m.profit;
      bucket.txCount += 1;
    });

    return keys.map((k) => map.get(k));
  }

  function buildMonthlySeries(transactions, year, category) {
    const buckets = [];
    for (let m = 0; m < 12; m++) {
      const monthKey = `${year}-${String(m + 1).padStart(2, '0')}`;
      buckets.push({
        key: monthKey,
        label: `${MONTH_NAMES_ID[m]} ${year}`,
        shortLabel: MONTH_NAMES_ID[m],
        revenue: 0,
        cost: 0,
        profit: 0,
        txCount: 0,
      });
    }

    transactions.forEach((tx) => {
      if (!tx.monthKey || !tx.monthKey.startsWith(`${year}-`)) return;
      const monthIdx = Number(tx.monthKey.slice(5, 7)) - 1;
      const bucket = buckets[monthIdx];
      if (!bucket) return;
      const m = extractTxMetrics(tx, category);
      if (!m.matched) return;
      bucket.revenue += m.revenue;
      bucket.cost += m.cost;
      bucket.profit += m.profit;
      bucket.txCount += 1;
    });

    return buckets;
  }

  function buildCategoryBreakdown(transactions, monthKey) {
    const totals = {
      beras: { category: 'beras', label: 'Beras', color: CATEGORY_META.beras.color, revenue: 0, profit: 0, qty: 0 },
      telur: { category: 'telur', label: 'Telur', color: CATEGORY_META.telur.color, revenue: 0, profit: 0, qty: 0 },
      minyak: { category: 'minyak', label: 'Minyak', color: CATEGORY_META.minyak.color, revenue: 0, profit: 0, qty: 0 },
    };

    transactions.forEach((tx) => {
      if (monthKey && tx.monthKey !== monthKey) return;
      (tx.items || []).forEach((it) => {
        const slot = totals[it.categorySnapshot];
        if (!slot) return;
        slot.revenue += Number(it.subtotalRevenue) || 0;
        slot.profit += Number(it.subtotalProfit) || 0;
        slot.qty += Number(it.qty) || 0;
      });
    });

    return [totals.beras, totals.telur, totals.minyak];
  }

  function buildTopProducts(transactions, monthKey) {
    const map = new Map();
    transactions.forEach((tx) => {
      if (monthKey && tx.monthKey !== monthKey) return;
      (tx.items || []).forEach((it) => {
        const key = it.productId || it.productNameSnapshot;
        const existing = map.get(key) || {
          name: it.productNameSnapshot,
          category: it.categorySnapshot,
          unit: it.unitSnapshot || '',
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        existing.qty += Number(it.qty) || 0;
        existing.revenue += Number(it.subtotalRevenue) || 0;
        existing.profit += Number(it.subtotalProfit) || 0;
        map.set(key, existing);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }

  global.TokoPricing = {
    CATEGORY_META,
    MONTH_NAMES_ID,
    formatRp,
    formatCompactRp,
    formatQty,
    roundToStep,
    calcMargin,
    calcSellFromMarginRp,
    calcSellFromMarginPct,
    extractTxMetrics,
    calcGrowth,
    buildDailySeries,
    buildMonthlySeries,
    buildCategoryBreakdown,
    buildTopProducts,
  };
})(window);
