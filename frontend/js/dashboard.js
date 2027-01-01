/**
 * LOGIC TRANG DASHBOARD TỔNG QUAN — EXECUTIVE HRIS ANALYTICS
 * Gồm 3 biểu đồ thời gian thực:
 *  1. Chấm công & Ca dạy 7 ngày gần nhất (tự động lấy xuyên tháng, cả Lương cứng + Lương giờ)
 *  2. Cơ cấu nhân sự theo hình thức lương & tình trạng hồ sơ (Doughnut)
 *  3. Quỹ lương thực lãnh 6 tháng gần nhất (Stacked Bar)
 */

let weeklyChartInstance = null;
let hrStructureChartInstance = null;
let payrollTrendChartInstance = null;

const CHART_FONT = "'Be Vietnam Pro', 'Plus Jakarta Sans', system-ui, sans-serif";

document.addEventListener('DOMContentLoaded', async () => {
  await auth.checkSession();
  utils.initIcons();
  utils.initSidebarToggle();

  initLiveClock();

  const branchSelect = document.getElementById('sidebar-branch-select');
  const currentBranchId = utils.getCurrentBranchId();
  if (branchSelect) {
    branchSelect.value = currentBranchId;
    branchSelect.addEventListener('change', (e) => {
      utils.setCurrentBranchId(e.target.value);
      loadDashboardData();
    });
  }

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());

  await loadDashboardData();
});

function initLiveClock() {
  const clockEl = document.getElementById('live-clock');
  const dateEl = document.getElementById('current-date-text');

  const update = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('vi-VN', { hour12: false });
    const dateStr = now.toLocaleDateString('vi-VN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    if (clockEl) clockEl.textContent = timeStr;
    if (dateEl) dateEl.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  };
  update();
  setInterval(update, 1000);
}

async function loadDashboardData() {
  const branchId = utils.getCurrentBranchId();
  const branchName = branchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  const pageTitle = document.getElementById('page-branch-title');
  if (pageTitle) pageTitle.textContent = branchName;

  // Cập nhật công chuẩn thực tế của tháng hiện tại
  const now = new Date();
  const curM = now.getMonth() + 1;
  const curY = now.getFullYear();
  const calInfo = utils.getMonthCalendarInfo(curM, curY);
  const stdEl = document.getElementById('stat-standard-days');
  const stdDescEl = document.getElementById('stat-standard-desc');
  if (stdEl) stdEl.textContent = calInfo.offSunDays;
  if (stdDescEl) stdDescEl.textContent = `Tháng ${curM}/${curY} (Nghỉ CN)`;

  // Lấy danh sách giáo viên cơ sở
  const res = await api.get('employees.php', { branch_id: branchId });
  const tbody = document.getElementById('quick-employee-tbody');
  let activeEmployees = [];

  if (res.status === 'success' && res.data) {
    activeEmployees = res.data.filter(e => e.status !== 'RESIGNED');
    const fixedCount = activeEmployees.filter(e => e.salary_type === 'FIXED').length;
    const hourlyCount = activeEmployees.filter(e => e.salary_type === 'HOURLY').length;

    document.getElementById('stat-total-emp').textContent = activeEmployees.length;
    document.getElementById('stat-fixed-emp').textContent = fixedCount;
    document.getElementById('stat-hourly-emp').textContent = hourlyCount;

    if (activeEmployees.length === 0) {
      tbody.innerHTML = `
        <tr><td colspan="6">
          <div class="hk-empty-state">
            <div class="hk-empty-state__title">Chưa có giáo viên nào</div>
            <div class="hk-empty-state__desc">Vào mục Hồ sơ giáo viên để thêm nhân sự cho cơ sở này.</div>
          </div>
        </td></tr>`;
    } else {
      tbody.innerHTML = activeEmployees.map(emp => {
        const isFixed = emp.salary_type === 'FIXED';
        const isDual = isFixed && emp.has_hourly_work == 1;
        const salaryDisplay = isDual
          ? `${utils.formatCurrency(emp.base_salary)} + ${utils.formatCurrency(emp.hourly_rate || 150000)}/ca`
          : (isFixed
              ? `${utils.formatCurrency(emp.base_salary)}/tháng`
              : `${utils.formatCurrency(emp.hourly_rate)}/ca`);
        const typeBadge = isDual
          ? `<span class="badge badge-info">Cứng + Giờ</span>`
          : (isFixed
              ? `<span class="badge badge-success">Lương cứng</span>`
              : `<span class="badge badge-warning">Lương giờ</span>`);

        return `
          <tr>
            <td>
              <div class="hk-table__person">
                <div class="hk-avatar">${utils.escapeHtml(utils.getInitials(emp.full_name))}</div>
                <div class="hk-table__person-meta">
                  <span class="hk-table__person-name">${utils.escapeHtml(emp.full_name)}</span>
                  <span class="hk-table__person-sub">${utils.escapeHtml(emp.employee_code)}${emp.phone ? ' · ' + utils.escapeHtml(emp.phone) : ''}</span>
                </div>
              </div>
            </td>
            <td class="hk-col-mobile-hide">${utils.escapeHtml(emp.position || '-')}</td>
            <td class="hk-col-mobile-hide">${utils.escapeHtml(emp.phone || '-')}</td>
            <td>${typeBadge}</td>
            <td><strong style="font-variant-numeric: tabular-nums;">${salaryDisplay}</strong></td>
            <td style="text-align: right;">
              <a href="cham-cong" class="btn btn-hk-outline btn-sm" title="Vào chấm công">
                <i data-lucide="calendar-check"></i> <span class="hide-mobile">Chấm công</span>
              </a>
            </td>
          </tr>
        `;
      }).join('');
    }
    utils.initIcons();
  } else {
    tbody.innerHTML = `<tr><td colspan="6"><div class="hk-empty-state"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi tải dữ liệu: ${utils.escapeHtml(res.message)}</div></div></td></tr>`;
  }

  // Nhắc việc nhân sự + vẽ song song cả 3 biểu đồ quản trị nhân sự
  renderHrReminders(activeEmployees, res.status === 'success');
  renderHrStructureChart(activeEmployees);
  await Promise.all([
    loadWeeklyAttendanceChart(branchId),
    loadPayrollTrendChart(branchId)
  ]);
}

function showChartFallback(canvasId, message) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !canvas.parentElement) return;
  canvas.parentElement.innerHTML = `
    <div style="height:100%; display:flex; align-items:center; justify-content:center; text-align:center; color:var(--hk-muted); font-size:13px; padding:16px;">
      ${utils.escapeHtml(message)}
    </div>`;
}

// =========================================================================
// BIỂU ĐỒ 1: CHẤM CÔNG & CA DẠY 7 NGÀY GẦN NHẤT (XUYÊN THÁNG)
// =========================================================================
async function loadWeeklyAttendanceChart(branchId) {
  const canvas = document.getElementById('weekly-attendance-chart');
  if (!canvas) return;
  if (typeof Chart === 'undefined') {
    showChartFallback('weekly-attendance-chart', 'Không thể nạp thư viện biểu đồ Chart.js (kiểm tra kết nối mạng).');
    return;
  }

  const today = new Date();
  const shortDays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayPoints = [];
  const monthKeys = new Map();

  for (let i = 6; i >= 0; i--) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const d = dt.getDate();
    const m = dt.getMonth() + 1;
    const y = dt.getFullYear();
    const key = `${y}-${m}`;
    monthKeys.set(key, { month: m, year: y });
    dayPoints.push({ d, m, y, key, label: `${shortDays[dt.getDay()]} ${d}/${m}` });
  }

  // Nạp dữ liệu chấm công (cả Lương cứng & Lương giờ) cho tất cả các tháng nằm trong cửa sổ 7 ngày
  const fixedByMonth = {};
  const hourlyByMonth = {};
  const tasks = [];
  for (const [key, { month, year }] of monthKeys.entries()) {
    tasks.push(
      api.get('attendance.php', { branch_id: branchId, salary_type: 'FIXED', month, year })
        .then(r => { fixedByMonth[key] = (r.status === 'success' && Array.isArray(r.data?.employees)) ? r.data.employees : []; })
        .catch(() => { fixedByMonth[key] = []; })
    );
    tasks.push(
      api.get('attendance.php', { branch_id: branchId, salary_type: 'HOURLY', month, year })
        .then(r => { hourlyByMonth[key] = (r.status === 'success' && Array.isArray(r.data?.employees)) ? r.data.employees : []; })
        .catch(() => { hourlyByMonth[key] = []; })
    );
  }
  await Promise.all(tasks);

  const labels = [];
  const presentData = [];
  const slotsData = [];
  const absentData = [];

  for (const pt of dayPoints) {
    labels.push(pt.label);
    let pCount = 0;
    let aCount = 0;
    let totalSlots = 0;

    (fixedByMonth[pt.key] || []).forEach(emp => {
      const att = emp.attendance_days ? emp.attendance_days[pt.d] : null;
      if (!att) return;
      const sym = String(att.work_symbol || att.salary_symbol || '').trim().toUpperCase();
      if (sym.startsWith('X') || sym.startsWith('0.5') || sym.startsWith('L') || sym === 'CT' || sym === 'TC') {
        pCount++;
      } else if (sym === 'P' || sym === 'K' || sym === 'THIẾU') {
        aCount++;
      }
    });

    (hourlyByMonth[pt.key] || []).forEach(emp => {
      const att = emp.attendance_days ? emp.attendance_days[pt.d] : null;
      if (!att) return;
      const slots = parseFloat(att.slots_count || 0) || 0;
      if (slots > 0) totalSlots += slots;
    });

    presentData.push(pCount);
    slotsData.push(Math.round(totalSlots * 10) / 10);
    absentData.push(aCount);
  }

  if (weeklyChartInstance) weeklyChartInstance.destroy();

  weeklyChartInstance = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Có mặt (Lương cứng)',
          data: presentData,
          backgroundColor: '#0F6A5B',
          borderRadius: 6,
          maxBarThickness: 22
        },
        {
          label: 'Tổng ca dạy (Lương giờ)',
          data: slotsData,
          backgroundColor: '#38BDF8',
          borderRadius: 6,
          maxBarThickness: 22
        },
        {
          label: 'Nghỉ / Phép',
          data: absentData,
          backgroundColor: '#F59E0B',
          borderRadius: 6,
          maxBarThickness: 22
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          grid: { display: false },
          ticks: { font: { family: CHART_FONT, size: 11.5, weight: '500' }, color: '#60756F' }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 5,
          grid: { color: 'rgba(16, 42, 36, 0.06)' },
          ticks: { precision: 0, font: { family: CHART_FONT, size: 11 }, color: '#60756F' }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 8,
            padding: 14,
            font: { family: CHART_FONT, size: 12, weight: '600' },
            color: '#3A504A'
          }
        },
        tooltip: {
          backgroundColor: '#0B4239',
          padding: 10,
          cornerRadius: 9,
          titleFont: { family: CHART_FONT, size: 12.5, weight: '700' },
          bodyFont: { family: CHART_FONT, size: 12 }
        }
      }
    }
  });
}

// =========================================================================
// BIỂU ĐỒ 2: CƠ CẤU NHÂN SỰ & TÌNH TRẠNG HỒ SƠ (DOUGHNUT)
// =========================================================================
function renderHrStructureChart(employees) {
  const canvas = document.getElementById('hr-structure-chart');
  const bankEl = document.getElementById('stat-bank-ratio');
  const accEl = document.getElementById('stat-acc-ratio');

  const total = employees.length;
  const dualCount = employees.filter(e => e.salary_type === 'FIXED' && e.has_hourly_work == 1).length;
  const pureFixedCount = employees.filter(e => e.salary_type === 'FIXED' && e.has_hourly_work != 1).length;
  const hourlyCount = employees.filter(e => e.salary_type === 'HOURLY').length;

  const hasBankCount = employees.filter(e => (e.bank_account && String(e.bank_account).trim() !== '') || (e.bank_qr_image && String(e.bank_qr_image).trim() !== '')).length;
  const hasAccCount = employees.filter(e => e.has_account == 1 || e.user_id || e.user_username).length;

  if (bankEl) bankEl.textContent = `${hasBankCount}/${total} hồ sơ`;
  if (accEl) accEl.textContent = `${hasAccCount}/${total} tài khoản`;

  if (!canvas || typeof Chart === 'undefined') return;
  if (hrStructureChartInstance) hrStructureChartInstance.destroy();

  const labels = ['Lương cứng', 'Lương theo giờ'];
  const values = [pureFixedCount, hourlyCount];
  const colors = ['#0B5E4E', '#F59E0B'];
  if (dualCount > 0) {
    labels.push('Cứng + Giờ');
    values.push(dualCount);
    colors.push('#2563EB');
  }

  // Plugin vẽ con số tổng ngay chính giữa vòng Doughnut
  const centerTextPlugin = {
    id: 'hrCenterText',
    afterDraw(chart) {
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      const cx = (chartArea.left + chartArea.right) / 2;
      const cy = (chartArea.top + chartArea.bottom) / 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 22px ${CHART_FONT}`;
      ctx.fillStyle = '#102A24';
      ctx.fillText(String(total), cx, cy - 8);
      ctx.font = `600 11px ${CHART_FONT}`;
      ctx.fillStyle = '#60756F';
      ctx.fillText('nhân sự', cx, cy + 12);
      ctx.restore();
    }
  };

  hrStructureChartInstance = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: total > 0 ? values : [1],
        backgroundColor: total > 0 ? colors : ['#E2EAE6'],
        borderWidth: 2,
        borderColor: '#FFFFFF',
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: {
          position: 'right',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 8,
            padding: 12,
            font: { family: CHART_FONT, size: 12, weight: '600' },
            color: '#3A504A'
          }
        },
        tooltip: {
          enabled: total > 0,
          backgroundColor: '#0B4239',
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label(ctx) {
              const v = ctx.parsed || 0;
              const pct = total > 0 ? Math.round((v / total) * 100) : 0;
              return ` ${ctx.label}: ${v} người (${pct}%)`;
            }
          }
        }
      }
    },
    plugins: [centerTextPlugin]
  });
}

// =========================================================================
// BIỂU ĐỒ 3: QUỸ LƯƠNG THỰC LÃNH 6 THÁNG GẦN NHẤT (STACKED BAR)
// =========================================================================
async function loadPayrollTrendChart(branchId) {
  const canvas = document.getElementById('payroll-trend-chart');
  const badgeEl = document.getElementById('payroll-trend-latest');
  if (!canvas || typeof Chart === 'undefined') return;

  try {
    const res = await api.get('payroll.php', { action: 'trend', branch_id: branchId, months: 6 });
    const series = (res.status === 'success' && Array.isArray(res.data?.series)) ? res.data.series : [];

    const labels = series.map(s => `T${s.month}/${String(s.year).slice(-2)}`);
    const fixedVals = series.map(s => Math.round((Number(s.fixed_total || 0)) / 1000000 * 100) / 100);
    const hourlyVals = series.map(s => Math.round((Number(s.hourly_total || 0)) / 1000000 * 100) / 100);

    // Hiển thị tổng quỹ lương tháng gần nhất có phát sinh
    const latestWithData = [...series].reverse().find(s => Number(s.total_net || 0) > 0);
    if (badgeEl) {
      badgeEl.textContent = latestWithData
        ? `T${latestWithData.month}/${latestWithData.year}: ${utils.formatCurrency(latestWithData.total_net)}`
        : 'Chưa có kỳ lương';
    }

    if (payrollTrendChartInstance) payrollTrendChartInstance.destroy();

    payrollTrendChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Lương cứng (triệu đ)',
            data: fixedVals,
            backgroundColor: '#0B5E4E',
            borderRadius: 6,
            maxBarThickness: 32,
            stack: 'pay'
          },
          {
            label: 'Lương theo giờ (triệu đ)',
            data: hourlyVals,
            backgroundColor: '#5BB5A2',
            borderRadius: 6,
            maxBarThickness: 32,
            stack: 'pay'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { font: { family: CHART_FONT, size: 12, weight: '600' }, color: '#60756F' }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            grid: { color: 'rgba(16, 42, 36, 0.06)' },
            ticks: {
              font: { family: CHART_FONT, size: 11 },
              color: '#60756F',
              callback: (v) => `${v}tr`
            }
          }
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              padding: 14,
              font: { family: CHART_FONT, size: 12, weight: '600' },
              color: '#3A504A'
            }
          },
          tooltip: {
            backgroundColor: '#0B4239',
            padding: 11,
            cornerRadius: 9,
            titleFont: { family: CHART_FONT, size: 12.5, weight: '700' },
            bodyFont: { family: CHART_FONT, size: 12 },
            callbacks: {
              label(ctx) {
                const rawItem = series[ctx.dataIndex];
                const vnd = ctx.datasetIndex === 0 ? (rawItem?.fixed_total || 0) : (rawItem?.hourly_total || 0);
                const name = ctx.datasetIndex === 0 ? 'Lương cứng' : 'Lương theo giờ';
                return ` ${name}: ${utils.formatCurrency(vnd)}`;
              },
              footer(items) {
                const idx = items[0]?.dataIndex;
                const rawItem = series[idx];
                if (!rawItem) return '';
                return `Tổng quỹ lương: ${utils.formatCurrency(rawItem.total_net || 0)}`;
              }
            }
          }
        }
      }
    });
  } catch (err) {
    if (badgeEl) badgeEl.textContent = 'Không thể tải';
    showChartFallback('payroll-trend-chart', 'Chưa thể nạp dữ liệu quỹ lương 6 tháng.');
  }
}

/* ================= NHẮC VIỆC NHÂN SỰ TỰ ĐỘNG ================= */
function parseIsoDateLocal(str) {
  const s = String(str || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s === '0000-00-00') return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return new Date(y, m - 1, d);
}

function addOneMonthLocal(dateObj) {
  const y = dateObj.getFullYear();
  const m = dateObj.getMonth();
  const d = dateObj.getDate();
  const nextMonthLastDay = new Date(y, m + 2, 0).getDate();
  return new Date(y, m + 1, Math.min(d, nextMonthLastDay));
}

function formatShortVN(dateObj) {
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

function renderHrReminders(activeEmployees, ok = true) {
  const probListEl = document.getElementById('hr-alert-prob-list');
  const bdayListEl = document.getElementById('hr-alert-bday-list');
  const docListEl = document.getElementById('hr-alert-doc-list');
  const probCountEl = document.getElementById('hr-alert-prob-count');
  const bdayCountEl = document.getElementById('hr-alert-bday-count');
  const docCountEl = document.getElementById('hr-alert-doc-count');
  const subEl = document.getElementById('hr-alerts-subtitle');
  if (!probListEl || !bdayListEl || !docListEl) return;

  if (!ok) {
    const errLi = `<li class="hr-alert-empty">Chưa tải được dữ liệu nhân sự để rà soát.</li>`;
    probListEl.innerHTML = errLi;
    bdayListEl.innerHTML = errLi;
    docListEl.innerHTML = errLi;
    return;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const curMonth = today.getMonth() + 1;
  const msDay = 86400000;

  // 1. Sắp hết / đến hạn thử việc (-7 đến +10 ngày)
  const probationItems = [];
  // 2. Sinh nhật tháng hiện tại
  const birthdayItems = [];
  // 3. Hồ sơ còn thiếu thông tin/giấy tờ quan trọng
  const missingDocItems = [];

  (activeEmployees || []).forEach(emp => {
    const name = emp.full_name || 'Chưa rõ tên';
    const code = emp.employee_code || '';

    // --- Thử việc ---
    const explicitProbEnd = parseIsoDateLocal(emp.probation_end_date);
    const startDate = parseIsoDateLocal(emp.start_date);
    const probEnd = explicitProbEnd || (startDate ? addOneMonthLocal(startDate) : null);
    if (probEnd) {
      const daysLeft = Math.round((probEnd - today) / msDay);
      if (daysLeft >= -7 && daysLeft <= 10) {
        probationItems.push({ emp, name, code, probEnd, daysLeft });
      }
    }

    // --- Sinh nhật tháng này ---
    const birthDate = parseIsoDateLocal(emp.birth_date);
    if (birthDate && (birthDate.getMonth() + 1) === curMonth) {
      birthdayItems.push({
        emp,
        name,
        code,
        day: birthDate.getDate(),
        isToday: birthDate.getDate() === today.getDate(),
        label: `${String(birthDate.getDate()).padStart(2, '0')}/${String(curMonth).padStart(2, '0')}`
      });
    }

    // --- Thiếu thông tin / giấy tờ ---
    const missing = [];
    const hasBank = Boolean(String(emp.bank_account || '').trim() || String(emp.bank_qr_image || '').trim());
    const hasCccd = Boolean(String(emp.cccd_number || '').trim());
    const hasStart = Boolean(startDate);
    if (!hasBank) missing.push('STK/QR');
    if (!hasCccd) missing.push('CCCD');
    if (!hasStart) missing.push('Ngày vào làm');
    if (missing.length > 0) {
      missingDocItems.push({ emp, name, code, missing });
    }
  });

  probationItems.sort((a, b) => a.daysLeft - b.daysLeft);
  birthdayItems.sort((a, b) => a.day - b.day);
  missingDocItems.sort((a, b) => b.missing.length - a.missing.length);

  // Render cột 1: Thử việc
  if (probCountEl) probCountEl.textContent = probationItems.length;
  probListEl.innerHTML = probationItems.length === 0
    ? `<li class="hr-alert-empty">Không có nhân sự sắp hết thử việc trong 10 ngày tới.</li>`
    : probationItems.map(item => {
        const tagCls = item.daysLeft <= 0 ? 'hr-alert-tag--red' : (item.daysLeft <= 3 ? 'hr-alert-tag--amber' : 'hr-alert-tag--green');
        const tagTxt = item.daysLeft < 0
          ? `Quá hạn ${Math.abs(item.daysLeft)}n`
          : (item.daysLeft === 0 ? 'Hôm nay' : `Còn ${item.daysLeft} ngày`);
        const sub = `${utils.escapeHtml(item.code)} · Hết TV ${formatShortVN(item.probEnd)}`;
        return `
          <li>
            <a href="nhan-su" class="hr-alert-item" title="Mở hồ sơ nhân sự để xét duyệt lên chính thức">
              <div class="hr-alert-item__who">
                <span class="hr-alert-item__name">${utils.escapeHtml(item.name)}</span>
                <span class="hr-alert-item__sub">${sub}</span>
              </div>
              <span class="hr-alert-tag ${tagCls}">${tagTxt}</span>
            </a>
          </li>`;
      }).join('');

  // Render cột 2: Sinh nhật
  if (bdayCountEl) bdayCountEl.textContent = birthdayItems.length;
  bdayListEl.innerHTML = birthdayItems.length === 0
    ? `<li class="hr-alert-empty">Tháng ${curMonth} chưa có dữ liệu sinh nhật nhân sự.</li>`
    : birthdayItems.map(item => {
        const tagCls = item.isToday ? 'hr-alert-tag--pink' : 'hr-alert-tag--muted';
        const tagTxt = item.isToday ? 'Hôm nay!' : item.label;
        return `
          <li>
            <a href="nhan-su" class="hr-alert-item" title="Sinh nhật ngày ${item.label}">
              <div class="hr-alert-item__who">
                <span class="hr-alert-item__name">${utils.escapeHtml(item.name)}</span>
                <span class="hr-alert-item__sub">${utils.escapeHtml(item.code)} · Ngày ${item.label}</span>
              </div>
              <span class="hr-alert-tag ${tagCls}">${tagTxt}</span>
            </a>
          </li>`;
      }).join('');

  // Render cột 3: Thiếu hồ sơ
  if (docCountEl) docCountEl.textContent = missingDocItems.length;
  docListEl.innerHTML = missingDocItems.length === 0
    ? `<li class="hr-alert-empty">Tất cả hồ sơ đã đầy đủ STK/QR, CCCD và ngày vào làm.</li>`
    : missingDocItems.map(item => {
        const tagCls = item.missing.length >= 3 ? 'hr-alert-tag--red' : 'hr-alert-tag--amber';
        return `
          <li>
            <a href="nhan-su" class="hr-alert-item" title="Thiếu: ${utils.escapeHtml(item.missing.join(', '))}">
              <div class="hr-alert-item__who">
                <span class="hr-alert-item__name">${utils.escapeHtml(item.name)}</span>
                <span class="hr-alert-item__sub">${utils.escapeHtml(item.code)} · Thiếu ${utils.escapeHtml(item.missing.join(', '))}</span>
              </div>
              <span class="hr-alert-tag ${tagCls}">${item.missing.length} mục</span>
            </a>
          </li>`;
      }).join('');

  if (subEl) {
    const totalAlerts = probationItems.length + birthdayItems.length + missingDocItems.length;
    subEl.textContent = totalAlerts > 0
      ? `Tháng ${curMonth}/${today.getFullYear()}: ${probationItems.length} thử việc · ${birthdayItems.length} sinh nhật · ${missingDocItems.length} hồ sơ thiếu thông tin`
      : `Tháng ${curMonth}/${today.getFullYear()}: Mọi hồ sơ đều ổn định, chưa có nhắc việc khẩn.`;
  }
}
