/**
 * HAPPYKIDS HRM — THỐNG KÊ TIỀN LƯƠNG THÁNG & BẢNG LƯƠNG NGANG CHUẨN EXCEL
 * Tải đồng thời Lương Cứng + Lương Theo Giờ để thống kê toàn diện theo tháng,
 * vẽ biểu đồ trực quan và trình bày bảng lương ngang giống Microsoft Excel.
 */
(function () {
  'use strict';

  const CHART_FONT = "'Be Vietnam Pro', 'Plus Jakarta Sans', system-ui, sans-serif";

  let state = {
    branchId: 1,
    month: 1,
    year: 2027,
    sheet: 'ALL',       // 'ALL' | 'FIXED' | 'HOURLY'
    search: '',
    paidFilter: 'ALL',  // 'ALL' | 'PAID' | 'UNPAID'
    fixedList: [],
    hourlyList: [],
    periodLock: { is_locked: false, locked_by: '', locked_at: '' },
    barChart: null,
    donutChart: null,
    initialized: false
  };

  /* --------------------------- Helpers --------------------------- */
  const n = (v) => {
    const x = parseFloat(v);
    return Number.isFinite(x) ? x : 0;
  };
  const fmtMoney = (v) => utils.formatCurrency(Math.round(n(v)));
  const fmtNumOnly = (v) => {
    const r = Math.round(n(v));
    return r === 0 ? '-' : r.toLocaleString('vi-VN');
  };
  const fmtDec = (v) => {
    const x = n(v);
    if (x === 0) return '-';
    return x.toFixed(2).replace(/\.?0+$/, '');
  };
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  function colLetter(index) {
    let i = index;
    let out = '';
    while (i >= 0) {
      out = String.fromCharCode((i % 26) + 65) + out;
      i = Math.floor(i / 26) - 1;
    }
    return out;
  }

  function parseCustomItems(item) {
    let raw = item?.custom_items;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (_) { raw = []; }
    }
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(x => x && String(x.name || '').trim() !== '')
      .map(x => ({
        name: String(x.name).trim(),
        type: x.type === 'deduct' ? 'deduct' : 'add',
        amount: Math.max(0, Math.round(n(x.amount)))
      }));
  }

  function normalizeRow(item, fallbackType, month) {
    const st = String(item.salary_type || fallbackType || 'FIXED').toUpperCase();
    const isFixed = st === 'FIXED';
    const isDual = isFixed && (item.has_hourly_work == 1 || n(item.total_slots) > 0 || n(item.salary_by_slots) > 0);
    const isNov = parseInt(month, 10) === 11;

    const customItems = parseCustomItems(item);
    let customAdd = 0;
    let customDed = 0;
    customItems.forEach(ci => {
      if (ci.type === 'deduct') customDed += ci.amount;
      else customAdd += ci.amount;
    });

    const baseSalary = n(item.base_salary);
    const stdDays = n(item.standard_work_days) || (utils.calcStandardWorkDays ? utils.calcStandardWorkDays(item, state.month, state.year, 26) : 26);
    const dailyRate = n(item.daily_salary_rate) || (stdDays > 0 ? Math.round(baseSalary / stdDays) : 0);
    const daysX = n(item.total_days_x);
    const salaryByDays = n(item.salary_by_days);

    const slots = n(item.total_slots);
    const slotRate = n(item.effective_hourly_rate || item.hourly_rate || item.emp_hourly_rate);
    const salaryBySlots = n(item.salary_by_slots);

    const otHours = n(item.total_ot_hours);
    const otSlots = n(item.ot_count) || (otHours > 0 ? Math.round((otHours / 1.5) * 10) / 10 : 0);
    const otPay = n(item.ot_pay);

    const boardingDays = n(item.total_boarding_days);
    const boardingPay = n(item.boarding_pay);

    const attAllow = n(item.attendance_allowance);
    const effBonus = n(item.efficiency_bonus);
    const lunchPay = n(item.lunch_allowance);
    const travelPay = n(item.travel_allowance);
    const bonus = n(item.bonus);
    const subPay = isNov ? n(item.substitute_pay) : 0;
    const uniformFee = isNov ? n(item.uniform_fee) : 0;

    const otherBonusTotal = bonus + subPay + uniformFee + customAdd;
    const deductionsBase = n(item.deductions);
    const totalDeductions = deductionsBase + customDed;

    const computedIncome = salaryByDays + salaryBySlots + otPay + boardingPay + attAllow + effBonus + lunchPay + travelPay + otherBonusTotal;
    const totalIncome = n(item.total_income) > 0 ? n(item.total_income) : computedIncome;
    const netSalary = n(item.net_salary) || Math.max(0, totalIncome - totalDeductions);

    const isPaid = String(item.status || '').toUpperCase() === 'PAID';
    const note = String(item.director_review || item.note || '').trim();

    return {
      raw: item,
      empId: Number(item.employee_id || item.id),
      code: String(item.employee_code || ''),
      name: String(item.full_name || ''),
      position: String(item.position || (isFixed ? 'GV Lương cứng' : 'GV Lương giờ')),
      salaryType: st,
      isFixed,
      isDual,
      baseSalary,
      stdDays,
      dailyRate,
      daysX,
      salaryByDays,
      slots,
      slotRate,
      salaryBySlots,
      otSlots,
      otPay,
      boardingDays,
      boardingPay,
      attAllow,
      effBonus,
      lunchPay,
      travelPay,
      bonus,
      subPay,
      uniformFee,
      customAdd,
      customDed,
      otherBonusTotal,
      deductionsBase,
      totalDeductions,
      totalIncome,
      netSalary,
      isPaid,
      paidAt: item.paid_at || null,
      note
    };
  }

  function getAllRows() {
    const fixedRows = state.fixedList.map(it => normalizeRow(it, 'FIXED', state.month));
    const hourlyRows = state.hourlyList.map(it => normalizeRow(it, 'HOURLY', state.month));
    if (state.sheet === 'FIXED') return fixedRows;
    if (state.sheet === 'HOURLY') return hourlyRows;
    return [...fixedRows, ...hourlyRows];
  }

  function getFilteredRows() {
    const q = state.search.trim().toLowerCase();
    return getAllRows().filter(r => {
      if (state.paidFilter === 'PAID' && !r.isPaid) return false;
      if (state.paidFilter === 'UNPAID' && r.isPaid) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q) && !r.position.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }

  /* --------------------------- Bind UI --------------------------- */
  function ensureInit() {
    if (state.initialized) return;
    state.initialized = true;

    document.getElementById('xls-search')?.addEventListener('input', (e) => {
      state.search = e.target.value || '';
      renderExcelTable();
    });

    document.getElementById('xls-paid-filter')?.addEventListener('change', (e) => {
      state.paidFilter = e.target.value || 'ALL';
      renderExcelTable();
    });

    document.querySelectorAll('.xls-sheet-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const sheet = btn.dataset.xlsSheet || 'ALL';
        state.sheet = sheet;
        document.querySelectorAll('.xls-sheet-tab').forEach(b => b.classList.toggle('active', b === btn));
        renderExcelTable();
      });
    });

    document.getElementById('btn-xls-export')?.addEventListener('click', () => {
      const branchName = state.branchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
      if (window.excelExporter) {
        excelExporter.exportPayroll(state.branchId, branchName, state.month, state.year);
      }
    });

    document.getElementById('btn-xls-print')?.addEventListener('click', () => {
      const branchName = state.branchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
      const label = state.sheet === 'FIXED' ? 'LƯƠNG CỨNG' : (state.sheet === 'HOURLY' ? 'LƯƠNG THEO GIỜ' : 'TỔNG HỢP TOÀN BỘ');
      const pt = document.getElementById('xls-print-title');
      const ps = document.getElementById('xls-print-sub');
      if (pt) pt.textContent = `BẢNG THANH TOÁN TIỀN LƯƠNG THÁNG ${state.month}/${state.year} — ${label}`;
      if (ps) ps.textContent = `HappyKidsCK · ${branchName} · Ngày in: ${new Date().toLocaleDateString('vi-VN')}`;

      document.body.classList.add('printing-xls');
      const cleanup = () => document.body.classList.remove('printing-xls');
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 1200);
    });
  }

  /* --------------------------- Load Data --------------------------- */
  async function loadAndRender(branchId, month, year, forceRecalc = false) {
    ensureInit();
    state.branchId = Number(branchId) || 1;
    state.month = Number(month) || (new Date().getMonth() + 1);
    state.year = Number(year) || new Date().getFullYear();

    const branchName = state.branchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
    const titleEl = document.getElementById('page-branch-title');
    if (titleEl) titleEl.textContent = `Thống Kê Tiền Lương — ${branchName} (T${state.month}/${state.year})`;
    const periodBadge = document.getElementById('pstat-period-badge');
    if (periodBadge) periodBadge.textContent = `T${state.month}/${state.year}`;

    const tbody = document.getElementById('xls-tbody');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="18" style="padding:32px; text-align:center; color:#64748B;">Đang tổng hợp dữ liệu Lương Cứng &amp; Lương Theo Giờ tháng ${state.month}/${state.year}...</td></tr>`;
    }

    const baseParams = { branch_id: state.branchId, month: state.month, year: state.year };
    if (forceRecalc) baseParams.force_recalculate = 1;

    try {
      const [resFixed, resHourly] = await Promise.all([
        api.get('payroll.php', { ...baseParams, salary_type: 'FIXED' }),
        api.get('payroll.php', { ...baseParams, salary_type: 'HOURLY' })
      ]);

      state.fixedList = (resFixed.status === 'success' && resFixed.data?.payroll_list) ? resFixed.data.payroll_list : [];
      state.hourlyList = (resHourly.status === 'success' && resHourly.data?.payroll_list) ? resHourly.data.payroll_list : [];
      state.periodLock = resFixed.data?.period_lock || resHourly.data?.period_lock || { is_locked: false, locked_by: '', locked_at: '' };

      renderAll();
      return {
        fixedList: state.fixedList,
        hourlyList: state.hourlyList,
        periodLock: state.periodLock
      };
    } catch (err) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="18" style="padding:32px; text-align:center; color:#BE123C;">Không thể tải dữ liệu thống kê tiền lương. Vui lòng thử lại.</td></tr>`;
      }
      return null;
    }
  }

  function renderAll() {
    const fixedRows = state.fixedList.map(it => normalizeRow(it, 'FIXED', state.month));
    const hourlyRows = state.hourlyList.map(it => normalizeRow(it, 'HOURLY', state.month));
    const combined = [...fixedRows, ...hourlyRows];

    renderKpis(fixedRows, hourlyRows, combined);
    renderCharts(combined);
    renderExcelTable();
    syncTopBarSummary(combined);
    if (window.lucide) lucide.createIcons();
  }

  function syncTopBarSummary(combined) {
    const totalNet = combined.reduce((s, r) => s + r.netSalary, 0);
    const totalOt = combined.reduce((s, r) => s + r.otPay, 0);
    const costEl = document.getElementById('summary-total-cost');
    if (costEl) costEl.textContent = `Tổng quỹ lương T${state.month}: ${fmtMoney(totalNet)}`;
    const otEl = document.getElementById('summary-total-ot');
    const otTxt = document.getElementById('summary-total-ot-text');
    if (otEl && otTxt) {
      if (totalOt > 0) {
        otEl.style.display = 'inline-flex';
        otTxt.textContent = `Tăng ca: ${fmtMoney(totalOt)}`;
      } else {
        otEl.style.display = 'none';
      }
    }
  }

  /* --------------------------- KPI Cards --------------------------- */
  function renderKpis(fixedRows, hourlyRows, combined) {
    const fixedNet = fixedRows.reduce((s, r) => s + r.netSalary, 0);
    const hourlyNet = hourlyRows.reduce((s, r) => s + r.netSalary, 0);
    const totalNet = fixedNet + hourlyNet;

    const paidRows = combined.filter(r => r.isPaid);
    const paidAmt = paidRows.reduce((s, r) => s + r.netSalary, 0);
    const remainAmt = Math.max(0, totalNet - paidAmt);
    const pct = totalNet > 0 ? Math.round((paidAmt / totalNet) * 100) : 0;

    const nets = combined.map(r => r.netSalary).filter(x => x > 0);
    const avgNet = nets.length > 0 ? Math.round(nets.reduce((s, x) => s + x, 0) / nets.length) : 0;
    const maxNet = nets.length > 0 ? Math.max(...nets) : 0;
    const minNet = nets.length > 0 ? Math.min(...nets) : 0;

    const totalAllow = combined.reduce((s, r) => s + r.attAllow + r.effBonus + r.lunchPay + r.travelPay + r.boardingPay + r.otherBonusTotal, 0);
    const totalOt = combined.reduce((s, r) => s + r.otPay, 0);
    const totalDed = combined.reduce((s, r) => s + r.totalDeductions, 0);

    const setText = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    setText('pstat-total-net', fmtMoney(totalNet));
    setText('pstat-total-breakdown', `Cứng (${fixedRows.length}): ${fmtMoney(fixedNet)} · Giờ (${hourlyRows.length}): ${fmtMoney(hourlyNet)}`);
    setText('pstat-paid-amt', `${fmtMoney(paidAmt)} (${pct}%)`);
    setText('pstat-paid-sub', `Đã chuyển ${paidRows.length}/${combined.length} GV · Còn lại: ${fmtMoney(remainAmt)}`);
    setText('pstat-avg-net', fmtMoney(avgNet));
    setText('pstat-minmax-sub', `Cao nhất: ${fmtMoney(maxNet)} · Thấp nhất: ${fmtMoney(minNet)}`);
    setText('pstat-allow-total', fmtMoney(totalAllow));
    setText('pstat-deduct-sub', `Tăng ca: ${fmtMoney(totalOt)} · Khấu trừ: -${fmtMoney(totalDed)}`);
    setText('pstat-emp-badge', `${combined.length} GV`);
  }

  /* --------------------------- Charts --------------------------- */
  function renderCharts(combined) {
    if (typeof Chart === 'undefined') return;

    // 1. Horizontal bar chart — Net salary per teacher sorted high -> low
    const barCanvas = document.getElementById('pstat-teacher-bar-chart');
    const barWrap = document.getElementById('pstat-bar-wrap');
    if (barCanvas) {
      if (state.barChart) { state.barChart.destroy(); state.barChart = null; }
      const sorted = [...combined].sort((a, b) => b.netSalary - a.netSalary);
      if (barWrap) {
        barWrap.style.minHeight = `${Math.max(250, Math.min(620, sorted.length * 32 + 60))}px`;
      }
      state.barChart = new Chart(barCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: sorted.map(r => `${r.code ? r.code + ' · ' : ''}${r.name}`),
          datasets: [{
            label: 'Thực lĩnh (VNĐ)',
            data: sorted.map(r => r.netSalary),
            backgroundColor: sorted.map(r => r.isFixed ? (r.isDual ? '#2563EB' : '#0B5E4E') : '#D97706'),
            borderRadius: 6,
            barThickness: 18
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              titleFont: { family: CHART_FONT, weight: '700' },
              bodyFont: { family: CHART_FONT },
              callbacks: {
                label: (ctx) => {
                  const r = sorted[ctx.dataIndex];
                  const kind = r.isDual ? 'Cứng + Giờ' : (r.isFixed ? 'Lương cứng' : 'Lương giờ');
                  return ` ${kind}: ${fmtMoney(r.netSalary)}${r.isPaid ? ' (Đã chuyển)' : ' (Chờ chi)'}`;
                }
              }
            }
          },
          scales: {
            x: {
              beginAtZero: true,
              grid: { color: '#EEF3F1' },
              ticks: {
                font: { family: CHART_FONT, size: 11 },
                callback: (v) => v >= 1000000 ? (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'tr' : (v >= 1000 ? Math.round(v / 1000) + 'k' : v)
              }
            },
            y: {
              grid: { display: false },
              ticks: { font: { family: CHART_FONT, size: 11.5, weight: '600' }, color: '#1F2A27' }
            }
          }
        }
      });
    }

    // 2. Doughnut chart — Cost breakdown by salary component
    const donutCanvas = document.getElementById('pstat-breakdown-chart');
    if (donutCanvas) {
      if (state.donutChart) { state.donutChart.destroy(); state.donutChart = null; }
      const sum = (fn) => combined.reduce((s, r) => s + fn(r), 0);
      const parts = [
        { label: 'Lương ngày công', val: sum(r => r.salaryByDays), color: '#0B5E4E' },
        { label: 'Lương theo ca (giờ)', val: sum(r => r.salaryBySlots), color: '#D97706' },
        { label: 'Tăng ca', val: sum(r => r.otPay), color: '#EA580C' },
        { label: 'Phụ cấp Bán trú', val: sum(r => r.boardingPay), color: '#0284C7' },
        { label: 'Chuyên cần & Hiệu quả', val: sum(r => r.attAllow + r.effBonus), color: '#7C3AED' },
        { label: 'Cơm & Đi lại', val: sum(r => r.lunchPay + r.travelPay), color: '#14B8A6' },
        { label: 'Thưởng & Phát sinh (+)', val: sum(r => r.otherBonusTotal), color: '#16A34A' }
      ].filter(p => p.val > 0);

      if (parts.length === 0) {
        parts.push({ label: 'Chưa có dữ liệu', val: 1, color: '#E2EAE6' });
      }
      const totalPos = parts.reduce((s, p) => s + p.val, 0);

      state.donutChart = new Chart(donutCanvas.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: parts.map(p => p.label),
          datasets: [{
            data: parts.map(p => p.val),
            backgroundColor: parts.map(p => p.color),
            borderColor: '#FFFFFF',
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '58%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: { font: { family: CHART_FONT, size: 11 }, boxWidth: 11, padding: 10, color: '#334155' }
            },
            tooltip: {
              bodyFont: { family: CHART_FONT },
              callbacks: {
                label: (ctx) => {
                  const val = ctx.raw || 0;
                  const pct = totalPos > 0 ? Math.round((val / totalPos) * 100) : 0;
                  return parts[0].label === 'Chưa có dữ liệu' ? ' Chưa có dữ liệu lương' : ` ${ctx.label}: ${fmtMoney(val)} (${pct}%)`;
                }
              }
            }
          }
        }
      });
    }
  }

  /* --------------------------- Excel Column Schemas --------------------------- */
  function getColumnDefs(sheet) {
    if (sheet === 'FIXED') {
      return {
        groups: [
          { label: 'Thông Tin Nhân Sự', span: 3, cls: 'xls-grp-info' },
          { label: 'Lương Chính', span: 6, cls: 'xls-grp-main' },
          { label: 'Phụ Cấp & Thưởng', span: 7, cls: 'xls-grp-allow' },
          { label: 'Tổng Hợp', span: 3, cls: 'xls-grp-sum' },
          { label: 'Chi Trả & Ghi Chú', span: 3, cls: 'xls-grp-pay' }
        ],
        cols: [
          { key: 'code', label: 'Mã GV', cls: 'xls-sticky-1 xls-code', type: 'text' },
          { key: 'name', label: 'Họ và Tên', cls: 'xls-sticky-2 xls-name', type: 'text' },
          { key: 'position', label: 'Chức Vụ', cls: 'xls-text', type: 'text' },
          { key: 'baseSalary', label: 'Lương Cơ Bản', type: 'money', sum: true },
          { key: 'stdDays', label: 'Ngày Chuẩn', type: 'dec' },
          { key: 'dailyRate', label: 'Lương / Ngày', type: 'money' },
          { key: 'daysX', label: 'Công (X)', type: 'dec', sum: true },
          { key: 'salaryByDays', label: 'Lương Ngày Công', type: 'money', sum: true },
          { key: 'salaryBySlots', label: 'Lương Giờ (GH)', type: 'money', sum: true },
          { key: 'otSlots', label: 'Ca TC', type: 'dec', sum: true },
          { key: 'otPay', label: 'Tiền Tăng Ca', type: 'money', sum: true },
          { key: 'boardingPay', label: 'Bán Trú', type: 'money', sum: true },
          { key: 'attAllow', label: 'Chuyên Cần', type: 'money', sum: true },
          { key: 'effBonus', label: 'Hiệu Quả CV', type: 'money', sum: true },
          { key: 'lunchTravel', label: 'Cơm & Đi Lại', type: 'money', sum: true, get: r => r.lunchPay + r.travelPay },
          { key: 'otherBonusTotal', label: 'Thưởng & PS (+)', type: 'add', sum: true },
          { key: 'totalIncome', label: 'TỔNG THU', cls: 'xls-total-inc', type: 'money', sum: true },
          { key: 'totalDeductions', label: 'Khấu Trừ (-)', headerCls: 'xls-col-ded', cls: 'xls-ded', type: 'ded', sum: true },
          { key: 'netSalary', label: 'THỰC LĨNH', headerCls: 'xls-col-net', cls: 'xls-net', type: 'money', sum: true },
          { key: 'paid', label: 'Trạng Thái', type: 'paid' },
          { key: 'note', label: 'Nhận Xét / Ghi Chú', cls: 'xls-note', type: 'text' },
          { key: 'action', label: 'Phiếu', type: 'action' }
        ]
      };
    }

    if (sheet === 'HOURLY') {
      return {
        groups: [
          { label: 'Thông Tin Nhân Sự', span: 3, cls: 'xls-grp-info' },
          { label: 'Lương Theo Ca Dạy', span: 3, cls: 'xls-grp-main' },
          { label: 'Bán Trú & Thưởng', span: 5, cls: 'xls-grp-allow' },
          { label: 'Tổng Hợp', span: 3, cls: 'xls-grp-sum' },
          { label: 'Chi Trả & Ghi Chú', span: 3, cls: 'xls-grp-pay' }
        ],
        cols: [
          { key: 'code', label: 'Mã GV', cls: 'xls-sticky-1 xls-code', type: 'text' },
          { key: 'name', label: 'Họ và Tên', cls: 'xls-sticky-2 xls-name', type: 'text' },
          { key: 'position', label: 'Chức Vụ', cls: 'xls-text', type: 'text' },
          { key: 'slots', label: 'Tổng Ca', type: 'dec', sum: true },
          { key: 'slotRate', label: 'Đơn Giá / Ca', type: 'money' },
          { key: 'salaryBySlots', label: 'Lương Theo Ca', type: 'money', sum: true },
          { key: 'boardingDays', label: 'Buổi BT', type: 'dec', sum: true },
          { key: 'boardingPay', label: 'Phụ Cấp Bán Trú', type: 'money', sum: true },
          { key: 'attAllow', label: 'Chuyên Cần', type: 'money', sum: true },
          { key: 'effBonus', label: 'Hiệu Quả CV', type: 'money', sum: true },
          { key: 'otherBonusTotal', label: 'Thưởng & PS (+)', type: 'add', sum: true },
          { key: 'totalIncome', label: 'TỔNG THU', cls: 'xls-total-inc', type: 'money', sum: true },
          { key: 'totalDeductions', label: 'Khấu Trừ (-)', headerCls: 'xls-col-ded', cls: 'xls-ded', type: 'ded', sum: true },
          { key: 'netSalary', label: 'THỰC LĨNH', headerCls: 'xls-col-net', cls: 'xls-net', type: 'money', sum: true },
          { key: 'paid', label: 'Trạng Thái', type: 'paid' },
          { key: 'note', label: 'Ghi Chú', cls: 'xls-note', type: 'text' },
          { key: 'action', label: 'Phiếu', type: 'action' }
        ]
      };
    }

    // ALL — unified horizontal Excel sheet combining FIXED + HOURLY
    return {
      groups: [
        { label: 'Thông Tin Nhân Sự', span: 3, cls: 'xls-grp-info' },
        { label: 'Lương Chính (Cứng & Giờ)', span: 4, cls: 'xls-grp-main' },
        { label: 'Phụ Cấp & Thưởng', span: 6, cls: 'xls-grp-allow' },
        { label: 'Tổng Hợp & Khấu Trừ', span: 3, cls: 'xls-grp-sum' },
        { label: 'Chi Trả & Thao Tác', span: 3, cls: 'xls-grp-pay' }
      ],
      cols: [
        { key: 'code', label: 'Mã GV', cls: 'xls-sticky-1 xls-code', type: 'text' },
        { key: 'name', label: 'Họ và Tên', cls: 'xls-sticky-2 xls-name', type: 'text' },
        { key: 'typeBadge', label: 'Hình Thức', type: 'badge' },
        { key: 'rateOrBase', label: 'Lương CB / Giá Ca', type: 'money', get: r => r.isFixed ? r.baseSalary : r.slotRate },
        { key: 'workUnit', label: 'Công (X) / Ca', type: 'center', get: r => {
            if (r.isDual) return `${fmtDec(r.daysX)} ng + ${fmtDec(r.slots)} ca`;
            return r.isFixed ? `${fmtDec(r.daysX)} ng` : `${fmtDec(r.slots)} ca`;
          }
        },
        { key: 'salaryByDays', label: 'Lương Ngày Công', type: 'money', sum: true },
        { key: 'salaryBySlots', label: 'Lương Theo Ca', type: 'money', sum: true },
        { key: 'otPay', label: 'Tăng Ca', type: 'money', sum: true },
        { key: 'boardingPay', label: 'Bán Trú', type: 'money', sum: true },
        { key: 'attAllow', label: 'Chuyên Cần', type: 'money', sum: true },
        { key: 'effBonus', label: 'Hiệu Quả CV', type: 'money', sum: true },
        { key: 'lunchTravel', label: 'Cơm & Đi Lại', type: 'money', sum: true, get: r => r.lunchPay + r.travelPay },
        { key: 'otherBonusTotal', label: 'Thưởng & PS (+)', type: 'add', sum: true },
        { key: 'totalIncome', label: 'TỔNG THU', cls: 'xls-total-inc', type: 'money', sum: true },
        { key: 'totalDeductions', label: 'Khấu Trừ (-)', headerCls: 'xls-col-ded', cls: 'xls-ded', type: 'ded', sum: true },
        { key: 'netSalary', label: 'THỰC LĨNH', headerCls: 'xls-col-net', cls: 'xls-net', type: 'money', sum: true },
        { key: 'paid', label: 'Trạng Thái', type: 'paid' },
        { key: 'note', label: 'Ghi Chú', cls: 'xls-note', type: 'text' },
        { key: 'action', label: 'Phiếu', type: 'action' }
      ]
    };
  }

  /* --------------------------- Render Excel Table --------------------------- */
  function renderExcelTable() {
    const thead = document.getElementById('xls-thead');
    const tbody = document.getElementById('xls-tbody');
    const tfoot = document.getElementById('xls-tfoot');
    if (!thead || !tbody || !tfoot) return;

    const schema = getColumnDefs(state.sheet);
    const cols = schema.cols;
    // Fix ALL group span accurately (computed directly from column counts)
    const groups = schema.groups.map(g => ({ ...g }));
    if (state.sheet === 'ALL') {
      // 3 (info) + 4 (main: rateOrBase, workUnit, salaryByDays, salaryBySlots) + 6 (allow: otPay, boardingPay, attAllow, effBonus, lunchTravel, otherBonusTotal) + 3 (sum) + 3 (pay) = 19
      groups[1].span = 4;
      groups[2].span = 6;
    }

    const rows = getFilteredRows();
    const sheetTitleMap = {
      ALL: `Bảng Lương Ngang Tháng ${state.month}/${state.year} — Tổng Hợp Tất Cả GV`,
      FIXED: `Bảng Lương Ngang Tháng ${state.month}/${state.year} — Lương Cứng`,
      HOURLY: `Bảng Lương Ngang Tháng ${state.month}/${state.year} — Lương Theo Giờ`
    };
    const stEl = document.getElementById('xls-sheet-title');
    if (stEl) stEl.textContent = sheetTitleMap[state.sheet] || sheetTitleMap.ALL;
    const rcEl = document.getElementById('xls-row-count');
    if (rcEl) rcEl.textContent = `${rows.length} dòng`;

    // 1. Column letters row (A, B, C...)
    const lettersHtml = `<tr class="xls-letters">
      <th class="xls-corner">#</th>
      ${cols.map((c, idx) => `<th class="${(c.cls || '').includes('xls-sticky-1') ? 'xls-sticky-1' : ((c.cls || '').includes('xls-sticky-2') ? 'xls-sticky-2' : '')}">${colLetter(idx)}</th>`).join('')}
    </tr>`;

    // 2. Group headers row
    let colCursor = 0;
    const groupsHtml = `<tr class="xls-groups">
      <th class="xls-corner"></th>
      ${groups.map(g => {
        let stickyCls = '';
        if (colCursor === 0 && g.span >= 3) stickyCls = '';
        colCursor += g.span;
        return `<th colspan="${g.span}" class="${g.cls}">${esc(g.label)}</th>`;
      }).join('')}
    </tr>`;

    // 3. Column titles row
    const titlesHtml = `<tr class="xls-cols">
      <th class="xls-corner">STT</th>
      ${cols.map(c => {
        const sCls = (c.cls || '').includes('xls-sticky-1') ? 'xls-sticky-1' : ((c.cls || '').includes('xls-sticky-2') ? 'xls-sticky-2' : '');
        return `<th class="${sCls} ${c.headerCls || ''}">${esc(c.label)}</th>`;
      }).join('')}
    </tr>`;

    thead.innerHTML = lettersHtml + groupsHtml + titlesHtml;

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${cols.length + 1}" style="padding:36px; text-align:center; color:#64748B;">Không có dữ liệu bảng lương phù hợp bộ lọc tháng ${state.month}/${state.year}.</td></tr>`;
      tfoot.innerHTML = '';
      return;
    }

    // Build body rows
    tbody.innerHTML = rows.map((r, rIdx) => {
      const excelRowNum = rIdx + 1;
      const cellsHtml = cols.map((c, cIdx) => {
        const ref = `${colLetter(cIdx)}${excelRowNum}`;
        const rawVal = c.get ? c.get(r) : r[c.key];
        let tdCls = c.cls || '';
        let display = '';
        let formula = '';

        if (c.type === 'badge') {
          tdCls += ' xls-center';
          const chipCls = r.isDual ? 'xls-type-chip--dual' : (r.isFixed ? 'xls-type-chip--fixed' : 'xls-type-chip--hourly');
          const chipTxt = r.isDual ? 'Cứng + Giờ' : (r.isFixed ? 'Lương cứng' : 'Lương giờ');
          display = `<span class="xls-type-chip ${chipCls}">${chipTxt}</span>`;
          formula = `${r.code} — ${r.name} (${chipTxt})`;
        } else if (c.type === 'paid') {
          tdCls += ' xls-center';
          display = `<button type="button" class="xls-paid-btn${r.isPaid ? ' is-paid' : ''}" data-xls-paid="${r.empId}" onclick="event.stopPropagation(); window.payrollStatsModule.togglePaid(${r.empId})" title="${r.isPaid ? 'Đã chuyển khoản — bấm để hoàn về Chờ chi' : 'Bấm để đánh dấu Đã chuyển khoản'}">${r.isPaid ? '✓ Đã chuyển' : '○ Chờ chi'}</button>`;
          formula = r.isPaid ? `"Đã chuyển khoản"${r.paidAt ? ' — ' + r.paidAt : ''}` : '"Chờ chi trả"';
        } else if (c.type === 'action') {
          tdCls += ' xls-center';
          display = `<a href="phieu-luong?employee_id=${r.empId}&month=${state.month}&year=${state.year}&branch_id=${state.branchId}" target="_blank" style="color:#0B5E4E; font-weight:700; text-decoration:underline; font-size:11.5px;" onclick="event.stopPropagation();">Mở phiếu</a>`;
          formula = `HYPERLINK("phieu-luong?employee_id=${r.empId}")`;
        } else if (c.type === 'money') {
          const num = Math.round(n(rawVal));
          tdCls += num === 0 ? ' xls-muted' : ' xls-num';
          display = num === 0 ? '-' : num.toLocaleString('vi-VN');
          formula = buildFormulaHint(c.key, r, cIdx, excelRowNum, cols);
        } else if (c.type === 'add') {
          const num = Math.round(n(rawVal));
          tdCls += num === 0 ? ' xls-muted' : ' xls-num xls-add';
          display = num === 0 ? '-' : '+' + num.toLocaleString('vi-VN');
          formula = `=${num} (Thưởng ${fmtNumOnly(r.bonus)} + Dạy thế ${fmtNumOnly(r.subPay)} + Áo ${fmtNumOnly(r.uniformFee)} + PS ${fmtNumOnly(r.customAdd)})`;
        } else if (c.type === 'ded') {
          const num = Math.round(n(rawVal));
          tdCls += num === 0 ? ' xls-muted' : ' xls-num xls-ded';
          display = num === 0 ? '-' : '-' + num.toLocaleString('vi-VN');
          formula = `=-${num} (Khấu trừ cơ bản ${fmtNumOnly(r.deductionsBase)} + PS trừ ${fmtNumOnly(r.customDed)})`;
        } else if (c.type === 'dec') {
          tdCls += ' xls-center';
          display = fmtDec(rawVal);
          formula = `${rawVal ?? 0}`;
        } else if (c.type === 'center') {
          tdCls += ' xls-center';
          display = esc(rawVal);
          formula = String(rawVal ?? '');
        } else {
          if (!tdCls.includes('xls-text') && !tdCls.includes('xls-code') && !tdCls.includes('xls-name') && !tdCls.includes('xls-note')) {
            tdCls += ' xls-text';
          }
          display = rawVal ? esc(rawVal) : '-';
          formula = String(rawVal ?? '');
        }

        return `<td class="${tdCls.trim()}" data-ref="${ref}" data-formula="${esc(formula)}" title="${c.type === 'text' || c.key === 'note' ? esc(rawVal) : ''}">${display}</td>`;
      }).join('');

      return `<tr data-emp-id="${r.empId}" ondblclick="window.open('phieu-luong?employee_id=${r.empId}&month=${state.month}&year=${state.year}&branch_id=${state.branchId}','_blank')">
        <td class="xls-rownum">${excelRowNum}</td>
        ${cellsHtml}
      </tr>`;
    }).join('');

    // Build Accounting Total & Average Footer Rows
    const totalCells = cols.map((c, cIdx) => {
      const ref = `${colLetter(cIdx)}TOTAL`;
      if (cIdx === 0) return `<td class="xls-sticky-1" style="text-align:center;">∑</td>`;
      if (cIdx === 1) return `<td class="xls-sticky-2">TỔNG CỘNG (${rows.length} GV)</td>`;
      if (!c.sum) return `<td></td>`;
      const sumVal = rows.reduce((s, r) => s + n(c.get ? c.get(r) : r[c.key]), 0);
      const disp = (c.type === 'dec') ? fmtDec(sumVal) : (c.type === 'ded' && sumVal > 0 ? '-' + Math.round(sumVal).toLocaleString('vi-VN') : Math.round(sumVal).toLocaleString('vi-VN'));
      const formula = `=SUM(${colLetter(cIdx)}1:${colLetter(cIdx)}${rows.length})  →  ${disp}`;
      const alignCls = c.type === 'dec' ? 'text-align:center;' : 'text-align:right; font-variant-numeric:tabular-nums;';
      return `<td style="${alignCls}${c.key === 'totalDeductions' ? ' color:#9F1239;' : ''}" data-ref="${ref}" data-formula="${esc(formula)}">${disp}</td>`;
    }).join('');

    const avgCells = cols.map((c, cIdx) => {
      if (cIdx === 0) return `<td class="xls-sticky-1" style="text-align:center;">Ø</td>`;
      if (cIdx === 1) return `<td class="xls-sticky-2">TRUNG BÌNH / GV</td>`;
      if (!c.sum || (c.type !== 'money' && c.type !== 'add' && c.type !== 'ded')) return `<td></td>`;
      const sumVal = rows.reduce((s, r) => s + n(c.get ? c.get(r) : r[c.key]), 0);
      const avgVal = rows.length > 0 ? Math.round(sumVal / rows.length) : 0;
      const disp = avgVal === 0 ? '-' : (c.type === 'ded' ? '-' + avgVal.toLocaleString('vi-VN') : avgVal.toLocaleString('vi-VN'));
      return `<td style="text-align:right; font-variant-numeric:tabular-nums;">${disp}</td>`;
    }).join('');

    tfoot.innerHTML = `
      <tr class="xls-total-row">
        <td class="xls-rownum">∑</td>
        ${totalCells}
      </tr>
      <tr class="xls-avg-row">
        <td class="xls-rownum">Ø</td>
        ${avgCells}
      </tr>
    `;

    // Bind cell click -> update Excel Formula Bar & active outline
    tbody.querySelectorAll('td[data-ref]').forEach(td => {
      td.addEventListener('click', () => {
        document.querySelectorAll('#xls-table td.xls-cell-active').forEach(x => x.classList.remove('xls-cell-active'));
        td.classList.add('xls-cell-active');
        const refEl = document.getElementById('xls-cell-ref');
        const fxEl = document.getElementById('xls-formula-text');
        if (refEl) refEl.textContent = td.dataset.ref || '';
        if (fxEl) fxEl.textContent = td.dataset.formula || td.textContent.trim();
      });
    });
    tfoot.querySelectorAll('td[data-ref]').forEach(td => {
      td.addEventListener('click', () => {
        const refEl = document.getElementById('xls-cell-ref');
        const fxEl = document.getElementById('xls-formula-text');
        if (refEl) refEl.textContent = td.dataset.ref || '';
        if (fxEl) fxEl.textContent = td.dataset.formula || td.textContent.trim();
      });
    });
  }

  function buildFormulaHint(key, r, cIdx, rowNum, cols) {
    if (key === 'salaryByDays') {
      return `=${Math.round(r.dailyRate)} * ${r.daysX}  (Lương/ngày × Số ngày công X) = ${Math.round(r.salaryByDays).toLocaleString('vi-VN')}`;
    }
    if (key === 'dailyRate') {
      return `=${Math.round(r.baseSalary)} / ${r.stdDays}  (Lương CB ÷ Ngày chuẩn) = ${Math.round(r.dailyRate).toLocaleString('vi-VN')}`;
    }
    if (key === 'salaryBySlots') {
      return `=${Math.round(r.slots * 100) / 100} ca × ${Math.round(r.slotRate).toLocaleString('vi-VN')} = ${Math.round(r.salaryBySlots).toLocaleString('vi-VN')}`;
    }
    if (key === 'totalIncome') {
      return `=SUM(Thu nhập ${r.name}) = ${Math.round(r.totalIncome).toLocaleString('vi-VN')}`;
    }
    if (key === 'netSalary') {
      const incIdx = cols.findIndex(x => x.key === 'totalIncome');
      const dedIdx = cols.findIndex(x => x.key === 'totalDeductions');
      if (incIdx >= 0 && dedIdx >= 0) {
        return `=${colLetter(incIdx)}${rowNum} - ${colLetter(dedIdx)}${rowNum}  (${Math.round(r.totalIncome).toLocaleString('vi-VN')} - ${Math.round(r.totalDeductions).toLocaleString('vi-VN')}) = ${Math.round(r.netSalary).toLocaleString('vi-VN')}`;
      }
      return `=${Math.round(r.totalIncome)} - ${Math.round(r.totalDeductions)} = ${Math.round(r.netSalary).toLocaleString('vi-VN')}`;
    }
    return String(Math.round(n(r[key])));
  }

  /* --------------------------- Live Paid Toggle --------------------------- */
  async function togglePaid(empId) {
    const all = [...state.fixedList, ...state.hourlyList];
    const target = all.find(x => Number(x.employee_id || x.id) === Number(empId));
    if (!target) return;
    const willPay = String(target.status || '').toUpperCase() !== 'PAID';

    const res = await api.post('payroll.php?action=toggle_paid', {
      employee_id: empId,
      month: state.month,
      year: state.year,
      paid: willPay ? 1 : 0
    });

    if (res.status === 'success') {
      const info = res.data?.items?.[0] || {};
      const newStatus = info.status || (willPay ? 'PAID' : 'DRAFT');
      const newPaidAt = info.paid_at || null;
      all.forEach(x => {
        if (Number(x.employee_id || x.id) === Number(empId)) {
          x.status = newStatus;
          x.paid_at = newPaidAt;
        }
      });
      utils.showToast(willPay ? `Đã chuyển khoản: ${target.full_name}` : `Chuyển về Chờ chi: ${target.full_name}`, 'success');
      renderAll();
    } else {
      utils.showToast(res.message || 'Không thể cập nhật trạng thái chuyển khoản', 'error');
    }
  }

  window.payrollStatsModule = {
    loadAndRender,
    togglePaid,
    getState: () => state
  };
})();
