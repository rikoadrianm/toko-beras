(function (global) {
  'use strict';

  const { formatRp, formatCompactRp } = global.TokoPricing;

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  }

  function ensureTooltip(container) {
    let tip = container.querySelector('.chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tooltip hidden';
      container.appendChild(tip);
    }
    return tip;
  }

  function showTooltip(tip, xPx, yPx, containerRect, html) {
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    const clampedX = Math.max(70, Math.min(containerRect.width - 70, xPx));
    const clampedY = Math.max(48, yPx);
    tip.style.left = `${clampedX}px`;
    tip.style.top = `${clampedY}px`;
  }

  function hideTooltip(tip) {
    tip.classList.add('hidden');
  }

  function renderSeriesChart(container, series, options) {
    const mode = (options && options.chartType) || 'bar';
    container.innerHTML = '';

    const hasAnyValue = series.some((d) => d.revenue > 0 || d.profit > 0);
    if (!hasAnyValue) {
      const empty = document.createElement('div');
      empty.className = 'empty-cart';
      empty.style.padding = '80px 16px';
      empty.innerHTML = '<p>Belum ada data penjualan pada periode &amp; kategori ini.</p>';
      container.appendChild(empty);
      return;
    }

    const width = Math.max(460, container.clientWidth || 560);
    const height = 270;
    const pad = { top: 18, right: 16, bottom: 38, left: 66 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(
      1000,
      ...series.map((d) => Math.max(d.revenue, d.profit, 0))
    );
    const niceMax = Math.ceil((maxVal * 1.12) / 1000) * 1000;

    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width: '100%',
      height: String(height),
      role: 'img',
    });

    const tip = ensureTooltip(container);

    // Y gridlines (4 steps)
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const ratio = i / ticks;
      const val = niceMax * (1 - ratio);
      const y = pad.top + plotH * ratio;
      svg.appendChild(
        createSvgEl('line', {
          x1: pad.left,
          y1: y,
          x2: pad.left + plotW,
          y2: y,
          stroke: i === ticks ? '#cbd5cf' : '#edf2ef',
          'stroke-width': 1,
        })
      );
      const label = createSvgEl('text', {
        x: pad.left - 8,
        y: y + 4,
        'text-anchor': 'end',
        fill: '#64748b',
        'font-size': '11',
      });
      label.textContent = formatCompactRp(val);
      svg.appendChild(label);
    }

    const n = series.length;
    const stepX = plotW / Math.max(1, n);
    const labelEvery = n > 20 ? 5 : n > 12 ? 2 : 1;

    const yFor = (val) => pad.top + plotH - (Math.max(0, val) / niceMax) * plotH;

    if (mode === 'bar') {
      const groupW = Math.min(34, stepX * 0.72);
      const barW = Math.max(3, (groupW - 2) / 2);

      series.forEach((d, i) => {
        const cx = pad.left + stepX * i + stepX / 2;
        const revH = (d.revenue / niceMax) * plotH;
        const profH = (Math.max(0, d.profit) / niceMax) * plotH;

        const revRect = createSvgEl('rect', {
          x: cx - groupW / 2,
          y: pad.top + plotH - revH,
          width: barW,
          height: Math.max(0, revH),
          rx: 2,
          fill: '#0ea5e9',
        });

        const profRect = createSvgEl('rect', {
          x: cx - groupW / 2 + barW + 2,
          y: pad.top + plotH - profH,
          width: barW,
          height: Math.max(0, profH),
          rx: 2,
          fill: '#16a34a',
        });

        svg.appendChild(revRect);
        svg.appendChild(profRect);

        // Hover target zone
        const hit = createSvgEl('rect', {
          x: pad.left + stepX * i,
          y: pad.top,
          width: stepX,
          height: plotH,
          fill: 'transparent',
          style: 'cursor:pointer',
        });
        attachPointHover(hit, d, cx, yFor(d.revenue), container, svg, tip);
        svg.appendChild(hit);
      });
    } else {
      const revPoints = series.map((d, i) => {
        const x = pad.left + stepX * i + stepX / 2;
        return `${x},${yFor(d.revenue)}`;
      });
      const profPoints = series.map((d, i) => {
        const x = pad.left + stepX * i + stepX / 2;
        return `${x},${yFor(d.profit)}`;
      });

      const firstX = pad.left + stepX / 2;
      const lastX = pad.left + stepX * (n - 1) + stepX / 2;
      const baseY = pad.top + plotH;

      svg.appendChild(
        createSvgEl('polygon', {
          points: `${firstX},${baseY} ${revPoints.join(' ')} ${lastX},${baseY}`,
          fill: 'rgba(14, 165, 233, 0.12)',
        })
      );

      svg.appendChild(
        createSvgEl('polyline', {
          points: revPoints.join(' '),
          fill: 'none',
          stroke: '#0ea5e9',
          'stroke-width': 2.5,
          'stroke-linejoin': 'round',
        })
      );

      svg.appendChild(
        createSvgEl('polyline', {
          points: profPoints.join(' '),
          fill: 'none',
          stroke: '#16a34a',
          'stroke-width': 2.5,
          'stroke-linejoin': 'round',
        })
      );

      series.forEach((d, i) => {
        const cx = pad.left + stepX * i + stepX / 2;
        const ry = yFor(d.revenue);
        const py = yFor(d.profit);

        svg.appendChild(createSvgEl('circle', { cx, cy: ry, r: 3.5, fill: '#0ea5e9' }));
        svg.appendChild(createSvgEl('circle', { cx, cy: py, r: 3.5, fill: '#16a34a' }));

        const hit = createSvgEl('rect', {
          x: pad.left + stepX * i,
          y: pad.top,
          width: stepX,
          height: plotH,
          fill: 'transparent',
          style: 'cursor:pointer',
        });
        attachPointHover(hit, d, cx, ry, container, svg, tip);
        svg.appendChild(hit);
      });
    }

    // X labels
    series.forEach((d, i) => {
      if (i % labelEvery !== 0 && i !== n - 1) return;
      const cx = pad.left + stepX * i + stepX / 2;
      const txt = createSvgEl('text', {
        x: cx,
        y: height - 14,
        'text-anchor': 'middle',
        fill: '#64748b',
        'font-size': '11',
      });
      txt.textContent = d.shortLabel;
      svg.appendChild(txt);
    });

    container.appendChild(svg);
  }

  function attachPointHover(hitEl, datum, svgX, svgY, container, svg, tip) {
    const show = () => {
      const cRect = container.getBoundingClientRect();
      const sRect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const scaleX = sRect.width / vb.width;
      const scaleY = sRect.height / vb.height;
      const px = svgX * scaleX;
      const py = svgY * scaleY;
      const marginPct = datum.revenue > 0 ? ((datum.profit / datum.revenue) * 100).toFixed(1) : '0.0';
      const html = `
        <strong>${datum.label}</strong><br/>
        Omzet: <strong>${formatRp(datum.revenue)}</strong><br/>
        Modal: ${formatRp(datum.cost)}<br/>
        Laba: <strong style="color:#86efac">${formatRp(datum.profit)}</strong> (${marginPct}%)<br/>
        Transaksi: ${datum.txCount}x
      `;
      showTooltip(tip, px, py, cRect, html);
    };
    hitEl.addEventListener('mouseenter', show);
    hitEl.addEventListener('click', show);
    hitEl.addEventListener('mouseleave', () => hideTooltip(tip));
  }

  function renderDonutChart(container, legendContainer, items, metric) {
    container.innerHTML = '';
    legendContainer.innerHTML = '';

    const key = metric === 'profit' ? 'profit' : 'revenue';
    const total = items.reduce((s, it) => s + Math.max(0, it[key]), 0);

    const size = 190;
    const cx = size / 2;
    const cy = size / 2;
    const r = 68;
    const strokeW = 28;
    const circumference = 2 * Math.PI * r;

    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${size} ${size}`,
      width: String(size),
      height: String(size),
      role: 'img',
    });

    if (total <= 0) {
      svg.appendChild(
        createSvgEl('circle', {
          cx,
          cy,
          r,
          fill: 'none',
          stroke: '#e2e8e4',
          'stroke-width': strokeW,
        })
      );
    } else {
      let offset = 0;
      items.forEach((it) => {
        const val = Math.max(0, it[key]);
        if (val <= 0) return;
        const frac = val / total;
        const dash = frac * circumference;
        const seg = createSvgEl('circle', {
          cx,
          cy,
          r,
          fill: 'none',
          stroke: it.color,
          'stroke-width': strokeW,
          'stroke-dasharray': `${dash} ${circumference - dash}`,
          'stroke-dashoffset': -offset,
          transform: `rotate(-90 ${cx} ${cy})`,
        });
        svg.appendChild(seg);
        offset += dash;
      });
    }

    const centerSub = createSvgEl('text', {
      x: cx,
      y: cy - 6,
      'text-anchor': 'middle',
      fill: '#55665d',
      'font-size': '11',
      'font-weight': '600',
    });
    centerSub.textContent = metric === 'profit' ? 'Total Laba' : 'Total Omzet';
    svg.appendChild(centerSub);

    const centerVal = createSvgEl('text', {
      x: cx,
      y: cy + 14,
      'text-anchor': 'middle',
      fill: '#0f1f17',
      'font-size': '14',
      'font-weight': '800',
    });
    centerVal.textContent = formatCompactRp(total);
    svg.appendChild(centerVal);

    container.appendChild(svg);

    items.forEach((it) => {
      const val = Math.max(0, it[key]);
      const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
      const row = document.createElement('div');
      row.className = 'donut-leg-row';
      row.innerHTML = `
        <div class="donut-leg-left">
          <span class="swatch" style="background:${it.color}"></span>
          <span>${it.label}</span>
        </div>
        <div>
          <strong>${formatRp(val)}</strong>
          <span class="text-muted"> (${pct}%)</span>
        </div>
      `;
      legendContainer.appendChild(row);
    });
  }

  global.TokoCharts = {
    renderSeriesChart,
    renderDonutChart,
  };
})(window);
