/**
 * LOGIC TRANG CHẤM CÔNG 1 CHẠM (KHÔNG CẦN NHẬP GIỜ) & MA TRẬN THÁNG
 * HappyKids HRM — Warm Botanical Teal & Cream
 */

function formatLocalDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const _today = new Date();
const _urlParams = new URLSearchParams(window.location.search);

let currentBranchId = utils.getCurrentBranchId() || 1;
let currentSalaryType = _urlParams.get('type') === 'HOURLY' ? 'HOURLY' : 'FIXED';
let currentMode = 'daily'; // 'daily' | 'matrix'
let currentWorkDate = _urlParams.get('date') || formatLocalDate(_today);
let currentMonth = _urlParams.get('month') ? parseInt(_urlParams.get('month'), 10) : (_today.getMonth() + 1);
let currentYear = _urlParams.get('year') ? parseInt(_urlParams.get('year'), 10) : _today.getFullYear();
let dailyEmployeesList = [];
let matrixData = null;
let fixedStateMap = {};
let isCompactMode = localStorage.getItem('happykids_att_compact') === '1';

const DAY_NAMES = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setSaveDirty(isDirty) {
  const btn = document.getElementById('btn-save-all-daily');
  if (btn) btn.classList.toggle('is-dirty', Boolean(isDirty));
}

document.addEventListener('DOMContentLoaded', async () => {
  await auth.checkSession();
  utils.initIcons();
  utils.initSidebarToggle();

  // Áp dụng chế độ xem gọn nếu đã lưu
  applyCompactModeUI();

  document.getElementById('btn-toggle-compact')?.addEventListener('click', () => {
    isCompactMode = !isCompactMode;
    localStorage.setItem('happykids_att_compact', isCompactMode ? '1' : '0');
    applyCompactModeUI();
  });

  currentBranchId = utils.getCurrentBranchId();
  const branchSelect = document.getElementById('sidebar-branch-select');
  if (branchSelect) {
    branchSelect.value = currentBranchId;
    branchSelect.addEventListener('change', (e) => {
      currentBranchId = parseInt(e.target.value, 10);
      utils.setCurrentBranchId(currentBranchId);
      refreshView();
    });
  }

  // Chế độ xem: Ngày vs Ma trận
  document.getElementById('view-mode-daily')?.addEventListener('click', () => setMode('daily'));
  document.getElementById('view-mode-matrix')?.addEventListener('click', () => setMode('matrix'));

  // Nhóm Lương Cứng vs Lương Giờ
  document.getElementById('tab-fixed')?.addEventListener('click', () => setSalaryType('FIXED'));
  document.getElementById('tab-hourly')?.addEventListener('click', () => setSalaryType('HOURLY'));

  // Điều khiển ngày
  const dateInput = document.getElementById('input-daily-date');
  if (dateInput) {
    dateInput.value = currentWorkDate;
    dateInput.addEventListener('change', (e) => {
      if (!e.target.value) return;
      currentWorkDate = e.target.value;
      const [y, m] = currentWorkDate.split('-').map(Number);
      currentYear = y;
      currentMonth = m;
      syncMonthYearSelects();
      loadDailyAttendance();
    });
  }

  const selectMonth = document.getElementById('select-month');
  if (selectMonth) {
    selectMonth.value = currentMonth;
    selectMonth.addEventListener('change', (e) => {
      currentMonth = parseInt(e.target.value, 10);
      loadMatrixAttendance();
    });
  }

  const selectYear = document.getElementById('select-year');
  if (selectYear) {
    selectYear.value = currentYear;
    selectYear.addEventListener('change', (e) => {
      currentYear = parseInt(e.target.value, 10);
      loadMatrixAttendance();
    });
  }

  document.getElementById('btn-today')?.addEventListener('click', () => {
    const today = new Date();
    currentWorkDate = formatLocalDate(today);
    currentMonth = today.getMonth() + 1;
    currentYear = today.getFullYear();
    if (dateInput) dateInput.value = currentWorkDate;
    syncMonthYearSelects();
    loadDailyAttendance();
  });

  document.getElementById('btn-prev-day')?.addEventListener('click', () => changeDay(-1));
  document.getElementById('btn-next-day')?.addEventListener('click', () => changeDay(1));

  // Chấm nhanh tất cả Đi làm (X)
  document.getElementById('btn-mark-all-present')?.addEventListener('click', markAllFixedPresent);

  // Xuất Excel bảng công
  document.getElementById('btn-export-attendance-excel')?.addEventListener('click', () => {
    const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
    excelExporter.exportAttendanceMatrix(currentBranchId, branchName, currentMonth, currentYear, currentSalaryType);
  });

  // Lưu toàn bộ bảng ngày
  document.getElementById('btn-save-all-daily')?.addEventListener('click', saveAllDailyRecords);

  // Đăng xuất
  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());

  // Đồng bộ UI tab ban đầu
  setSalaryType(currentSalaryType, false);
  refreshView();
});

function applyCompactModeUI() {
  document.getElementById('daily-table-fixed')?.classList.toggle('is-compact', isCompactMode);
  document.getElementById('daily-table-hourly')?.classList.toggle('is-compact', isCompactMode);
  const btn = document.getElementById('btn-toggle-compact');
  if (btn) {
    btn.classList.toggle('btn-hk', isCompactMode);
    btn.classList.toggle('btn-hk-outline', !isCompactMode);
    const lbl = btn.querySelector('span');
    if (lbl) lbl.textContent = isCompactMode ? 'Xem thoáng' : 'Xem gọn';
  }
}

function syncMonthYearSelects() {
  const selM = document.getElementById('select-month');
  const selY = document.getElementById('select-year');
  if (selM) selM.value = currentMonth;
  if (selY) selY.value = currentYear;
}

function changeDay(offset) {
  const [y, m, d] = currentWorkDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offset);
  currentWorkDate = formatLocalDate(dt);
  currentMonth = dt.getMonth() + 1;
  currentYear = dt.getFullYear();
  const dateInput = document.getElementById('input-daily-date');
  if (dateInput) dateInput.value = currentWorkDate;
  syncMonthYearSelects();
  loadDailyAttendance();
}

function setMode(mode) {
  currentMode = mode;
  document.getElementById('view-mode-daily')?.classList.toggle('active', mode === 'daily');
  document.getElementById('view-mode-matrix')?.classList.toggle('active', mode === 'matrix');

  document.getElementById('section-daily-view').style.display = mode === 'daily' ? 'flex' : 'none';
  document.getElementById('section-matrix-view').style.display = mode === 'matrix' ? 'block' : 'none';

  document.getElementById('group-filter-daily').style.display = mode === 'daily' ? 'inline-flex' : 'none';
  document.getElementById('group-filter-matrix').style.display = mode === 'matrix' ? 'flex' : 'none';
  document.getElementById('btn-save-all-daily').style.display = mode === 'daily' ? 'inline-flex' : 'none';
  document.getElementById('btn-toggle-compact').style.display = mode === 'daily' ? 'inline-flex' : 'none';

  if (mode === 'matrix' && currentWorkDate) {
    const [y, m] = currentWorkDate.split('-').map(Number);
    currentYear = y;
    currentMonth = m;
    syncMonthYearSelects();
  }

  refreshView();
}

function setSalaryType(type, shouldReload = true) {
  currentSalaryType = type;
  document.getElementById('tab-fixed')?.classList.toggle('active', type === 'FIXED');
  document.getElementById('tab-hourly')?.classList.toggle('active', type === 'HOURLY');

  document.getElementById('daily-table-fixed').style.display = type === 'FIXED' ? 'table' : 'none';
  document.getElementById('daily-table-hourly').style.display = type === 'HOURLY' ? 'table' : 'none';

  const bulkBtn = document.getElementById('btn-mark-all-present');
  if (bulkBtn) bulkBtn.style.display = type === 'FIXED' ? 'inline-flex' : 'none';

  if (shouldReload) refreshView();
}

function refreshView() {
  const branchName = currentBranchId === 1 ? 'Càng Long' : 'Tân Nhựt';
  const typeText = currentSalaryType === 'FIXED' ? 'Lương Cứng' : 'Lương Theo Giờ';
  const titleEl = document.getElementById('page-branch-title');
  const subtitleEl = document.getElementById('page-branch-subtitle');

  if (titleEl) titleEl.textContent = `Chấm Công ${branchName} · ${typeText}`;
  if (subtitleEl) {
    subtitleEl.textContent = currentSalaryType === 'FIXED'
      ? 'Bấm chọn trạng thái đi làm của từng giáo viên — không cần nhập giờ, tự động lưu ngay'
      : 'Chọn nhanh số ca dạy, buổi dạy và bán trú trong ngày — tự động đồng bộ sang bảng lương';
  }

  if (currentMode === 'daily') {
    loadDailyAttendance();
  } else {
    loadMatrixAttendance();
  }
}

// =========================================================================
// PHÂN TÍCH & TỔNG HỢP KÝ HIỆU LƯƠNG CỨNG (KHÔNG CẦN GIỜ VÀO / RA)
// =========================================================================
function parseFixedAttendanceState(att) {
  const rawSym = String((att && att.work_symbol && att.work_symbol !== '-') ? att.work_symbol : (att && att.salary_symbol ? att.salary_symbol : '')).trim().toUpperCase();
  const isOtFlag = Boolean(att && (att.is_overtime == 1 || rawSym.includes('CT') || rawSym.includes('TC')));
  const rawOtHours = parseFloat((att && (att.ot_hours || att.ot_salary_hours)) || 0) || 0;
  let otSlots = 0;
  if (isOtFlag) {
    otSlots = rawOtHours > 0 ? Math.round((rawOtHours / 1.5) * 100) / 100 : 1;
  }

  let baseStatus = '';
  if (['X', 'X + CT', 'X+CT', 'X + TC', 'X+TC'].includes(rawSym)) {
    baseStatus = 'X';
  } else if (['0.5', '0.5X', '0.5 + CT', '0.5+CT', '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC'].includes(rawSym)) {
    baseStatus = '0.5';
  } else if (['P', 'P + CT', 'P+CT', 'P + TC', 'P+TC'].includes(rawSym)) {
    baseStatus = 'P';
  } else if (['K', 'THIẾU', 'THIEU'].includes(rawSym)) {
    baseStatus = 'K';
  } else if (['L', 'NL', 'LE', 'LỄ', 'L + CT', 'L+CT', 'L + TC', 'L+TC'].includes(rawSym)) {
    baseStatus = 'L';
  } else if (['CT', 'TC'].includes(rawSym)) {
    baseStatus = '';
  }

  return {
    baseStatus,
    otSlots,
    notes: (att && att.notes) ? String(att.notes) : ''
  };
}

function composeFixedSymbol(baseStatus, otSlots) {
  const hasOt = Number(otSlots) > 0;
  if (hasOt) {
    if (['X', '0.5', 'P', 'L'].includes(baseStatus)) {
      return `${baseStatus} + CT`;
    }
    return 'CT';
  }
  return baseStatus || '-';
}

function getFixedRowVisual(baseStatus, otSlots) {
  if (baseStatus === 'X') return { rowClass: 'row-status-present', badgeClass: 'badge-success' };
  if (baseStatus === '0.5') return { rowClass: 'row-status-half', badgeClass: 'badge-brand' };
  if (baseStatus === 'P') return { rowClass: 'row-status-leave', badgeClass: 'badge-warning' };
  if (baseStatus === 'K') return { rowClass: 'row-status-absent', badgeClass: 'badge-danger' };
  if (baseStatus === 'L') return { rowClass: 'row-status-holiday', badgeClass: 'badge-info' };
  if (Number(otSlots) > 0) return { rowClass: 'row-status-half', badgeClass: 'badge-info' };
  return { rowClass: 'row-status-unmarked', badgeClass: 'badge-neutral' };
}

function formatNumberClean(val) {
  const num = Math.round(parseFloat(val || 0) * 100) / 100;
  return num > 0 ? num.toFixed(2).replace(/\.?0+$/, '') : '';
}

// =========================================================================
// 1. NẠP DỮ LIỆU CHẤM CÔNG NGÀY
// =========================================================================
async function loadDailyAttendance() {
  const [y, m, d] = currentWorkDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const dayOfWeekName = DAY_NAMES[dateObj.getDay()];

  const bannerEl = document.getElementById('daily-banner-title');
  if (bannerEl) {
    bannerEl.textContent = `${dayOfWeekName}, ngày ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }

  const tbodyFixed = document.getElementById('daily-tbody-fixed');
  const tbodyHourly = document.getElementById('daily-tbody-hourly');
  const loadingRow = (cols) => `
    <tr><td colspan="${cols}">
      <div class="hk-empty-state">
        <div class="hk-empty-state__title">Đang nạp danh sách chấm công...</div>
      </div>
    </td></tr>`;

  if (currentSalaryType === 'FIXED') tbodyFixed.innerHTML = loadingRow(6);
  else tbodyHourly.innerHTML = loadingRow(7);

  setSaveDirty(false);

  const res = await api.get('attendance.php', {
    view: 'daily',
    branch_id: currentBranchId,
    salary_type: currentSalaryType,
    work_date: currentWorkDate
  });

  if (res.status === 'success' && res.data) {
    dailyEmployeesList = (res.data.employees || []).filter(emp => {
      if (emp.status === 'RESIGNED') {
        if (!emp.resigned_date || currentWorkDate > emp.resigned_date) return false;
      }
      return true;
    });

    if (currentSalaryType === 'FIXED') {
      renderDailyFixedTable(dailyEmployeesList);
    } else {
      renderDailyHourlyTable(dailyEmployeesList);
    }
  } else {
    const errCols = currentSalaryType === 'FIXED' ? 6 : 7;
    const errHtml = `<tr><td colspan="${errCols}"><div class="hk-empty-state"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi nạp dữ liệu</div><div class="hk-empty-state__desc">${escapeHtml(res.message)}</div></div></td></tr>`;
    if (currentSalaryType === 'FIXED') tbodyFixed.innerHTML = errHtml;
    else tbodyHourly.innerHTML = errHtml;
  }
}

// =========================================================================
// 1A. RENDER BẢNG CHẤM CÔNG LƯƠNG CỨNG (1 CHẠM — KHÔNG NHẬP GIỜ)
// =========================================================================
function renderDailyFixedTable(employees) {
  const tbody = document.getElementById('daily-tbody-fixed');
  fixedStateMap = {};

  if (employees.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="6">
        <div class="hk-empty-state">
          <div class="hk-empty-state__icon"><i data-lucide="users"></i></div>
          <div class="hk-empty-state__title">Chưa có giáo viên lương cứng</div>
          <div class="hk-empty-state__desc">Chuyển sang tab Lương Theo Giờ hoặc thêm giáo viên trong mục Hồ sơ giáo viên.</div>
        </div>
      </td></tr>`;
    updateFixedSummaryStrip();
    utils.initIcons();
    return;
  }

  let html = '';
  employees.forEach((emp, index) => {
    const st = parseFixedAttendanceState(emp.attendance);
    fixedStateMap[emp.id] = st;
    const sym = composeFixedSymbol(st.baseStatus, st.otSlots);
    const vis = getFixedRowVisual(st.baseStatus, st.otSlots);
    const otFormatted = formatNumberClean(st.otSlots);
    const isCustomOt = st.otSlots > 0 && st.otSlots !== 1 && st.otSlots !== 2;

    html += `
      <tr class="${vis.rowClass}" id="fixed-row-${emp.id}">
        <td class="att-cell-stt" style="text-align: center; font-weight: 700; color: var(--hk-muted);">${index + 1}</td>

        <td class="att-cell-person">
          <div class="hk-table__person">
            <div class="hk-avatar">${escapeHtml(utils.getInitials(emp.full_name))}</div>
            <div class="hk-table__person-meta">
              <span class="hk-table__person-name">${escapeHtml(emp.full_name)}</span>
              <span class="hk-table__person-sub">${escapeHtml(emp.employee_code)}${emp.position ? ' · ' + escapeHtml(emp.position) : ''}</span>
            </div>
          </div>
        </td>

        <!-- 1 CHẠM CHỌN TRẠNG THÁI ĐI LÀM -->
        <td class="att-cell-status">
          <div class="att-seg-group" role="group" aria-label="Trạng thái đi làm của ${escapeHtml(emp.full_name)}">
            <button type="button" class="att-seg-btn ${st.baseStatus === 'X' ? 'is-active-present' : ''}" data-status="X" onclick="selectFixedStatus(${emp.id}, 'X')" title="Đi làm đủ ngày (1.0 công)">
              Đi làm
            </button>
            <button type="button" class="att-seg-btn ${st.baseStatus === '0.5' ? 'is-active-half' : ''}" data-status="0.5" onclick="selectFixedStatus(${emp.id}, '0.5')" title="Làm nửa ngày (0.5 công)">
              Nửa ngày
            </button>
            <button type="button" class="att-seg-btn ${st.baseStatus === 'P' ? 'is-active-leave' : ''}" data-status="P" onclick="selectFixedStatus(${emp.id}, 'P')" title="Nghỉ có phép (0 công)">
              Phép
            </button>
            <button type="button" class="att-seg-btn ${st.baseStatus === 'K' ? 'is-active-absent' : ''}" data-status="K" onclick="selectFixedStatus(${emp.id}, 'K')" title="Nghỉ không phép">
              Nghỉ KP
            </button>
            <button type="button" class="att-seg-btn ${st.baseStatus === 'L' ? 'is-active-holiday' : ''}" data-status="L" onclick="selectFixedStatus(${emp.id}, 'L')" title="Nghỉ lễ hưởng nguyên lương (1.0 công)">
              Nghỉ lễ
            </button>
          </div>
        </td>

        <!-- 1 CHẠM CA TỐI / TĂNG CA -->
        <td class="att-cell-ot">
          <span class="att-mobile-label">Ca tối (CT):</span>
          <div class="att-ot-group" id="fixed-ot-group-${emp.id}">
            <button type="button" class="att-pill-btn ${st.otSlots === 0 ? 'is-neutral-active' : ''}" data-ot="0" onclick="selectFixedOt(${emp.id}, 0)" title="Không dạy ca tối">Không</button>
            <button type="button" class="att-pill-btn ${st.otSlots === 1 ? 'is-active-amber' : ''}" data-ot="1" onclick="selectFixedOt(${emp.id}, 1)" title="Tăng ca 1 ca tối (1.5h)">+1</button>
            <button type="button" class="att-pill-btn ${st.otSlots === 2 ? 'is-active-amber' : ''}" data-ot="2" onclick="selectFixedOt(${emp.id}, 2)" title="Tăng ca 2 ca tối (3h)">+2</button>
            <input type="text" inputmode="decimal" class="att-mini-input ${isCustomOt ? 'has-custom' : ''}" id="in-othours-${emp.id}"
                   value="${isCustomOt ? otFormatted : ''}"
                   placeholder="Khác" title="Nhập số ca tối khác (VD: 0.5, 1.5)"
                   onchange="onFixedOtCustomInput(${emp.id}, this.value)">
          </div>
        </td>

        <!-- GHI CHÚ NGÀY (ẨN MẶC ĐỊNH TRÊN MOBILE ĐỂ TRÁNH BẬT BÀN PHÍM NHẦM) -->
        <td class="att-cell-note">
          <input type="text" class="att-inline-note" id="in-fnote-${emp.id}"
                 value="${escapeHtml(st.notes)}" placeholder="Ghi chú..."
                 onchange="onFixedNoteChange(${emp.id}, this.value)">
        </td>

        <!-- KÝ HIỆU TỔNG HỢP + NÚT MỞ GHI CHÚ TRÊN MOBILE -->
        <td class="att-cell-confirm" style="text-align: center;">
          <span class="badge ${vis.badgeClass}" id="badge-fsym-${emp.id}">
            ${sym === '-' ? 'Chưa chấm' : escapeHtml(sym)}
          </span>
          <button type="button" class="att-note-toggle ${st.notes ? 'has-note' : ''}" id="btn-fnote-toggle-${emp.id}"
                  onclick="toggleRowNote('fixed-row-${emp.id}')" title="Mở/ẩn ô ghi chú">
            <i data-lucide="message-square"></i>
          </button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  updateFixedSummaryStrip();
  utils.initIcons();
}

function updateFixedRowUI(empId) {
  const st = fixedStateMap[empId];
  if (!st) return;

  const row = document.getElementById(`fixed-row-${empId}`);
  const sym = composeFixedSymbol(st.baseStatus, st.otSlots);
  const vis = getFixedRowVisual(st.baseStatus, st.otSlots);

  if (row) {
    row.classList.remove('row-status-present', 'row-status-half', 'row-status-leave', 'row-status-absent', 'row-status-holiday', 'row-status-unmarked');
    row.classList.add(vis.rowClass);

    row.querySelectorAll('.att-seg-btn').forEach(btn => {
      btn.classList.remove('is-active-present', 'is-active-half', 'is-active-leave', 'is-active-absent', 'is-active-holiday');
      const s = btn.dataset.status;
      if (s === st.baseStatus) {
        if (s === 'X') btn.classList.add('is-active-present');
        else if (s === '0.5') btn.classList.add('is-active-half');
        else if (s === 'P') btn.classList.add('is-active-leave');
        else if (s === 'K') btn.classList.add('is-active-absent');
        else if (s === 'L') btn.classList.add('is-active-holiday');
      }
    });
  }

  const otGroup = document.getElementById(`fixed-ot-group-${empId}`);
  if (otGroup) {
    otGroup.querySelectorAll('.att-pill-btn').forEach(btn => {
      btn.classList.remove('is-neutral-active', 'is-active', 'is-active-amber');
      const v = parseFloat(btn.dataset.ot);
      if (v === 0 && st.otSlots === 0) btn.classList.add('is-neutral-active');
      else if (v > 0 && Math.abs(v - st.otSlots) < 0.01) btn.classList.add('is-active-amber');
    });
  }

  const customOtInp = document.getElementById(`in-othours-${empId}`);
  if (customOtInp) {
    const isCustom = st.otSlots > 0 && st.otSlots !== 1 && st.otSlots !== 2;
    customOtInp.value = isCustom ? formatNumberClean(st.otSlots) : '';
    customOtInp.classList.toggle('has-custom', isCustom);
  }

  const badge = document.getElementById(`badge-fsym-${empId}`);
  if (badge) {
    badge.className = `badge ${vis.badgeClass}`;
    badge.textContent = sym === '-' ? 'Chưa chấm' : sym;
  }

  const noteBtn = document.getElementById(`btn-fnote-toggle-${empId}`);
  if (noteBtn) {
    noteBtn.classList.toggle('has-note', Boolean(st.notes && st.notes.trim()));
  }

  updateFixedSummaryStrip();
}

function updateFixedSummaryStrip() {
  const strip = document.getElementById('daily-summary-strip');
  if (!strip) return;

  const total = dailyEmployeesList.length;
  let marked = 0, present = 0, half = 0, leave = 0, absent = 0, holiday = 0, otCount = 0;

  dailyEmployeesList.forEach(emp => {
    const st = fixedStateMap[emp.id];
    if (!st) return;
    if (st.baseStatus || st.otSlots > 0) marked++;
    if (st.baseStatus === 'X') present++;
    else if (st.baseStatus === '0.5') half++;
    else if (st.baseStatus === 'P') leave++;
    else if (st.baseStatus === 'K') absent++;
    else if (st.baseStatus === 'L') holiday++;
    if (st.otSlots > 0) otCount++;
  });

  strip.innerHTML = `
    <span class="att-summary-pill">Đã chấm: <strong>${marked}/${total}</strong></span>
    <span class="att-summary-pill att-summary-pill--present">Đi làm: <strong>${present}</strong></span>
    ${half > 0 ? `<span class="att-summary-pill att-summary-pill--half">Nửa ngày: <strong>${half}</strong></span>` : ''}
    ${leave > 0 ? `<span class="att-summary-pill att-summary-pill--leave">Phép: <strong>${leave}</strong></span>` : ''}
    ${absent > 0 ? `<span class="att-summary-pill att-summary-pill--absent">Nghỉ KP: <strong>${absent}</strong></span>` : ''}
    ${holiday > 0 ? `<span class="att-summary-pill att-summary-pill--ot">Nghỉ lễ: <strong>${holiday}</strong></span>` : ''}
    ${otCount > 0 ? `<span class="att-summary-pill att-summary-pill--ot">Ca tối: <strong>${otCount}</strong></span>` : ''}
  `;
}

window.toggleRowNote = function(rowId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  const open = row.classList.toggle('is-note-open');
  if (open) {
    const inp = row.querySelector('td.att-cell-note input');
    if (inp) setTimeout(() => inp.focus(), 60);
  }
};

window.selectFixedStatus = function(empId, status) {
  if (!fixedStateMap[empId]) fixedStateMap[empId] = { baseStatus: '', otSlots: 0, notes: '' };
  const st = fixedStateMap[empId];

  // Bấm lại trạng thái đang chọn để bỏ chọn về Chưa chấm
  st.baseStatus = (st.baseStatus === status) ? '' : status;
  if (st.baseStatus === 'K') {
    st.otSlots = 0;
  }

  updateFixedRowUI(empId);
  saveSingleDailyFixed(empId);
};

window.selectFixedOt = function(empId, slots) {
  if (!fixedStateMap[empId]) fixedStateMap[empId] = { baseStatus: '', otSlots: 0, notes: '' };
  const st = fixedStateMap[empId];

  if (slots === 0) {
    st.otSlots = 0;
  } else {
    st.otSlots = (Math.abs(st.otSlots - slots) < 0.01) ? 0 : slots;
    if (st.otSlots > 0 && st.baseStatus === 'K') {
      st.baseStatus = '';
    }
  }

  updateFixedRowUI(empId);
  saveSingleDailyFixed(empId);
};

window.onFixedOtCustomInput = function(empId, rawVal) {
  if (!fixedStateMap[empId]) fixedStateMap[empId] = { baseStatus: '', otSlots: 0, notes: '' };
  const cleaned = String(rawVal || '').trim().replace(',', '.');
  const num = parseFloat(cleaned);
  fixedStateMap[empId].otSlots = (!isNaN(num) && num > 0) ? Math.round(num * 100) / 100 : 0;
  if (fixedStateMap[empId].otSlots > 0 && fixedStateMap[empId].baseStatus === 'K') {
    fixedStateMap[empId].baseStatus = '';
  }
  updateFixedRowUI(empId);
  saveSingleDailyFixed(empId);
};

window.onFixedNoteChange = function(empId, val) {
  if (!fixedStateMap[empId]) fixedStateMap[empId] = { baseStatus: '', otSlots: 0, notes: '' };
  fixedStateMap[empId].notes = String(val || '').trim();
  updateFixedRowUI(empId);
  saveSingleDailyFixed(empId);
};

async function saveSingleDailyFixed(empId) {
  const st = fixedStateMap[empId] || { baseStatus: '', otSlots: 0, notes: '' };
  const sym = composeFixedSymbol(st.baseStatus, st.otSlots);
  const otHours = st.otSlots > 0 ? Math.round(st.otSlots * 1.5 * 100) / 100 : 0;

  setSaveDirty(true);
  const payload = {
    employee_id: empId,
    work_date: currentWorkDate,
    time_in: null,
    time_out: null,
    is_overtime: st.otSlots > 0 ? 1 : 0,
    ot_hours: otHours,
    work_symbol: sym,
    notes: st.notes || ''
  };

  const res = await api.post('attendance.php', payload);
  if (res.status === 'success') {
    setSaveDirty(false);
    const emp = dailyEmployeesList.find(e => e.id == empId);
    const nameTxt = emp ? emp.full_name : '';
    const statusTxt = sym === '-' ? 'Đã bỏ chấm' : `Đã lưu (${sym})`;
    utils.showToast(`${nameTxt ? nameTxt + ': ' : ''}${statusTxt}`, 'success');
  } else {
    utils.showToast(res.message || 'Lỗi lưu chấm công', 'error');
  }
}

async function markAllFixedPresent() {
  if (currentSalaryType !== 'FIXED' || dailyEmployeesList.length === 0) return;

  // Ưu tiên chấm các cô chưa chấm; nếu tất cả đã chấm thì hỏi xác nhận ghi đè
  const unmarked = dailyEmployeesList.filter(emp => {
    const st = fixedStateMap[emp.id];
    return !st || (!st.baseStatus && st.otSlots <= 0);
  });

  const targets = unmarked.length > 0 ? unmarked : dailyEmployeesList;
  if (unmarked.length === 0) {
    if (!confirm('Tất cả giáo viên hôm nay đã được chấm công. Bạn có muốn đặt lại tất cả thành Đi làm (X) không?')) {
      return;
    }
  }

  const batch = targets.map(emp => {
    const prev = fixedStateMap[emp.id] || { baseStatus: '', otSlots: 0, notes: '' };
    const nextOt = unmarked.length > 0 ? prev.otSlots : 0;
    fixedStateMap[emp.id] = { baseStatus: 'X', otSlots: nextOt, notes: prev.notes || '' };
    updateFixedRowUI(emp.id);

    const sym = composeFixedSymbol('X', nextOt);
    return {
      employee_id: emp.id,
      work_date: currentWorkDate,
      time_in: null,
      time_out: null,
      is_overtime: nextOt > 0 ? 1 : 0,
      ot_hours: nextOt > 0 ? Math.round(nextOt * 1.5 * 100) / 100 : 0,
      work_symbol: sym,
      notes: prev.notes || ''
    };
  });

  const btn = document.getElementById('btn-mark-all-present');
  if (btn) btn.disabled = true;

  const res = await api.post('attendance.php', { batch });
  if (btn) btn.disabled = false;

  if (res.status === 'success') {
    setSaveDirty(false);
    utils.showToast(`Đã chấm Đi làm (X) cho ${targets.length} giáo viên!`, 'success');
  } else {
    utils.showToast(res.message || 'Lỗi chấm công hàng loạt', 'error');
  }
}

// =========================================================================
// 1B. RENDER BẢNG CHẤM CÔNG LƯƠNG THEO GIỜ (1 CHẠM SỐ CA + BUỔI + BÁN TRÚ)
// =========================================================================
function isCoNgoc(emp) {
  if (!emp) return false;
  const id = Number(emp.id || 0);
  const code = (emp.employee_code || '').toUpperCase().trim();
  const name = (emp.full_name || '').toLowerCase().trim();
  if (name.includes('thi') || name.includes('trâm')) return false;
  if (id === 11 || code === 'GV010') return true;
  if (name.includes('mỹ ngọc') || name.includes('cô ngọc') || name.endsWith('ngọc')) return true;
  return false;
}

function hasExtendedShiftAccess(emp) {
  if (!emp) return false;
  if (isCoNgoc(emp)) return true;
  if (emp.has_extended_shifts == 1) return true;
  const id = Number(emp.id || 0);
  const code = (emp.employee_code || '').toUpperCase().trim();
  const name = (emp.full_name || '').toLowerCase().trim();
  if (id === 15 || code === 'GV014_GIO' || name.includes('kim hương')) return true;
  if (parseFloat(emp.boarding_base_salary || 0) > 0) return true;
  if (parseFloat(emp.boarding_allowance || 0) > 0) return true;
  if (parseFloat(emp.probation_boarding_rate || 0) > 0 || parseFloat(emp.official_boarding_rate || 0) > 0) return true;
  return false;
}

function getAttendanceBoardingUnit(att) {
  if (!att) return 0;
  if (att.boarding_unit !== undefined && att.boarding_unit !== null && att.boarding_unit !== '' && parseFloat(att.boarding_unit) > 0) {
    return Math.round(parseFloat(att.boarding_unit) * 10) / 10;
  }
  return parseInt(att.has_boarding || 0, 10) === 1 ? 1 : 0;
}

function getEffectiveBoardingRateHint(emp) {
  if (!emp) return 0;
  const baseSal = parseFloat(emp.boarding_base_salary || 0);
  if (baseSal > 0) {
    const stdDays = utils.calcStandardWorkDays(emp, currentMonth, currentYear, 26);
    return stdDays > 0 ? Math.round(baseSal / stdDays) : 0;
  }
  return parseFloat(emp.boarding_allowance || 0)
    || parseFloat(emp.official_boarding_rate || 0)
    || parseFloat(emp.probation_boarding_rate || 0)
    || 0;
}

function parseHourlySlotsValue(raw) {
  const cleaned = String(raw ?? '').trim().replace(',', '.');
  if (cleaned === '') return null;
  const num = parseFloat(cleaned);
  if (isNaN(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function formatSlotsNumber(val) {
  if (val === null || val === undefined || val === '' || isNaN(parseFloat(val))) return '';
  const num = Math.round(parseFloat(val) * 100) / 100;
  return num > 0 ? num.toFixed(2).replace(/\.?0+$/, '') : '';
}

function isPureShiftSymbolText(text) {
  return /^[0-9.]+\s*[SCTsct](\s*\+\s*[0-9.]+\s*[SCTsct])*$/i.test(String(text || '').trim());
}

function syncQuickSlotButtons(empId, slotsVal) {
  const container = document.getElementById(`quick-slots-${empId}`);
  if (!container) return;
  const formatted = formatSlotsNumber(slotsVal);
  const presets = ['0.5', '1', '1.5', '2', '3'];
  container.querySelectorAll('.att-pill-btn[data-slots]').forEach(btn => {
    const target = btn.dataset.slots;
    if (target === '0') {
      btn.classList.toggle('is-neutral-active', formatted === '');
    } else {
      btn.classList.toggle('is-active-success', formatted !== '' && target === formatted);
    }
  });
  const customInput = document.getElementById(`h-actslots-${empId}`);
  if (customInput) {
    const isCustom = formatted !== '' && !presets.includes(formatted);
    customInput.classList.toggle('has-custom', isCustom);
  }
}

function clearHourlyShiftCheckboxes(empId) {
  ['s', 'c', 't'].forEach(k => {
    const chk = document.getElementById(`chk-${k}-${empId}`);
    if (chk) chk.checked = false;
  });
  document.getElementById(`lbl-s-${empId}`)?.classList.remove('is-active-amber');
  document.getElementById(`lbl-c-${empId}`)?.classList.remove('is-active-info');
  document.getElementById(`lbl-t-${empId}`)?.classList.remove('is-active');
}

function updateHourlyRowConfirmUI(empId) {
  const actSlots = parseHourlySlotsValue(document.getElementById(`h-actslots-${empId}`)?.value);
  const btUnit = parseFloat(document.getElementById(`h-bt-unit-${empId}`)?.value || '0') || 0;
  const row = document.getElementById(`hourly-row-${empId}`);
  const badge = document.getElementById(`badge-hconfirm-${empId}`);
  const isEntered = Boolean((actSlots !== null && actSlots > 0) || btUnit > 0);

  if (row) {
    row.classList.toggle('row-status-present', isEntered);
    row.classList.toggle('row-status-unmarked', !isEntered);
  }
  if (badge) {
    badge.className = `att-status-pill ${isEntered ? 'is-done' : ''}`;
    if (actSlots && btUnit > 0) badge.textContent = `${formatSlotsNumber(actSlots)} ca + BT`;
    else if (actSlots) badge.textContent = `${formatSlotsNumber(actSlots)} ca`;
    else if (btUnit > 0) badge.textContent = btUnit === 1 ? '1 BT' : `${btUnit} BT`;
    else badge.textContent = 'Chưa chấm';
  }
  updateHourlySummaryStrip();
}

function updateHourlySummaryStrip() {
  const strip = document.getElementById('daily-summary-strip');
  if (!strip || currentSalaryType !== 'HOURLY') return;

  const total = dailyEmployeesList.length;
  let marked = 0, totalSlots = 0, totalBt = 0;

  dailyEmployeesList.forEach(emp => {
    const slots = parseHourlySlotsValue(document.getElementById(`h-actslots-${emp.id}`)?.value) || 0;
    const bt = parseFloat(document.getElementById(`h-bt-unit-${emp.id}`)?.value || '0') || 0;
    if (slots > 0 || bt > 0) marked++;
    totalSlots += slots;
    totalBt += bt;
  });

  strip.innerHTML = `
    <span class="att-summary-pill">Đã chấm: <strong>${marked}/${total}</strong></span>
    <span class="att-summary-pill att-summary-pill--present">Tổng ca: <strong>${formatSlotsNumber(totalSlots) || '0'} ca</strong></span>
    ${totalBt > 0 ? `<span class="att-summary-pill att-summary-pill--half">Bán trú: <strong>${Math.round(totalBt * 10) / 10} buổi</strong></span>` : ''}
  `;
}

function buildHourlyWorkSymbol(empId, actSlots, note) {
  if (actSlots === null || actSlots <= 0) return null;

  const isS = Boolean(document.getElementById(`chk-s-${empId}`)?.checked);
  const isC = Boolean(document.getElementById(`chk-c-${empId}`)?.checked);
  const isT = Boolean(document.getElementById(`chk-t-${empId}`)?.checked);
  const checkedCount = (isS ? 1 : 0) + (isC ? 1 : 0) + (isT ? 1 : 0);

  let calcSym = '';
  if (checkedCount === 1) {
    const qty = formatSlotsNumber(actSlots);
    if (isS) calcSym = `${qty}S`;
    else if (isC) calcSym = `${qty}C`;
    else if (isT) calcSym = `${qty}T`;
  } else if (checkedCount > 1) {
    const parts = [];
    if (isS) parts.push('1S');
    if (isC) parts.push('1C');
    if (isT) parts.push('1T');
    calcSym = parts.join('+');
  }

  if (calcSym) return calcSym;
  if (isPureShiftSymbolText(note)) return note.trim().toUpperCase();
  return null;
}

function renderDailyHourlyTable(employees) {
  const tbody = document.getElementById('daily-tbody-hourly');

  if (employees.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="7">
        <div class="hk-empty-state">
          <div class="hk-empty-state__icon"><i data-lucide="clock"></i></div>
          <div class="hk-empty-state__title">Chưa có giáo viên lương theo giờ</div>
          <div class="hk-empty-state__desc">Chuyển sang tab Lương Cứng hoặc thêm giáo viên trong mục Hồ sơ giáo viên.</div>
        </div>
      </td></tr>`;
    updateHourlySummaryStrip();
    utils.initIcons();
    return;
  }

  let html = '';
  employees.forEach((emp, index) => {
    const att = emp.attendance || {};
    let displaySlots = null;
    if (att.actual_slots !== undefined && att.actual_slots !== null && att.actual_slots !== '') {
      displaySlots = parseHourlySlotsValue(att.actual_slots);
    } else if (parseFloat(att.total_slots || 0) > 0) {
      displaySlots = parseHourlySlotsValue(att.total_slots);
    } else if (parseInt(att.total_minutes || 0, 10) > 0) {
      displaySlots = parseHourlySlotsValue(Math.round((parseInt(att.total_minutes, 10) / 90) * 100) / 100);
    }

    const displaySlotsStr = formatSlotsNumber(displaySlots);
    const note = att.notes || '';
    const boardingUnit = getAttendanceBoardingUnit(att);
    const isEntered = Boolean((displaySlots !== null && displaySlots > 0) || boardingUnit > 0);
    const isDual = emp.salary_type === 'FIXED' && emp.has_hourly_work == 1;
    const hasExtShifts = hasExtendedShiftAccess(emp);
    const mRate = parseFloat(emp.morning_rate || 0);
    const eRate = parseFloat(emp.evening_rate || 0);
    const hasDiffRates = isCoNgoc(emp) || (mRate > 0 && eRate > 0 && Math.abs(mRate - eRate) > 0.01);

    const workSym = (att.work_symbol || '').toUpperCase();
    const notesText = (att.notes || '').toUpperCase();
    const cleanSymForChecks = workSym.replace(/\b\d*(?:\.\d+)?\s*BT\b/gi, '');
    const cleanNoteForChecks = notesText.replace(/\b\d*(?:\.\d+)?\s*BT\b/gi, '').replace(/BÁN\s*TRÚ/gi, '');
    let hasMorning = /(^|[\s+,])\d*(?:\.\d+)?S($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('SÁNG') || /\b\d*(?:\.\d+)?S\b/i.test(cleanNoteForChecks);
    let hasAfternoon = /(^|[\s+,])\d*(?:\.\d+)?C($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('CHIỀU') || /\b\d*(?:\.\d+)?C\b/i.test(cleanNoteForChecks);
    let hasEvening = /(^|[\s+,])\d*(?:\.\d+)?T($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('TỐI') || /\b\d*(?:\.\d+)?T\b/i.test(cleanNoteForChecks);

    if (!hasMorning && !hasAfternoon && !hasEvening && displaySlots !== null && displaySlots > 0) {
      if (parseInt(att.morning_minutes || 0, 10) > 0) hasMorning = true;
      if (parseInt(att.afternoon_minutes || 0, 10) > 0) hasAfternoon = true;
      if (parseInt(att.evening_minutes || 0, 10) > 0) hasEvening = true;
    }

    const isBtFull = boardingUnit >= 1;
    const isBtHalf = boardingUnit > 0 && boardingUnit < 1;

    let badgeText = 'Chưa chấm';
    if (displaySlots && boardingUnit > 0) badgeText = `${displaySlotsStr} ca + BT`;
    else if (displaySlots) badgeText = `${displaySlotsStr} ca`;
    else if (boardingUnit > 0) badgeText = boardingUnit === 1 ? '1 BT' : `${boardingUnit} BT`;

    html += `
      <tr class="${isEntered ? 'row-status-present' : 'row-status-unmarked'}" id="hourly-row-${emp.id}">
        <td class="att-cell-stt" style="text-align: center; font-weight: 700; color: var(--hk-muted);">${index + 1}</td>

        <td class="att-cell-person">
          <div class="hk-table__person">
            <div class="hk-avatar">${escapeHtml(utils.getInitials(emp.full_name))}</div>
            <div class="hk-table__person-meta">
              <span class="hk-table__person-name">${escapeHtml(emp.full_name)}</span>
              <span class="hk-table__person-sub">
                ${escapeHtml(emp.employee_code)}${isDual ? ' · Lương cứng + Giờ' : (hasDiffRates ? ` · Sáng ${Math.round((mRate || 120000) / 1000)}k / Tối ${Math.round((eRate || 100000) / 1000)}k` : '')}
              </span>
            </div>
          </div>
        </td>

        <!-- 1 CHẠM CHỌN SỐ CA (1 HÀNG GỌN GÀNG) -->
        <td class="att-cell-status">
          <div class="att-slot-group" id="quick-slots-${emp.id}">
            <button type="button" class="att-pill-btn ${displaySlotsStr === '' ? 'is-neutral-active' : ''}" data-slots="0" onclick="quickSetHourlySlots(${emp.id}, 0)" title="Nghỉ / Không dạy">Nghỉ</button>
            <button type="button" class="att-pill-btn ${displaySlotsStr === '0.5' ? 'is-active-success' : ''}" data-slots="0.5" onclick="quickSetHourlySlots(${emp.id}, 0.5)" title="0.5 ca">0.5</button>
            <button type="button" class="att-pill-btn ${displaySlotsStr === '1' ? 'is-active-success' : ''}" data-slots="1" onclick="quickSetHourlySlots(${emp.id}, 1)" title="1 ca dạy">1</button>
            <button type="button" class="att-pill-btn ${displaySlotsStr === '1.5' ? 'is-active-success' : ''}" data-slots="1.5" onclick="quickSetHourlySlots(${emp.id}, 1.5)" title="1.5 ca dạy">1.5</button>
            <button type="button" class="att-pill-btn ${displaySlotsStr === '2' ? 'is-active-success' : ''}" data-slots="2" onclick="quickSetHourlySlots(${emp.id}, 2)" title="2 ca dạy">2</button>
            <button type="button" class="att-pill-btn ${displaySlotsStr === '3' ? 'is-active-success' : ''}" data-slots="3" onclick="quickSetHourlySlots(${emp.id}, 3)" title="3 ca dạy">3</button>
            <input type="text" inputmode="decimal" class="att-mini-input ${(displaySlotsStr !== '' && !['0.5','1','1.5','2','3'].includes(displaySlotsStr)) ? 'has-custom' : ''}" id="h-actslots-${emp.id}"
                   value="${displaySlotsStr}" placeholder="Khác" title="Nhập số ca tùy chỉnh"
                   oninput="onActualSlotsInput(${emp.id})" onchange="onHourlySlotsCommit(${emp.id})">
          </div>
        </td>

        <!-- BUỔI DẠY (MỞ RỘNG CA) -->
        <td class="att-cell-shifts">
          <span class="att-mobile-label">Buổi dạy:</span>
          ${hasExtShifts ? `
            <div class="att-rail" id="shift-pills-${emp.id}">
              <label class="att-pill-btn ${hasMorning ? 'is-active-amber' : ''}" id="lbl-s-${emp.id}" title="Ca Sáng">
                <input type="checkbox" id="chk-s-${emp.id}" ${hasMorning ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})" style="display: none;">
                <span>Sáng</span>
              </label>
              <label class="att-pill-btn ${hasAfternoon ? 'is-active-info' : ''}" id="lbl-c-${emp.id}" title="Ca Chiều">
                <input type="checkbox" id="chk-c-${emp.id}" ${hasAfternoon ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})" style="display: none;">
                <span>Chiều</span>
              </label>
              <label class="att-pill-btn ${hasEvening ? 'is-active' : ''}" id="lbl-t-${emp.id}" title="Ca Tối">
                <input type="checkbox" id="chk-t-${emp.id}" ${hasEvening ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})" style="display: none;">
                <span>Tối</span>
              </label>
            </div>
          ` : `
            <button type="button" class="att-ghost-action" onclick="enableEmployeeExtendedShifts(${emp.id})" title="Bật chọn nhanh buổi Sáng / Chiều / Tối">
              <i data-lucide="plus"></i><span>Mở rộng ca</span>
            </button>
          `}
        </td>

        <!-- BÁN TRÚ 1 CHẠM (NẰM NGANG GỌN GÀNG) -->
        <td class="att-cell-boarding">
          <span class="att-mobile-label">Bán trú (BT):</span>
          <input type="hidden" id="h-bt-unit-${emp.id}" value="${boardingUnit}">
          <div class="att-rail">
            <button type="button" class="att-pill-btn ${isBtFull ? 'is-active-success' : ''}" id="btn-bt-full-${emp.id}" onclick="toggleDailyBoarding(${emp.id}, 1)" title="Trực bán trú cả ngày (1 buổi)">
              ${isBtFull ? '✓ 1 ngày' : '1 ngày'}
            </button>
            <button type="button" class="att-pill-btn ${isBtHalf ? 'is-active-teal' : ''}" id="btn-bt-half-${emp.id}" onclick="toggleDailyBoarding(${emp.id}, 0.5)" title="Trực bán trú nửa ngày (0.5 buổi)">
              ${isBtHalf ? '✓ ½ ngày' : '½ ngày'}
            </button>
          </div>
        </td>

        <!-- GHI CHÚ -->
        <td class="att-cell-note">
          <input type="text" class="att-inline-note" id="h-note-${emp.id}" value="${escapeHtml(note)}"
                 placeholder="Ghi chú ca..."
                 onchange="saveSingleDailyHourly(${emp.id})">
        </td>

        <!-- TRẠNG THÁI + NÚT GHI CHÚ MOBILE -->
        <td class="att-cell-confirm" style="text-align: center;">
          <span class="att-status-pill ${isEntered ? 'is-done' : ''}" id="badge-hconfirm-${emp.id}">
            ${escapeHtml(badgeText)}
          </span>
          <button type="button" class="att-note-toggle ${note ? 'has-note' : ''}" id="btn-hnote-toggle-${emp.id}"
                  onclick="toggleRowNote('hourly-row-${emp.id}')" title="Mở/ẩn ô ghi chú">
            <i data-lucide="message-square"></i>
          </button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  updateHourlySummaryStrip();
  utils.initIcons();
}

window.enableEmployeeExtendedShifts = async function(empId) {
  const emp = dailyEmployeesList.find(e => e.id == empId);
  if (!emp) return;
  const res = await api.put(`employees.php?action=update_boarding_config&id=${empId}`, {
    id: empId,
    has_extended_shifts: 1
  });
  if (res.status === 'success') {
    emp.has_extended_shifts = 1;
    utils.showToast(`Đã bật Mở rộng ca cho ${emp.full_name}`, 'success');
    renderDailyHourlyTable(dailyEmployeesList);
  } else {
    utils.showToast(res.message || 'Không thể bật Mở rộng ca', 'error');
  }
};

window.toggleDailyBoarding = function(empId, targetUnit = 1) {
  const hiddenEl = document.getElementById(`h-bt-unit-${empId}`);
  if (!hiddenEl) return;
  const curVal = parseFloat(hiddenEl.value || '0') || 0;
  const nextVal = (Math.abs(curVal - targetUnit) < 0.01) ? 0 : targetUnit;
  hiddenEl.value = String(nextVal);

  const isFull = nextVal >= 1;
  const isHalf = nextVal > 0 && nextVal < 1;

  const fullBtn = document.getElementById(`btn-bt-full-${empId}`);
  if (fullBtn) {
    fullBtn.classList.toggle('is-active-success', isFull);
    fullBtn.textContent = isFull ? '✓ 1 ngày' : '1 ngày';
  }
  const halfBtn = document.getElementById(`btn-bt-half-${empId}`);
  if (halfBtn) {
    halfBtn.classList.toggle('is-active-teal', isHalf);
    halfBtn.textContent = isHalf ? '✓ ½ ngày' : '½ ngày';
  }

  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

window.quickSetHourlySlots = function(empId, targetSlots) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;

  if (targetSlots === 0) {
    actInput.value = '';
    clearHourlyShiftCheckboxes(empId);
    const noteInput = document.getElementById(`h-note-${empId}`);
    if (noteInput && isPureShiftSymbolText(noteInput.value)) noteInput.value = '';
  } else {
    const curSlots = parseHourlySlotsValue(actInput.value);
    const isToggleOff = (curSlots !== null && Math.abs(curSlots - targetSlots) < 0.01);
    actInput.value = isToggleOff ? '' : formatSlotsNumber(targetSlots);

    const noteInput = document.getElementById(`h-note-${empId}`);
    if (isToggleOff) {
      clearHourlyShiftCheckboxes(empId);
      if (noteInput && isPureShiftSymbolText(noteInput.value)) noteInput.value = '';
    } else if (noteInput && isPureShiftSymbolText(noteInput.value)) {
      const newSym = buildHourlyWorkSymbol(empId, targetSlots, noteInput.value);
      if (newSym) noteInput.value = newSym;
    }
  }

  syncQuickSlotButtons(empId, actInput.value);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

window.onActualSlotsInput = function(empId) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;
  const parsed = parseHourlySlotsValue(actInput.value);
  syncQuickSlotButtons(empId, parsed);
  updateHourlyRowConfirmUI(empId);
};

window.onHourlySlotsCommit = function(empId) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;
  const parsed = parseHourlySlotsValue(actInput.value);
  actInput.value = parsed !== null ? formatSlotsNumber(parsed) : '';

  const noteInput = document.getElementById(`h-note-${empId}`);
  if (parsed === null) {
    clearHourlyShiftCheckboxes(empId);
    if (noteInput && isPureShiftSymbolText(noteInput.value)) noteInput.value = '';
  } else if (noteInput && isPureShiftSymbolText(noteInput.value)) {
    const updatedSym = buildHourlyWorkSymbol(empId, parsed, noteInput.value);
    if (updatedSym) noteInput.value = updatedSym;
  }

  syncQuickSlotButtons(empId, parsed);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

window.onShiftCheckboxChange = function(empId) {
  const isS = Boolean(document.getElementById(`chk-s-${empId}`)?.checked);
  const isC = Boolean(document.getElementById(`chk-c-${empId}`)?.checked);
  const isT = Boolean(document.getElementById(`chk-t-${empId}`)?.checked);

  document.getElementById(`lbl-s-${empId}`)?.classList.toggle('is-active-amber', isS);
  document.getElementById(`lbl-c-${empId}`)?.classList.toggle('is-active-info', isC);
  document.getElementById(`lbl-t-${empId}`)?.classList.toggle('is-active', isT);

  const parts = [];
  let slots = 0;
  if (isS) { parts.push('1S'); slots++; }
  if (isC) { parts.push('1C'); slots++; }
  if (isT) { parts.push('1T'); slots++; }

  const sym = parts.join('+');
  const actInput = document.getElementById(`h-actslots-${empId}`);
  const noteInput = document.getElementById(`h-note-${empId}`);
  if (actInput) actInput.value = slots > 0 ? String(slots) : '';
  if (noteInput) {
    const curNote = noteInput.value.trim();
    if (sym && (curNote === '' || isPureShiftSymbolText(curNote))) noteInput.value = sym;
    else if (!sym && isPureShiftSymbolText(curNote)) noteInput.value = '';
  }

  syncQuickSlotButtons(empId, slots > 0 ? slots : null);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

async function saveSingleDailyHourly(empId) {
  const btUnit = Math.max(0, Math.round((parseFloat(document.getElementById(`h-bt-unit-${empId}`)?.value || '0') || 0) * 10) / 10);
  const hasBt = btUnit > 0 ? 1 : 0;
  const note = (document.getElementById(`h-note-${empId}`)?.value || '').trim();
  const actSlots = parseHourlySlotsValue(document.getElementById(`h-actslots-${empId}`)?.value);
  const symToSave = buildHourlyWorkSymbol(empId, actSlots, note);

  document.getElementById(`btn-hnote-toggle-${empId}`)?.classList.toggle('has-note', Boolean(note));
  updateHourlyRowConfirmUI(empId);
  setSaveDirty(true);

  const payload = {
    employee_id: empId,
    work_date: currentWorkDate,
    attendance_mode: 'HOURLY',
    morning_in: null,
    morning_out: null,
    afternoon_in: null,
    afternoon_out: null,
    evening_in: null,
    evening_out: null,
    has_boarding: hasBt,
    boarding_unit: btUnit,
    work_symbol: symToSave,
    notes: note,
    actual_slots: actSlots
  };

  const res = await api.post('attendance.php', payload);
  if (res.status === 'success') {
    setSaveDirty(false);
    const emp = dailyEmployeesList.find(e => e.id == empId);
    const rateHint = getEffectiveBoardingRateHint(emp);
    if (btUnit > 0 && rateHint <= 0) {
      utils.showToast(`Đã lưu ${btUnit} buổi Bán trú (nhớ nhập mức bán trú trong Hồ sơ GV)`, 'warning');
    } else if (btUnit > 0) {
      utils.showToast(`Đã lưu chấm công & ${btUnit} buổi Bán trú (+${utils.formatCurrency(Math.round(btUnit * rateHint))})`, 'success');
    } else if (actSlots !== null && actSlots > 0) {
      utils.showToast(`Đã lưu ${formatSlotsNumber(actSlots)} ca ngày ${utils.formatDate(currentWorkDate)}`, 'success');
    } else {
      utils.showToast(`Đã cập nhật chấm công ngày ${utils.formatDate(currentWorkDate)}`, 'success');
    }
  } else {
    utils.showToast(res.message || 'Lỗi lưu chấm công', 'error');
  }
}

async function saveAllDailyRecords() {
  utils.showToast('Đang lưu toàn bộ dữ liệu ngày...', 'info');
  const batch = [];

  if (currentSalaryType === 'FIXED') {
    dailyEmployeesList.forEach(emp => {
      const st = fixedStateMap[emp.id] || { baseStatus: '', otSlots: 0, notes: '' };
      const sym = composeFixedSymbol(st.baseStatus, st.otSlots);
      const otHours = st.otSlots > 0 ? Math.round(st.otSlots * 1.5 * 100) / 100 : 0;
      batch.push({
        employee_id: emp.id,
        work_date: currentWorkDate,
        time_in: null,
        time_out: null,
        is_overtime: st.otSlots > 0 ? 1 : 0,
        ot_hours: otHours,
        work_symbol: sym,
        notes: st.notes || ''
      });
    });
  } else {
    dailyEmployeesList.forEach(emp => {
      const btUnit = Math.max(0, Math.round((parseFloat(document.getElementById(`h-bt-unit-${emp.id}`)?.value || '0') || 0) * 10) / 10);
      const hasBt = btUnit > 0 ? 1 : 0;
      const note = (document.getElementById(`h-note-${emp.id}`)?.value || '').trim();
      const actSlots = parseHourlySlotsValue(document.getElementById(`h-actslots-${emp.id}`)?.value);
      const symToSave = buildHourlyWorkSymbol(emp.id, actSlots, note);
      batch.push({
        employee_id: emp.id,
        work_date: currentWorkDate,
        attendance_mode: 'HOURLY',
        morning_in: null,
        morning_out: null,
        afternoon_in: null,
        afternoon_out: null,
        evening_in: null,
        evening_out: null,
        has_boarding: hasBt,
        boarding_unit: btUnit,
        work_symbol: symToSave,
        notes: note,
        actual_slots: actSlots
      });
    });
  }

  const res = await api.post('attendance.php', { batch });
  if (res.status === 'success') {
    setSaveDirty(false);
    utils.showToast('Đã lưu thành công toàn bộ bảng chấm công ngày!', 'success');
    await loadDailyAttendance();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu bảng ngày', 'error');
  }
}

// =========================================================================
// 2. BẢNG MA TRẬN CẢ THÁNG (1 -> 31 NGÀY)
// =========================================================================
async function loadMatrixAttendance() {
  const tbody = document.getElementById('matrix-tbody');
  tbody.innerHTML = `<tr><td colspan="40"><div class="hk-empty-state"><div class="hk-empty-state__title">Đang nạp dữ liệu ma trận...</div></div></td></tr>`;

  const res = await api.get('attendance.php', {
    branch_id: currentBranchId,
    salary_type: currentSalaryType,
    month: currentMonth,
    year: currentYear
  });

  if (res.status === 'success' && res.data) {
    matrixData = res.data;
    renderMatrixTable(res.data);
  } else {
    tbody.innerHTML = `<tr><td colspan="40"><div class="hk-empty-state"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi nạp dữ liệu: ${escapeHtml(res.message)}</div></div></td></tr>`;
  }
}

function renderMatrixTable(data) {
  const matrixTitle = document.getElementById('matrix-title');
  if (matrixTitle) matrixTitle.textContent = `Ma trận ngày công — Tháng ${currentMonth}/${currentYear}`;

  const daysInMonth = data.days_in_month || 31;
  const startOfMonthStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;
  const employees = (data.employees || []).filter(emp => {
    if (emp.status === 'RESIGNED') {
      if (!emp.resigned_date || emp.resigned_date < startOfMonthStr) return false;
    }
    return true;
  });

  const thead = document.getElementById('matrix-thead');
  const tbody = document.getElementById('matrix-tbody');
  const todayStr = formatLocalDate(new Date());

  let headerHtml = `
    <tr>
      <th class="sticky-col-code text-left">Mã GV</th>
      <th class="sticky-col-name text-left">Họ và Tên</th>
  `;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(currentYear, currentMonth - 1, d);
    const dayOfWeek = dateObj.getDay();
    const cellDateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    let colClass = dayOfWeek === 0 ? 'day-sunday' : (dayOfWeek === 6 ? 'day-sat' : '');
    if (cellDateStr === todayStr) colClass += ' day-today';
    const dayName = dayOfWeek === 0 ? 'CN' : `T${dayOfWeek + 1}`;
    headerHtml += `
      <th class="matrix-day-cell ${colClass}" onclick="jumpToDailyDate(${d})" title="Mở chấm công ngày ${d}/${currentMonth}">
        <div>${d}</div>
        <div style="font-size: 10px; font-weight: 500;">${dayName}</div>
      </th>
    `;
  }

  if (currentSalaryType === 'FIXED') {
    headerHtml += `<th>Công (X)</th><th>Ca tối (CT)</th></tr>`;
  } else {
    headerHtml += `<th>Tổng ca</th><th>Bán trú</th></tr>`;
  }
  thead.innerHTML = headerHtml;

  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${daysInMonth + 4}"><div class="hk-empty-state"><div class="hk-empty-state__title">Chưa có dữ liệu tháng này</div></div></td></tr>`;
    return;
  }

  let bodyHtml = '';
  employees.forEach(emp => {
    let rowXCount = 0;
    let rowOtHours = 0;
    let rowTotalSlots = 0;
    let rowBoardingCount = 0;
    let cellsHtml = '';

    for (let d = 1; d <= daysInMonth; d++) {
      const att = emp.attendance_days[d];
      const dateObj = new Date(currentYear, currentMonth - 1, d);
      const isSun = dateObj.getDay() === 0;
      let cellText = '-';
      let cellClass = 'cell-none';

      if (currentSalaryType === 'FIXED') {
        if (att) {
          const sym = (att.work_symbol && att.work_symbol !== '-') ? att.work_symbol : (att.salary_symbol || '-');
          cellText = sym;
          const up = sym.toUpperCase();
          if (up === 'X' || ['L', 'NL', 'LE', 'LỄ'].includes(up)) {
            cellClass = 'cell-x';
            rowXCount += 1;
          } else if (['X + CT', 'X+CT', 'X + TC', 'X+TC', 'L + CT', 'L+CT', 'L + TC', 'L+TC'].includes(up)) {
            cellClass = 'cell-tc';
            rowXCount += 1;
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (['CT', 'TC', 'P + CT', 'P+CT', 'P + TC', 'P+TC'].includes(up)) {
            cellClass = 'cell-tc';
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (['0.5 + CT', '0.5+CT', '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC'].includes(up)) {
            cellClass = 'cell-tc';
            rowXCount += 0.5;
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (up === '0.5' || up === '0.5X') {
            cellClass = 'cell-x';
            rowXCount += 0.5;
          } else if (up === 'P') {
            cellClass = 'cell-leave';
          } else if (up === 'K' || up === 'THIẾU') {
            cellClass = 'cell-absent';
          }
        }
      } else {
        if (att) {
          const rawSlots = (att.actual_slots !== undefined && att.actual_slots !== null && att.actual_slots !== '')
            ? parseFloat(att.actual_slots)
            : (parseFloat(att.total_slots || 0) || (att.total_minutes ? Math.round(att.total_minutes / 90 * 100) / 100 : 0));
          const slots = Math.round(rawSlots * 100) / 100;
          const slotsFormatted = slots > 0 ? slots.toFixed(2).replace(/\.?0+$/, '') : '0';
          const btUnit = getAttendanceBoardingUnit(att);
          const btLabel = btUnit > 0 ? (btUnit === 1 ? 'BT' : `${btUnit}BT`) : '';
          const rawSym = (att.work_symbol && att.work_symbol !== '-' && att.work_symbol !== '0') ? att.work_symbol : '';
          if (rawSym && btLabel) { cellText = `${rawSym}+${btLabel}`; cellClass = 'cell-tc'; }
          else if (rawSym) { cellText = rawSym; cellClass = 'cell-tc'; }
          else if (slots > 0 && btLabel) { cellText = `${slotsFormatted}+${btLabel}`; cellClass = 'cell-tc'; }
          else if (slots > 0) { cellText = `${slotsFormatted}`; cellClass = 'cell-x'; }
          else if (btLabel) { cellText = btLabel; cellClass = 'cell-tc'; }
          rowTotalSlots += slots;
          if (btUnit > 0) rowBoardingCount = Math.round((rowBoardingCount + btUnit) * 10) / 10;
        }
      }

      cellsHtml += `
        <td class="matrix-day-cell ${cellClass} ${isSun ? 'day-sunday' : ''}" onclick="jumpToDailyDate(${d})" title="Chạm để chấm công ngày ${d}/${currentMonth}">
          ${escapeHtml(cellText)}
        </td>
      `;
    }

    const summaryCols = currentSalaryType === 'FIXED'
      ? `<td style="font-weight: 700; color: var(--hk-success);">${Math.round(rowXCount * 10) / 10}</td>
         <td style="font-weight: 700; color: var(--hk-brand-700);">${rowOtHours > 0 ? (Math.round((rowOtHours / 1.5) * 100) / 100) + ' ca' : '-'}</td>`
      : `<td style="font-weight: 700; color: var(--hk-success);">${rowTotalSlots > 0 ? formatSlotsNumber(rowTotalSlots) : 0} ca</td>
         <td style="font-weight: 700; color: var(--hk-brand-700);">${rowBoardingCount > 0 ? rowBoardingCount + ' buổi' : '-'}</td>`;

    bodyHtml += `
      <tr>
        <td class="sticky-col-code text-left"><strong style="color: var(--hk-brand-700);">${escapeHtml(emp.employee_code)}</strong></td>
        <td class="sticky-col-name text-left"><strong>${escapeHtml(emp.full_name)}</strong></td>
        ${cellsHtml}
        ${summaryCols}
      </tr>
    `;
  });

  tbody.innerHTML = bodyHtml;
}

window.jumpToDailyDate = function(day) {
  currentWorkDate = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const inp = document.getElementById('input-daily-date');
  if (inp) inp.value = currentWorkDate;
  setMode('daily');
};
