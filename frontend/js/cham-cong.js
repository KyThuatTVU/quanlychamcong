/**
 * LOGIC TRANG CHẤM CÔNG CHI TIẾT THEO NGÀY (EXCEL FORM) & MA TRẬN THÁNG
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
let currentSalaryType = 'FIXED';
let currentMode = 'daily'; // 'daily' hoặc 'matrix'
let currentWorkDate = _urlParams.get('date') || formatLocalDate(_today);
let currentMonth = _urlParams.get('month') ? parseInt(_urlParams.get('month')) : (_today.getMonth() + 1);
let currentYear = _urlParams.get('year') ? parseInt(_urlParams.get('year')) : _today.getFullYear();
let dailyEmployeesList = [];
let matrixData = null;

const DAY_NAMES = ['CHỦ NHẬT', 'THỨ HAI', 'THỨ BA', 'THỨ TƯ', 'THỨ NĂM', 'THỨ SÁU', 'THỨ BẢY'];

// Chuẩn hóa định dạng giờ 24h: gõ tự do '7' -> '07:00', '730' -> '07:30', '19' -> '19:00', '1930' -> '19:30', '21:30' -> '21:30'
function normalizeTime24(raw) {
  if (!raw) return '';
  raw = String(raw).trim().replace('.', ':').replace(';', ':');
  if (raw.includes(':')) {
    const parts = raw.split(':');
    let h = parseInt(parts[0], 10);
    let m = parseInt(parts[1] || '0', 10);
    if (isNaN(h)) return '';
    if (isNaN(m)) m = 0;
    if (h < 0) h = 0;
    if (h > 23) h = 23;
    if (m < 0) m = 0;
    if (m > 59) m = 59;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  // Gõ số liền nhau: 1-2 số -> giờ, 3 số -> h:mm, 4 số -> hh:mm
  if (/^\d{1,4}$/.test(raw)) {
    if (raw.length === 1 || raw.length === 2) {
      let h = parseInt(raw, 10);
      if (h > 23) h = 23;
      return `${String(h).padStart(2, '0')}:00`;
    }
    if (raw.length === 3) {
      let h = parseInt(raw.substring(0, 1), 10);
      let m = parseInt(raw.substring(1), 10);
      if (m > 59) m = 59;
      return `0${h}:${String(m).padStart(2, '0')}`;
    }
    if (raw.length === 4) {
      let h = parseInt(raw.substring(0, 2), 10);
      let m = parseInt(raw.substring(2), 10);
      if (h > 23) h = 23;
      if (m > 59) m = 59;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return '';
}

window.onTimeBlur = function(inputElem, empId, type) {
  if (!inputElem.value) return;
  const formatted = normalizeTime24(inputElem.value);
  inputElem.value = formatted;
  if (type === 'fixed') {
    onFixedInputChange(empId);
  }
};

document.addEventListener('DOMContentLoaded', async () => {
  await auth.checkSession();
  utils.initIcons();
  utils.initSidebarToggle();

  // Nút mở rộng xem toàn màn hình để chụp ảnh báo cáo
  document.getElementById('btn-fullscreen-toggle')?.addEventListener('click', () => {
    document.body.classList.add('sidebar-collapsed');
    localStorage.setItem('happykids_sidebar_collapsed', '1');
    utils.updateSidebarToggleUI();

    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  currentBranchId = utils.getCurrentBranchId();
  const branchSelect = document.getElementById('sidebar-branch-select');
  if (branchSelect) {
    branchSelect.value = currentBranchId;
    branchSelect.addEventListener('change', (e) => {
      currentBranchId = parseInt(e.target.value);
      utils.setCurrentBranchId(currentBranchId);
      refreshView();
    });
  }

  // Chuyển chế độ xem: Theo Ngày vs Ma Trận
  document.getElementById('view-mode-daily')?.addEventListener('click', () => setMode('daily'));
  document.getElementById('view-mode-matrix')?.addEventListener('click', () => setMode('matrix'));

  // Chuyển Tab Lương Cứng vs Lương Giờ
  document.getElementById('tab-fixed')?.addEventListener('click', () => setSalaryType('FIXED'));
  document.getElementById('tab-hourly')?.addEventListener('click', () => setSalaryType('HOURLY'));

  // Điều khiển ngày (Daily View)
  const dateInput = document.getElementById('input-daily-date');
  if (dateInput) {
    dateInput.value = currentWorkDate;
    dateInput.addEventListener('change', (e) => {
      if (!e.target.value) return;
      currentWorkDate = e.target.value;
      const [y, m] = currentWorkDate.split('-').map(Number);
      currentYear = y;
      currentMonth = m;
      const selM = document.getElementById('select-month');
      const selY = document.getElementById('select-year');
      if (selM) selM.value = currentMonth;
      if (selY) selY.value = currentYear;
      loadDailyAttendance();
    });
  }

  // Điều khiển tháng / năm (Matrix View)
  const selectMonth = document.getElementById('select-month');
  if (selectMonth) {
    selectMonth.value = currentMonth;
    selectMonth.addEventListener('change', (e) => {
      currentMonth = parseInt(e.target.value);
      loadMatrixAttendance();
    });
  }

  const selectYear = document.getElementById('select-year');
  if (selectYear) {
    selectYear.value = currentYear;
    selectYear.addEventListener('change', (e) => {
      currentYear = parseInt(e.target.value);
      loadMatrixAttendance();
    });
  }

  document.getElementById('btn-today')?.addEventListener('click', () => {
    const today = new Date();
    currentWorkDate = formatLocalDate(today);
    currentMonth = today.getMonth() + 1;
    currentYear = today.getFullYear();
    if (dateInput) dateInput.value = currentWorkDate;
    if (selectMonth) selectMonth.value = currentMonth;
    if (selectYear) selectYear.value = currentYear;
    loadDailyAttendance();
  });

  document.getElementById('btn-prev-day')?.addEventListener('click', () => changeDay(-1));
  document.getElementById('btn-next-day')?.addEventListener('click', () => changeDay(1));

  // Nút Xuất Excel Bảng Chấm Công Ma Trận
  document.getElementById('btn-export-attendance-excel')?.addEventListener('click', () => {
    const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
    excelExporter.exportAttendanceMatrix(currentBranchId, branchName, currentMonth, currentYear, currentSalaryType);
  });

  // Nút Lưu Toàn Bộ Bảng Ngày
  document.getElementById('btn-save-all-daily')?.addEventListener('click', saveAllDailyRecords);

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());
  document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
    document.querySelector('.app-sidebar')?.classList.toggle('show');
  });

  refreshView();
});

function changeDay(offset) {
  const [y, m, d] = currentWorkDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offset);
  currentWorkDate = formatLocalDate(dt);
  currentMonth = dt.getMonth() + 1;
  currentYear = dt.getFullYear();
  const dateInput = document.getElementById('input-daily-date');
  if (dateInput) dateInput.value = currentWorkDate;
  const selM = document.getElementById('select-month');
  const selY = document.getElementById('select-year');
  if (selM) selM.value = currentMonth;
  if (selY) selY.value = currentYear;
  loadDailyAttendance();
}

function setMode(mode) {
  currentMode = mode;
  document.getElementById('view-mode-daily')?.classList.toggle('active', mode === 'daily');
  document.getElementById('view-mode-matrix')?.classList.toggle('active', mode === 'matrix');

  document.getElementById('section-daily-view').style.display = mode === 'daily' ? 'block' : 'none';
  document.getElementById('section-matrix-view').style.display = mode === 'matrix' ? 'block' : 'none';

  document.getElementById('group-filter-daily').style.display = mode === 'daily' ? 'flex' : 'none';
  document.getElementById('group-filter-matrix').style.display = mode === 'matrix' ? 'flex' : 'none';
  document.getElementById('btn-save-all-daily').style.display = mode === 'daily' ? 'inline-flex' : 'none';

  if (mode === 'matrix') {
    if (currentWorkDate) {
      const [y, m] = currentWorkDate.split('-').map(Number);
      currentYear = y;
      currentMonth = m;
    }
    const selM = document.getElementById('select-month');
    const selY = document.getElementById('select-year');
    if (selM) selM.value = currentMonth;
    if (selY) selY.value = currentYear;
  }

  refreshView();
}

function setSalaryType(type) {
  currentSalaryType = type;
  document.getElementById('tab-fixed')?.classList.toggle('active', type === 'FIXED');
  document.getElementById('tab-hourly')?.classList.toggle('active', type === 'HOURLY');

  document.getElementById('daily-table-fixed').style.display = type === 'FIXED' ? 'table' : 'none';
  document.getElementById('daily-table-hourly').style.display = type === 'HOURLY' ? 'table' : 'none';

  refreshView();
}

function refreshView() {
  const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  const typeText = currentSalaryType === 'FIXED' ? 'Lương Cứng' : 'Lương Theo Giờ';
  document.getElementById('page-branch-title').textContent = `${branchName} — ${typeText}`;

  const subtitleEl = document.getElementById('page-branch-subtitle');
  const bannerHintEl = document.getElementById('daily-banner-hint');
  if (currentSalaryType === 'FIXED') {
    if (subtitleEl) subtitleEl.textContent = 'Nhập giờ vào/ra thực tế, tự động tính phút trễ, ca tối và ký hiệu công ngày';
    if (bannerHintEl) bannerHintEl.textContent = '💡 Nhập giờ vào / ra ➔ Hệ thống tự tính toán phút, đi trễ, ca tối và tự động lưu';
  } else {
    if (subtitleEl) subtitleEl.textContent = 'Nhập trực tiếp số ca dạy trong ngày & chấm công bán trú — tự động đồng bộ sang bảng lương';
    if (bannerHintEl) bannerHintEl.textContent = '💡 Nhập số ca dạy (hoặc bấm chọn nhanh 0.5 / 1 / 2 / 3) & nút Bán trú ➔ Hệ thống tự động lưu và tính lương';
  }

  if (currentMode === 'daily') {
    loadDailyAttendance();
  } else {
    loadMatrixAttendance();
  }
}

// =========================================================================
// 1. CHẾ ĐỘ XEM CHI TIẾT THEO NGÀY (CHUẨN FORM EXCEL TRONG ẢNH)
// =========================================================================
async function loadDailyAttendance() {
  const [y, m, d] = currentWorkDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const dayOfWeekName = DAY_NAMES[dateObj.getDay()];

  // Cập nhật banner giống hệt ảnh Excel
  document.getElementById('daily-banner-title').textContent = `📅 NGÀY ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} - ${dayOfWeekName}`;

  const tbodyFixed = document.getElementById('daily-tbody-fixed');
  const tbodyHourly = document.getElementById('daily-tbody-hourly');

  if (currentSalaryType === 'FIXED') {
    tbodyFixed.innerHTML = `<tr><td colspan="13" style="padding: 30px; text-align: center;">Đang nạp dữ liệu chi tiết ngày...</td></tr>`;
  } else {
    tbodyHourly.innerHTML = `<tr><td colspan="10" style="padding: 30px; text-align: center;">Đang nạp dữ liệu chấm công theo ca...</td></tr>`;
  }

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
    const errColspan = currentSalaryType === 'FIXED' ? 13 : 10;
    const errMsg = `<tr><td colspan="${errColspan}" style="padding: 30px; text-align: center; color: var(--color-danger);">Lỗi nạp dữ liệu: ${res.message}</td></tr>`;
    if (currentSalaryType === 'FIXED') tbodyFixed.innerHTML = errMsg;
    else tbodyHourly.innerHTML = errMsg;
  }
}

// Render bảng Lương Cứng (Ảnh 1)
function renderDailyFixedTable(employees) {
  const tbody = document.getElementById('daily-tbody-fixed');
  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="13" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Không có giáo viên lương cứng nào.</td></tr>`;
    return;
  }

  let html = '';
  employees.forEach((emp, index) => {
    const att = emp.attendance || {};
    const timeIn = att.time_in ? att.time_in.substring(0, 5) : '';
    const timeOut = att.time_out ? att.time_out.substring(0, 5) : '';
    const isOt = att.is_overtime == 1 || (att.work_symbol && (att.work_symbol.includes('TC') || att.work_symbol.includes('CT')));
    const hasWorkSymbol = att.work_symbol && !['-', ''].includes(att.work_symbol);
    const isEntered = Boolean((timeIn && timeOut) || isOt || hasWorkSymbol || att.confirmation_status === 'Đã xác nhận');
    const rowClass = isEntered ? '' : 'row-unentered'; // Hàng chưa nhập mới tô đỏ, đã nhập chuyển sang màu trắng

    // Tính thời gian làm việc
    let workDurationText = '-';
    let otHoursVal = att.ot_hours || 0;
    let lateMinsVal = att.late_minutes || 0;
    if (timeIn && timeOut) {
      const [hIn, mIn] = timeIn.split(':').map(Number);
      const [hOut, mOut] = timeOut.split(':').map(Number);
      let diffMins = (hOut * 60 + mOut) - (hIn * 60 + mIn);
      if (diffMins < 0) diffMins += 1440;
      const hours = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      workDurationText = `${hours}h ${mins}p`;
    }

    const workSymbol = att.work_symbol || (isEntered ? (isOt ? 'X + CT' : 'X') : '-');
    const confirmStatus = att.confirmation_status || (isEntered ? 'Đã xác nhận' : 'Chưa nhập');

    html += `
      <tr class="${rowClass}" id="fixed-row-${emp.id}">
        <td><strong>${index + 1}</strong></td>
        <td><strong style="color: var(--color-primary);">${emp.employee_code}</strong></td>
        <td class="text-left"><strong>${emp.full_name}</strong></td>
        <td class="text-left" style="font-size: 12px;">${emp.position || '-'}</td>
        <td style="font-size: 12px; font-weight: 500;">${emp.time_frame || '8:00 - 17:30 (9h30)'}</td>
        
        <td>
          <input type="text" class="cell-input-time" id="in-tin-${emp.id}" value="${timeIn}" 
                 placeholder="07:30" maxlength="5"
                 onblur="onTimeBlur(this, ${emp.id}, 'fixed')"
                 onchange="onFixedInputChange(${emp.id})">
        </td>
        <td>
          <input type="text" class="cell-input-time" id="in-tout-${emp.id}" value="${timeOut}" 
                 placeholder="17:30" maxlength="5"
                 onblur="onTimeBlur(this, ${emp.id}, 'fixed')"
                 onchange="onFixedInputChange(${emp.id})">
        </td>

        <td id="txt-duration-${emp.id}" style="font-weight: 600;">${workDurationText}</td>
        <td id="txt-late-${emp.id}" style="color: ${lateMinsVal > 0 ? '#B91C1C' : 'inherit'}; font-weight: 600;">${lateMinsVal}</td>
        
        <td>
          <select class="cell-select" id="sel-ot-${emp.id}" onchange="onFixedOtToggle(${emp.id})">
            <option value="0" ${!isOt ? 'selected' : ''}>Không</option>
            <option value="1" ${isOt ? 'selected' : ''}>Có</option>
          </select>
        </td>

        <td>
          <input type="text" class="cell-input-number" id="in-othours-${emp.id}" 
                 value="${otHoursVal > 0 ? (otHoursVal / 1.5).toFixed(2).replace(/\.?0+$/, '') : ''}" 
                 placeholder="0" 
                 title="Số ca dạy tối (1 ca = 1.5h, 2 ca = 3.0h)"
                 onchange="onFixedOtHoursChange(${emp.id})"
                 style="width: 75px; text-align: center; font-weight: 700; color: var(--color-primary); background: #EFF6FF;">
        </td>
        
        <td>
          <select class="cell-select" id="sel-sym-${emp.id}" style="font-weight: 700; color: var(--color-accent);" onchange="onFixedStatusChange(${emp.id})">
            <option value="X" ${workSymbol === 'X' ? 'selected' : ''}>X (Bán trú đủ ngày)</option>
            <option value="L" ${workSymbol === 'L' ? 'selected' : ''}>L (Nghỉ lễ - Hưởng lương)</option>
            <option value="X + CT" ${(workSymbol === 'X + CT' || workSymbol === 'X + TC') ? 'selected' : ''}>X + CT (Bán trú + Ca tối)</option>
            <option value="CT" ${(workSymbol === 'CT' || workSymbol === 'TC') ? 'selected' : ''}>CT (Chỉ dạy ca tối, nghỉ bán trú)</option>
            <option value="P + CT" ${(workSymbol === 'P + CT' || workSymbol === 'P + TC') ? 'selected' : ''}>P + CT (Nghỉ phép + Dạy ca tối)</option>
            <option value="0.5 + CT" ${(workSymbol === '0.5 + CT' || workSymbol === '0.5 + TC') ? 'selected' : ''}>0.5 + CT (Nửa ngày + Ca tối)</option>
            <option value="0.5" ${workSymbol === '0.5' ? 'selected' : ''}>0.5 (Nửa ngày)</option>
            <option value="P" ${workSymbol === 'P' ? 'selected' : ''}>P (Phép)</option>
            <option value="K" ${workSymbol === 'K' ? 'selected' : ''}>K (Không phép)</option>
            <option value="Thiếu" ${workSymbol === 'Thiếu' ? 'selected' : ''}>Thiếu (Thiếu giờ)</option>
            <option value="-" ${workSymbol === '-' ? 'selected' : ''}>-</option>
          </select>
        </td>

        <td id="txt-confirm-${emp.id}">
          <span class="${isEntered ? 'badge-excel-confirmed' : 'badge-excel-unentered'}">
            ${confirmStatus}
          </span>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

// Bật / Tắt dạy ca tối
window.onFixedOtToggle = function(empId) {
  const isOt = document.getElementById(`sel-ot-${empId}`).value === '1';
  const otInput = document.getElementById(`in-othours-${empId}`);
  const symSel = document.getElementById(`sel-sym-${empId}`);
  const row = document.getElementById(`fixed-row-${empId}`);

  if (isOt) {
    let curVal = parseFloat(otInput.value || 0);
    if (curVal <= 0) {
      otInput.value = (empId == 16) ? '2' : '1';
    }
    const tin = document.getElementById(`in-tin-${empId}`).value;
    const tout = document.getElementById(`in-tout-${empId}`).value;
    if (symSel.value === 'P') {
      symSel.value = 'P + CT';
    } else if (symSel.value === '0.5') {
      symSel.value = '0.5 + CT';
    } else if (!tin && !tout) {
      symSel.value = 'CT';
    } else {
      symSel.value = 'X + CT';
    }
    row.classList.remove('row-unentered');
    document.getElementById(`txt-confirm-${empId}`).innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
  } else {
    otInput.value = '';
    if (['X + CT', 'X + TC', 'X+CT', 'X+TC'].includes(symSel.value)) {
      const tin = document.getElementById(`in-tin-${empId}`).value;
      const tout = document.getElementById(`in-tout-${empId}`).value;
      symSel.value = (tin && tout) ? 'X' : '-';
    } else if (['CT', 'TC'].includes(symSel.value)) {
      symSel.value = '-';
    } else if (['P + CT', 'P + TC', 'P+CT', 'P+TC'].includes(symSel.value)) {
      symSel.value = 'P';
    } else if (['0.5 + CT', '0.5 + TC', '0.5+CT', '0.5+TC'].includes(symSel.value)) {
      symSel.value = '0.5';
    }
  }

  saveSingleDailyFixed(empId);
};

// Gõ số giờ / số ca tối thủ công
window.onFixedOtHoursChange = function(empId) {
  const otInput = document.getElementById(`in-othours-${empId}`);
  const otRaw = String(otInput.value || '').trim().replace(',', '.');
  const otHours = parseFloat(otRaw || 0);
  const otSel = document.getElementById(`sel-ot-${empId}`);
  const symSel = document.getElementById(`sel-sym-${empId}`);
  const row = document.getElementById(`fixed-row-${empId}`);

  if (otHours > 0) {
    otSel.value = '1';
    const tin = document.getElementById(`in-tin-${empId}`).value;
    const tout = document.getElementById(`in-tout-${empId}`).value;
    if (symSel.value === 'P') {
      symSel.value = 'P + CT';
    } else if (symSel.value === '0.5') {
      symSel.value = '0.5 + CT';
    } else if (['CT', 'TC', 'P + CT', 'P + TC', '0.5 + CT', '0.5 + TC'].includes(symSel.value)) {
      // Giữ nguyên ký hiệu
    } else if (!tin && !tout) {
      symSel.value = 'CT';
    } else {
      symSel.value = 'X + CT';
    }
    row.classList.remove('row-unentered');
    document.getElementById(`txt-confirm-${empId}`).innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
  } else {
    otSel.value = '0';
    otInput.value = '';
    if (['X + CT', 'X + TC', 'X+CT', 'X+TC'].includes(symSel.value)) {
      const tin = document.getElementById(`in-tin-${empId}`).value;
      const tout = document.getElementById(`in-tout-${empId}`).value;
      symSel.value = (tin && tout) ? 'X' : '-';
    } else if (['CT', 'TC'].includes(symSel.value)) {
      symSel.value = '-';
    } else if (['P + CT', 'P + TC', 'P+CT', 'P+TC'].includes(symSel.value)) {
      symSel.value = 'P';
    } else if (['0.5 + CT', '0.5 + TC', '0.5+CT', '0.5+TC'].includes(symSel.value)) {
      symSel.value = '0.5';
    }
  }

  saveSingleDailyFixed(empId);
};

// Tự động tính toán khi gõ Giờ vào / Giờ ra lương cứng
window.onFixedInputChange = function(empId) {
  const emp = dailyEmployeesList.find(e => e.id == empId);
  if (!emp) return;

  const tin = normalizeTime24(document.getElementById(`in-tin-${empId}`).value);
  const tout = normalizeTime24(document.getElementById(`in-tout-${empId}`).value);
  const isOtSel = document.getElementById(`sel-ot-${empId}`).value === '1';
  const row = document.getElementById(`fixed-row-${empId}`);
  const otInput = document.getElementById(`in-othours-${empId}`);
  const symSel = document.getElementById(`sel-sym-${empId}`);

  if (tin && tout) {
    row.classList.remove('row-unentered');
    document.getElementById(`txt-confirm-${empId}`).innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;

    // Tính phút đi làm
    const [hIn, mIn] = tin.split(':').map(Number);
    const [hOut, mOut] = tout.split(':').map(Number);
    let diffMins = (hOut * 60 + mOut) - (hIn * 60 + mIn);
    if (diffMins < 0) diffMins += 1440;
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    document.getElementById(`txt-duration-${empId}`).textContent = `${hours}h ${mins}p`;

    // Tính đi trễ theo nguyên tắc BÙ QUA SỚT LẠI:
    // Nếu vào trễ nhưng ra muộn hơn và tổng thời gian làm việc >= ca quy định thì KHÔNG tính trễ (0p).
    // Chỉ tính trễ khi tổng thời gian làm việc bị THIẾU so với ca quy định.
    let reqMins = 0;
    if (emp.default_time_in && emp.default_time_out) {
      const [dInH, dInM] = emp.default_time_in.substring(0, 5).split(':').map(Number);
      const [dOutH, dOutM] = emp.default_time_out.substring(0, 5).split(':').map(Number);
      reqMins = (dOutH * 60 + dOutM) - (dInH * 60 + dInM);
      if (reqMins < 0) reqMins += 1440;
    } else if (emp.standard_hours && parseFloat(emp.standard_hours) > 0) {
      reqMins = Math.round(parseFloat(emp.standard_hours) * 60);
    } else {
      reqMins = 480;
    }

    let lateMins = 0;
    if (diffMins < reqMins) {
      lateMins = reqMins - diffMins;
    } else {
      lateMins = 0;
    }

    document.getElementById(`txt-late-${empId}`).textContent = lateMins;
    document.getElementById(`txt-late-${empId}`).style.color = lateMins > 0 ? '#B91C1C' : 'inherit';

    // NGHIỆP VỤ BẮT BUỘC: Giờ vào và giờ ra KHÔNG tự động xác định tăng ca.
    // Nhân viên đến sớm hoặc về trễ không tự động tính tăng ca.
    // Tăng ca chỉ được tính khi người quản lý chủ động xác nhận (chọn Có tăng ca hoặc nhập số ca/giờ).
    if (isOtSel) {
      let curOt = parseFloat(otInput.value || 0);
      if (curOt <= 0) otInput.value = (empId == 16) ? '2' : '1';
      if (['0.5', '0.5 + CT', '0.5 + TC'].includes(symSel.value)) {
        symSel.value = '0.5 + CT';
      } else {
        symSel.value = 'X + CT';
      }
    } else {
      otInput.value = '';
      if (symSel.value !== '0.5') {
        symSel.value = 'X';
      }
    }

    // Tự động lưu dòng này xuống Database
    saveSingleDailyFixed(empId);
  } else {
    let curOt = parseFloat(otInput.value || 0);
    if (isOtSel || curOt > 0) {
      row.classList.remove('row-unentered');
      document.getElementById(`txt-confirm-${empId}`).innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
      if (['P', 'P + CT', 'P + TC'].includes(symSel.value)) {
        symSel.value = 'P + CT';
      } else if (['0.5', '0.5 + CT', '0.5 + TC'].includes(symSel.value)) {
        symSel.value = '0.5 + CT';
      } else {
        symSel.value = 'CT';
      }
      saveSingleDailyFixed(empId);
    } else {
      row.classList.add('row-unentered');
      document.getElementById(`txt-confirm-${empId}`).innerHTML = `<span class="badge-excel-unentered">Chưa nhập</span>`;
      document.getElementById(`txt-duration-${empId}`).textContent = '-';
      document.getElementById(`txt-late-${empId}`).textContent = '0';
      otInput.value = '';
      if (['X', 'X + CT', 'X + TC', 'CT', 'TC'].includes(symSel.value)) {
        symSel.value = '-';
      }
    }
  }
};

window.onFixedStatusChange = function(empId) {
  const symSel = document.getElementById(`sel-sym-${empId}`);
  const otSel = document.getElementById(`sel-ot-${empId}`);
  const otInput = document.getElementById(`in-othours-${empId}`);
  const row = document.getElementById(`fixed-row-${empId}`);
  const val = symSel ? symSel.value : '';

  if (['CT', 'TC', 'P + CT', 'P + TC', '0.5 + CT', '0.5 + TC', 'X + CT', 'X + TC'].includes(val)) {
    if (otSel) otSel.value = '1';
    let curVal = parseFloat(otInput ? (otInput.value || 0) : 0);
    if (curVal <= 0 && otInput) {
      otInput.value = (empId == 16) ? '2' : '1';
    }
    if (row) row.classList.remove('row-unentered');
    const confirmEl = document.getElementById(`txt-confirm-${empId}`);
    if (confirmEl) confirmEl.innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
  } else if (['P', 'K', 'Thiếu', '-'].includes(val)) {
    if (otSel) otSel.value = '0';
    if (otInput) otInput.value = '';
    if (val === '-') {
      if (row) row.classList.add('row-unentered');
      const confirmEl = document.getElementById(`txt-confirm-${empId}`);
      if (confirmEl) confirmEl.innerHTML = `<span class="badge-excel-unentered">Chưa nhập</span>`;
    }
  }

  saveSingleDailyFixed(empId);
};

// Kiểm tra nhân viên có phải là Cô Ngọc (GV010 / Nguyễn Huỳnh Mỹ Ngọc) không
function isCoNgoc(emp) {
  if (!emp) return false;
  const id = Number(emp.id || 0);
  const code = (emp.employee_code || '').toUpperCase().trim();
  const name = (emp.full_name || '').toLowerCase().trim();

  // Loại trừ các cô có tên lót "Ngọc" như Cô Thi (Võ Thị Ngọc Thi), Cô Trâm (Nguyễn Thị Ngọc Trâm)...
  if (name.includes('thi') || name.includes('trâm')) return false;

  if (id === 11 || code === 'GV010') return true;
  if (name.includes('mỹ ngọc') || name.includes('cô ngọc') || name.endsWith('ngọc')) return true;
  return false;
}

// Kiểm tra nhân viên có bật Mở rộng ca (Cô Ngọc, Cô Hương, GV có phụ cấp bán trú hoặc tự bật mở rộng ca)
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

function getBoardingRateFormulaHint(emp) {
  if (!emp) return '';
  const baseSal = parseFloat(emp.boarding_base_salary || 0);
  if (baseSal > 0) {
    const stdDays = utils.calcStandardWorkDays(emp, currentMonth, currentYear, 26);
    return `${utils.formatCurrency(baseSal)} ÷ ${stdDays} ngày chuẩn T${currentMonth}`;
  }
  return '';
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
  container.querySelectorAll('.btn-slot-quick').forEach(btn => {
    btn.classList.toggle('active', formatted !== '' && btn.dataset.slots === formatted);
  });
}

function clearHourlyShiftCheckboxes(empId) {
  ['s', 'c', 't'].forEach(k => {
    const chk = document.getElementById(`chk-${k}-${empId}`);
    if (chk) chk.checked = false;
  });
  document.getElementById(`lbl-s-${empId}`)?.classList.remove('checked-morning');
  document.getElementById(`lbl-c-${empId}`)?.classList.remove('checked-afternoon');
  document.getElementById(`lbl-t-${empId}`)?.classList.remove('checked-evening');
}

function updateHourlyRowConfirmUI(empId) {
  const actSlots = parseHourlySlotsValue(document.getElementById(`h-actslots-${empId}`)?.value);
  const btUnit = parseFloat(document.getElementById(`h-bt-unit-${empId}`)?.value || '0') || 0;
  const row = document.getElementById(`hourly-row-${empId}`);
  const confirmEl = document.getElementById(`txt-hconfirm-${empId}`);
  const isEntered = Boolean((actSlots !== null && actSlots > 0) || btUnit > 0);

  if (row) row.classList.toggle('row-unentered', !isEntered);
  if (confirmEl) {
    confirmEl.innerHTML = isEntered
      ? `<span class="badge-excel-confirmed">Đã xác nhận</span>`
      : `<span class="badge-excel-unentered">Chưa nhập</span>`;
  }
}

function buildHourlyWorkSymbol(empId, actSlots, note) {
  if (actSlots === null || actSlots <= 0) return null;

  const chkS = document.getElementById(`chk-s-${empId}`);
  const chkC = document.getElementById(`chk-c-${empId}`);
  const chkT = document.getElementById(`chk-t-${empId}`);
  const isS = Boolean(chkS && chkS.checked);
  const isC = Boolean(chkC && chkC.checked);
  const isT = Boolean(chkT && chkT.checked);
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

// Render bảng Lương Theo Giờ (Nhập trực tiếp số ca trong ngày + nút Bán trú)
function renderDailyHourlyTable(employees) {
  const tbody = document.getElementById('daily-tbody-hourly');
  const thShift = document.getElementById('th-hourly-shift');
  if (thShift) {
    thShift.style.display = '';
  }

  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Không có giáo viên lương giờ nào.</td></tr>`;
    return;
  }

  let html = '';
  employees.forEach((emp, index) => {
    const att = emp.attendance || {};

    // Lấy số ca theo đúng thứ tự ưu tiên như Bảng Ma trận & Tính lương (tương thích 100% dữ liệu cũ)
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
    const rowClass = isEntered ? '' : 'row-unentered';
    const confirmStatus = isEntered ? 'Đã xác nhận' : 'Chưa nhập';

    const isDual = emp.salary_type === 'FIXED' && emp.has_hourly_work == 1;
    const hasExtShifts = hasExtendedShiftAccess(emp);
    const mRate = parseFloat(emp.morning_rate || 0);
    const eRate = parseFloat(emp.evening_rate || 0);
    const hasDiffRates = isCoNgoc(emp) || (mRate > 0 && eRate > 0 && Math.abs(mRate - eRate) > 0.01);
    const diffRateLabel = hasDiffRates
      ? `Sáng ${Math.round((mRate || 120000) / 1000)}k · Chiều/Tối ${Math.round((eRate || 100000) / 1000)}k`
      : '';

    const boardRateHint = getEffectiveBoardingRateHint(emp);
    const boardFormulaHint = getBoardingRateFormulaHint(emp);
    const boardRateLabel = boardRateHint > 0 ? `+${Math.round(boardRateHint / 1000)}k/ng` : '';
    const boardTitleFull = boardRateHint > 0
      ? `Bấm để chấm 1 ngày Bán trú (+${utils.formatCurrency(boardRateHint)}${boardFormulaHint ? ' · ' + boardFormulaHint : ''})`
      : `Bấm để chấm 1 ngày Bán trú (Nhập lương chuẩn bán trú trong Hồ sơ GV hoặc Bảng tính lương)`;
    const boardTitleHalf = boardRateHint > 0
      ? `Bấm để chấm 0.5 ngày Bán trú (+${utils.formatCurrency(Math.round(boardRateHint / 2))}${boardFormulaHint ? ' · ' + boardFormulaHint : ''})`
      : `Bấm để chấm 0.5 ngày (nửa ngày) Bán trú`;

    const workSym = (att.work_symbol || '').toUpperCase();
    const notesText = (att.notes || '').toUpperCase();
    const cleanSymForChecks = workSym.replace(/\b\d*(?:\.\d+)?\s*BT\b/gi, '');
    const cleanNoteForChecks = notesText.replace(/\b\d*(?:\.\d+)?\s*BT\b/gi, '').replace(/BÁN\s*TRÚ/gi, '');
    let hasMorning = /(^|[\s+,])\d*(?:\.\d+)?S($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('SÁNG') || /\b\d*(?:\.\d+)?S\b/i.test(cleanNoteForChecks);
    let hasAfternoon = /(^|[\s+,])\d*(?:\.\d+)?C($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('CHIỀU') || /\b\d*(?:\.\d+)?C\b/i.test(cleanNoteForChecks);
    let hasEvening = /(^|[\s+,])\d*(?:\.\d+)?T($|[\s+,])/i.test(cleanSymForChecks) || cleanNoteForChecks.includes('TỐI') || /\b\d*(?:\.\d+)?T\b/i.test(cleanNoteForChecks);

    // Tương thích dữ liệu cũ đã từng nhập theo phút (VD Cô Ngọc có morning_minutes > 0 nhưng chưa có work_symbol)
    if (!hasMorning && !hasAfternoon && !hasEvening && displaySlots !== null && displaySlots > 0) {
      if (parseInt(att.morning_minutes || 0, 10) > 0) hasMorning = true;
      if (parseInt(att.afternoon_minutes || 0, 10) > 0) hasAfternoon = true;
      if (parseInt(att.evening_minutes || 0, 10) > 0) hasEvening = true;
    }

    const isBtFull = boardingUnit >= 1;
    const isBtHalf = boardingUnit > 0 && boardingUnit < 1;

    html += `
      <tr class="${rowClass}" id="hourly-row-${emp.id}">
        <td><strong>${index + 1}</strong></td>
        <td><strong style="color: var(--color-primary);">${emp.employee_code}</strong></td>
        <td class="text-left">
          <strong>${emp.full_name}</strong>
          ${isDual ? `<div style="margin-top: 2px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
            <span class="badge" style="background: #EEF2FF; color: #3730A3; border: 1px solid #A5B4FC; font-size: 10px; padding: 1px 5px; font-weight: 700;">Lương cứng + Giờ</span>
          </div>` : ''}
          ${(!isDual && (hasExtShifts || hasDiffRates)) ? `<div style="margin-top: 2px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
            ${hasExtShifts ? `<span class="badge" style="background: #ECFDF5; color: #065F46; border: 1px solid #6EE7B7; font-size: 10px; padding: 1px 5px; font-weight: 700;">🔄 Mở rộng ca${boardRateLabel ? ' • BT ' + boardRateLabel : ''}</span>` : ''}
            ${hasDiffRates ? `<span class="badge" style="background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; font-size: 10px; padding: 1px 5px; font-weight: 700;">${diffRateLabel}</span>` : ''}
          </div>` : ''}
        </td>
        <td class="text-left" style="font-size: 12px;">${emp.position || '-'}</td>
        <td style="font-size: 12px; font-weight: 500;">${emp.time_frame || (isDual ? 'Ca tối (1 ca)' : 'Linh động (theo ca)')}</td>

        <!-- 👉 SỐ CA DẠY TRONG NGÀY (NHẬP TRỰC TIẾP HOẶC BẤM CHỌN NHANH) -->
        <td style="background: #ECFEFF !important;">
          <div class="hourly-slots-control">
            <input type="text" inputmode="decimal" class="cell-input-number hourly-slots-input" id="h-actslots-${emp.id}"
                   value="${displaySlotsStr}"
                   placeholder="0" title="Nhập số ca dạy trong ngày (VD: 1, 2, 1.5, 0.5)"
                   oninput="onActualSlotsInput(${emp.id})"
                   onchange="onHourlySlotsCommit(${emp.id})">
            <div class="quick-slot-btns" id="quick-slots-${emp.id}">
              <button type="button" class="btn-slot-quick ${displaySlotsStr === '0.5' ? 'active' : ''}" data-slots="0.5" onclick="quickSetHourlySlots(${emp.id}, 0.5)" title="Chấm nhanh 0.5 ca">0.5</button>
              <button type="button" class="btn-slot-quick ${displaySlotsStr === '1' ? 'active' : ''}" data-slots="1" onclick="quickSetHourlySlots(${emp.id}, 1)" title="Chấm nhanh 1 ca">1</button>
              <button type="button" class="btn-slot-quick ${displaySlotsStr === '2' ? 'active' : ''}" data-slots="2" onclick="quickSetHourlySlots(${emp.id}, 2)" title="Chấm nhanh 2 ca">2</button>
              <button type="button" class="btn-slot-quick ${displaySlotsStr === '3' ? 'active' : ''}" data-slots="3" onclick="quickSetHourlySlots(${emp.id}, 3)" title="Chấm nhanh 3 ca">3</button>
            </div>
          </div>
        </td>

        <!-- 🕒 BUỔI DẠY (DÀNH CHO GIÁO VIÊN CÓ MỞ RỘNG CA / TÁCH ĐƠN GIÁ SÁNG - CHIỀU - TỐI) -->
        <td style="text-align: center; vertical-align: middle;">
          <div class="shift-pills-container" id="shift-pills-${emp.id}">
            ${hasExtShifts ? `
              <label class="shift-check-pill ${hasMorning ? 'checked-morning' : ''}" id="lbl-s-${emp.id}" title="Chấm nhanh 1 Ca Sáng">
                <input type="checkbox" id="chk-s-${emp.id}" ${hasMorning ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>☀️ Sáng</span>
              </label>
              <label class="shift-check-pill ${hasAfternoon ? 'checked-afternoon' : ''}" id="lbl-c-${emp.id}" title="Chấm nhanh 1 Ca Chiều">
                <input type="checkbox" id="chk-c-${emp.id}" ${hasAfternoon ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>🌤️ Chiều</span>
              </label>
              <label class="shift-check-pill ${hasEvening ? 'checked-evening' : ''}" id="lbl-t-${emp.id}" title="Chấm nhanh 1 Ca Tối">
                <input type="checkbox" id="chk-t-${emp.id}" ${hasEvening ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>🌙 Tối</span>
              </label>
            ` : `
              <button type="button" class="btn-expand-shift-pill" onclick="enableEmployeeExtendedShifts(${emp.id})" title="Bật Mở rộng ca (chọn nhanh Sáng · Chiều · Tối) cho cô khi luân chuyển ca">
                + Mở rộng ca
              </button>
            `}
          </div>
        </td>

        <!-- 🍱 BÁN TRÚ (BT) — NÚT CHẤM CÔNG 1 CHẠM (1 NGÀY / 0.5 NGÀY) -->
        <td style="text-align: center;">
          <input type="hidden" id="h-bt-unit-${emp.id}" value="${boardingUnit}">
          <div style="display: inline-flex; align-items: center; gap: 4px; justify-content: center;">
            <button type="button" class="btn-boarding-pill ${isBtFull ? 'active-full' : ''}" id="btn-bt-full-${emp.id}" onclick="toggleDailyBoarding(${emp.id}, 1)" title="${boardTitleFull}" style="padding: 4px 9px;">
              ${isBtFull ? '✓ Bán trú' : '🍱 Bán trú'}
            </button>
            <button type="button" class="btn-boarding-half-mini ${isBtHalf ? 'active' : ''}" id="btn-bt-half-${emp.id}" onclick="toggleDailyBoarding(${emp.id}, 0.5)" title="${boardTitleHalf}">
              ½
            </button>
          </div>
        </td>

        <td id="txt-hconfirm-${emp.id}">
          <span class="${isEntered ? 'badge-excel-confirmed' : 'badge-excel-unentered'}">${confirmStatus}</span>
        </td>

        <!-- GHI CHÚ -->
        <td>
          <input type="text" class="form-control" id="h-note-${emp.id}" value="${note}" 
                 placeholder="Ghi chú ca..." style="padding: 4px 8px; font-size: 11.5px;" onchange="saveSingleDailyHourly(${emp.id})">
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

// Bật nhanh "Mở rộng ca" cho 1 giáo viên ngay tại bảng chấm công (lưu vào hồ sơ để dùng lâu dài khi luân chuyển ca)
window.enableEmployeeExtendedShifts = async function(empId) {
  const emp = dailyEmployeesList.find(e => e.id == empId);
  if (!emp) return;
  const res = await api.put(`employees.php?action=update_boarding_config&id=${empId}`, {
    id: empId,
    has_extended_shifts: 1
  });
  if (res.status === 'success') {
    emp.has_extended_shifts = 1;
    utils.showToast(`Đã bật Mở rộng ca cho ${emp.full_name}!`, 'success');
    renderDailyHourlyTable(dailyEmployeesList);
  } else {
    utils.showToast(res.message || 'Không thể bật Mở rộng ca', 'error');
  }
};

// Nút chấm công Bán trú 1 chạm: bấm 1 (cả ngày) hoặc 0.5 (nửa ngày); bấm lại cùng mức sẽ tắt về 0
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
    fullBtn.classList.toggle('active-full', isFull);
    fullBtn.textContent = isFull ? '✓ Bán trú' : '🍱 Bán trú';
  }

  const halfBtn = document.getElementById(`btn-bt-half-${empId}`);
  if (halfBtn) {
    halfBtn.classList.toggle('active', isHalf);
  }

  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

// Chọn nhanh số ca dạy (0.5 / 1 / 2 / 3); bấm lại nút đang chọn để xóa về trống
window.quickSetHourlySlots = function(empId, targetSlots) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;

  const curSlots = parseHourlySlotsValue(actInput.value);
  const isToggleOff = (curSlots !== null && Math.abs(curSlots - targetSlots) < 0.01);
  actInput.value = isToggleOff ? '' : formatSlotsNumber(targetSlots);

  if (isToggleOff) {
    clearHourlyShiftCheckboxes(empId);
    const noteInput = document.getElementById(`h-note-${empId}`);
    if (noteInput && isPureShiftSymbolText(noteInput.value)) {
      noteInput.value = '';
    }
  } else {
    const noteInput = document.getElementById(`h-note-${empId}`);
    const newSym = buildHourlyWorkSymbol(empId, targetSlots, noteInput ? noteInput.value : '');
    if (noteInput && newSym && isPureShiftSymbolText(noteInput.value)) {
      noteInput.value = newSym;
    }
  }

  syncQuickSlotButtons(empId, actInput.value);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

// Cập nhật giao diện tức thì khi gõ vào ô Số ca dạy
window.onActualSlotsInput = function(empId) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;

  const parsed = parseHourlySlotsValue(actInput.value);
  syncQuickSlotButtons(empId, parsed);
  updateHourlyRowConfirmUI(empId);
};

// Chuẩn hóa và lưu khi hoàn tất nhập ô Số ca dạy
window.onHourlySlotsCommit = function(empId) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  if (!actInput) return;

  const parsed = parseHourlySlotsValue(actInput.value);
  actInput.value = parsed !== null ? formatSlotsNumber(parsed) : '';

  const noteInput = document.getElementById(`h-note-${empId}`);
  if (parsed === null) {
    clearHourlyShiftCheckboxes(empId);
    if (noteInput && isPureShiftSymbolText(noteInput.value)) {
      noteInput.value = '';
    }
  } else if (noteInput && isPureShiftSymbolText(noteInput.value)) {
    const updatedSym = buildHourlyWorkSymbol(empId, parsed, noteInput.value);
    if (updatedSym) noteInput.value = updatedSym;
  }

  syncQuickSlotButtons(empId, parsed);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

// 👉 XỬ LÝ KHI BẤM TÍCH VÀO Ô CA SÁNG / CHIỀU / TỐI (TỰ CỘNG SỐ CA & LƯU NGAY)
window.onShiftCheckboxChange = function(empId) {
  const chkS = document.getElementById(`chk-s-${empId}`);
  const chkC = document.getElementById(`chk-c-${empId}`);
  const chkT = document.getElementById(`chk-t-${empId}`);
  const lblS = document.getElementById(`lbl-s-${empId}`);
  const lblC = document.getElementById(`lbl-c-${empId}`);
  const lblT = document.getElementById(`lbl-t-${empId}`);
  const actInput = document.getElementById(`h-actslots-${empId}`);
  const noteInput = document.getElementById(`h-note-${empId}`);

  const isS = Boolean(chkS && chkS.checked);
  const isC = Boolean(chkC && chkC.checked);
  const isT = Boolean(chkT && chkT.checked);

  if (lblS) lblS.classList.toggle('checked-morning', isS);
  if (lblC) lblC.classList.toggle('checked-afternoon', isC);
  if (lblT) lblT.classList.toggle('checked-evening', isT);

  // Tự tính số ca & ký hiệu buổi: 1S, 1C, 1T, 1S+1T...
  const parts = [];
  let slots = 0;
  if (isS) { parts.push('1S'); slots++; }
  if (isC) { parts.push('1C'); slots++; }
  if (isT) { parts.push('1T'); slots++; }

  const sym = parts.join('+');
  if (actInput) actInput.value = slots > 0 ? String(slots) : '';
  if (noteInput) {
    const curNote = noteInput.value.trim();
    if (sym) {
      if (curNote === '' || isPureShiftSymbolText(curNote)) {
        noteInput.value = sym;
      }
    } else if (isPureShiftSymbolText(curNote)) {
      noteInput.value = '';
    }
  }

  syncQuickSlotButtons(empId, slots > 0 ? slots : null);
  updateHourlyRowConfirmUI(empId);
  saveSingleDailyHourly(empId);
};

// Lưu 1 dòng lương cứng
async function saveSingleDailyFixed(empId) {
  const tin = normalizeTime24(document.getElementById(`in-tin-${empId}`).value);
  const tout = normalizeTime24(document.getElementById(`in-tout-${empId}`).value);
  const isOt = parseInt(document.getElementById(`sel-ot-${empId}`).value);
  const otVal = String(document.getElementById(`in-othours-${empId}`)?.value || '').trim().replace(',', '.');
  const sym = document.getElementById(`sel-sym-${empId}`).value;

  const otSlots = otVal !== '' && otVal !== null && !isNaN(parseFloat(otVal)) ? parseFloat(otVal) : (isOt ? 1.0 : 0.0);
  const otHours = otSlots * 1.5;

  const payload = {
    employee_id: empId,
    work_date: currentWorkDate,
    time_in: tin || null,
    time_out: tout || null,
    is_overtime: (isOt || otSlots > 0) ? 1 : 0,
    ot_hours: otHours,
    work_symbol: sym
  };

  const res = await api.post('attendance.php', payload);
  if (res.status === 'success') {
    utils.showToast(`Đã lưu công ngày ${currentWorkDate}`, 'success');
  }
}

// Lưu 1 dòng lương giờ (chỉ theo số ca & bán trú, không cần giờ vào/ra)
async function saveSingleDailyHourly(empId) {
  const btUnit = Math.max(0, Math.round((parseFloat(document.getElementById(`h-bt-unit-${empId}`)?.value || '0') || 0) * 10) / 10);
  const hasBt = btUnit > 0 ? 1 : 0;
  const note = (document.getElementById(`h-note-${empId}`)?.value || '').trim();
  const actSlots = parseHourlySlotsValue(document.getElementById(`h-actslots-${empId}`)?.value);
  const symToSave = buildHourlyWorkSymbol(empId, actSlots, note);

  updateHourlyRowConfirmUI(empId);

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
    const emp = dailyEmployeesList.find(e => e.id == empId);
    if (emp) {
      emp.attendance = {
        ...(emp.attendance || {}),
        morning_in: null,
        morning_out: null,
        morning_minutes: 0,
        afternoon_in: null,
        afternoon_out: null,
        afternoon_minutes: 0,
        evening_in: null,
        evening_out: null,
        evening_minutes: 0,
        total_minutes: 0,
        total_slots: actSlots || 0,
        actual_slots: actSlots,
        has_boarding: hasBt,
        boarding_unit: btUnit,
        work_symbol: symToSave || '-',
        notes: note,
        confirmation_status: (actSlots !== null && actSlots > 0) || hasBt ? 'Đã xác nhận' : 'Chưa nhập'
      };
    }

    const rateHint = getEffectiveBoardingRateHint(emp);
    if (btUnit > 0 && rateHint <= 0) {
      utils.showToast(`Đã lưu ${btUnit} buổi Bán trú (Nhớ nhập đơn giá bán trú trong Hồ sơ GV hoặc Bảng lương để tự cộng tiền)`, 'warning');
    } else if (btUnit > 0) {
      utils.showToast(`Đã lưu chấm công & ${btUnit} buổi Bán trú (+${utils.formatCurrency(Math.round(btUnit * rateHint))})`, 'success');
    } else if (actSlots !== null && actSlots > 0) {
      utils.showToast(`Đã lưu ${formatSlotsNumber(actSlots)} ca ngày ${currentWorkDate}`, 'success');
    } else {
      utils.showToast(`Đã cập nhật chấm công ngày ${currentWorkDate}`, 'success');
    }
  }
}

// Lưu toàn bộ bảng ngày khi bấm nút "Lưu Bảng Công Ngày"
async function saveAllDailyRecords() {
  utils.showToast('Đang lưu toàn bộ dữ liệu ngày...', 'info');

  const batch = [];
  if (currentSalaryType === 'FIXED') {
    dailyEmployeesList.forEach(emp => {
      const tin = normalizeTime24(document.getElementById(`in-tin-${emp.id}`)?.value);
      const tout = normalizeTime24(document.getElementById(`in-tout-${emp.id}`)?.value);
      const isOt = parseInt(document.getElementById(`sel-ot-${emp.id}`)?.value || '0');
      const otVal = String(document.getElementById(`in-othours-${emp.id}`)?.value || '').trim().replace(',', '.');
      const sym = document.getElementById(`sel-sym-${emp.id}`)?.value || '-';
      const otSlots = otVal !== '' && otVal !== null && !isNaN(parseFloat(otVal)) ? parseFloat(otVal) : (isOt ? 1.0 : 0.0);
      const otHours = otSlots * 1.5;
      batch.push({
        employee_id: emp.id,
        work_date: currentWorkDate,
        time_in: tin || null,
        time_out: tout || null,
        is_overtime: (isOt || otSlots > 0) ? 1 : 0,
        ot_hours: otHours,
        work_symbol: sym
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

  const res = await api.post('attendance.php', { batch: batch });
  if (res.status === 'success') {
    utils.showToast('Đã lưu thành công toàn bộ dữ liệu ngày vào Database!', 'success');
    await loadDailyAttendance();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu bảng ngày', 'error');
  }
}

// =========================================================================
// 2. CHẾ ĐỘ XEM BẢNG MA TRẬN CẢ THÁNG (1 -> 31 NGÀY)
// =========================================================================
async function loadMatrixAttendance() {
  const tbody = document.getElementById('matrix-tbody');
  tbody.innerHTML = `<tr><td colspan="40" style="text-align: center; padding: 40px; color: var(--color-text-secondary);">Đang nạp dữ liệu ma trận...</td></tr>`;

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
    tbody.innerHTML = `<tr><td colspan="40" style="text-align: center; padding: 40px; color: var(--color-danger);">Lỗi nạp dữ liệu: ${res.message}</td></tr>`;
  }
}

function renderMatrixTable(data) {
  const matrixTitle = document.getElementById('matrix-title');
  if (matrixTitle) {
    matrixTitle.textContent = `Ma trận ngày công — Tháng ${currentMonth}/${currentYear}`;
  }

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

  let headerHtml = `
    <tr>
      <th class="sticky-col-code text-left">Mã GV</th>
      <th class="sticky-col-name text-left">Họ và Tên</th>
  `;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(currentYear, currentMonth - 1, d);
    const dayOfWeek = dateObj.getDay();
    let colClass = dayOfWeek === 0 ? 'day-sunday' : (dayOfWeek === 6 ? 'day-sat' : '');
    const dayName = dayOfWeek === 0 ? 'CN' : `T${dayOfWeek + 1}`;
    headerHtml += `
      <th class="matrix-day-cell ${colClass}">
        <div>${d}</div>
        <div style="font-size: 10px; font-weight: normal;">${dayName}</div>
      </th>
    `;
  }

  if (currentSalaryType === 'FIXED') {
    headerHtml += `<th>Công (X)</th><th>Ca tối / TC</th><th>Trễ (p)</th></tr>`;
  } else {
    headerHtml += `<th>Tổng ca</th><th>Bán trú</th></tr>`;
  }
  thead.innerHTML = headerHtml;

  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${daysInMonth + 5}" style="text-align: center; padding: 30px;">Chưa có dữ liệu.</td></tr>`;
    return;
  }

  let bodyHtml = '';
  employees.forEach(emp => {
    let rowXCount = 0;
    let rowOtHours = 0;
    let rowLateMins = 0;
    let rowTotalSlots = 0;
    let rowBoardingCount = 0;

    let cellsHtml = '';
    for (let d = 1; d <= daysInMonth; d++) {
      const att = emp.attendance_days[d];
      let cellText = '-';
      let cellClass = 'cell-none';

      if (currentSalaryType === 'FIXED') {
        if (att) {
          const sym = (att.work_symbol && att.work_symbol !== '-') ? att.work_symbol : (att.salary_symbol || '-');
          cellText = sym;
          if (sym === 'X') {
            cellClass = 'cell-x';
            rowXCount += 1;
          } else if (['L', 'NL', 'LE', 'LỄ'].includes(sym.toUpperCase())) {
            cellClass = 'cell-x';
            rowXCount += 1;
          } else if (['X + CT', 'X+CT', 'X + TC', 'X+TC', 'L + CT', 'L+CT', 'L + TC', 'L+TC'].includes(sym.toUpperCase())) {
            cellClass = 'cell-tc';
            rowXCount += 1;
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (['CT', 'TC', 'P + CT', 'P+CT', 'P + TC', 'P+TC'].includes(sym)) {
            cellClass = 'cell-tc';
            // Không tính ngày công bán trú (0 công), không tính tiền cơm
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (['0.5 + CT', '0.5+CT', '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC'].includes(sym)) {
            cellClass = 'cell-tc';
            rowXCount += 0.5;
            let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
            if (otH <= 0) otH = 1.5;
            rowOtHours += otH;
          } else if (sym === '0.5' || sym === '0.5X') {
            cellClass = 'cell-x';
            rowXCount += 0.5;
          } else if (sym === 'P') {
            cellClass = 'cell-leave';
          } else if (sym === 'K' || sym === 'Thiếu') {
            cellClass = 'cell-absent';
          }
          if (att.late_minutes > 0) rowLateMins += parseInt(att.late_minutes);
        }
      } else {
        if (att) {
          // Ưu tiên số ca thực tế (actual_slots), nếu chưa có thì lấy theo total_slots hoặc phút / 90
          const rawSlots = (att.actual_slots !== undefined && att.actual_slots !== null && att.actual_slots !== '') 
            ? parseFloat(att.actual_slots) 
            : (parseFloat(att.total_slots || 0) || (att.total_minutes ? Math.round(att.total_minutes / 90 * 100) / 100 : 0));
          const slots = Math.round(rawSlots * 100) / 100;
          const slotsFormatted = slots > 0 ? slots.toFixed(2).replace(/\.?0+$/, '') : '0';
          const btUnit = getAttendanceBoardingUnit(att);
          const btLabel = btUnit > 0 ? (btUnit === 1 ? 'BT' : `${btUnit}BT`) : '';
          const rawSym = (att.work_symbol && att.work_symbol !== '-' && att.work_symbol !== '0') ? att.work_symbol : '';
          if (rawSym && btLabel) {
            cellText = `${rawSym}+${btLabel}`;
            cellClass = 'cell-tc';
          } else if (rawSym) {
            cellText = rawSym;
            cellClass = 'cell-tc';
          } else if (slots > 0 && btLabel) {
            cellText = `${slotsFormatted}+${btLabel}`;
            cellClass = 'cell-tc';
          } else if (slots > 0) {
            cellText = `${slotsFormatted}`;
            cellClass = 'cell-x';
          } else if (btLabel) {
            cellText = btLabel;
            cellClass = 'cell-tc';
          }
          rowTotalSlots += slots;
          if (btUnit > 0) rowBoardingCount = Math.round((rowBoardingCount + btUnit) * 10) / 10;
        }
      }

      cellsHtml += `
        <td class="matrix-day-cell ${cellClass}" onclick="jumpToDailyDate(${d})" title="Nhấp để xem chi tiết ngày ${d}">
          ${cellText}
        </td>
      `;
    }

    let summaryCols = '';
    if (currentSalaryType === 'FIXED') {
      summaryCols = `
        <td style="font-weight: 700; color: var(--color-accent);">${Math.round(rowXCount * 10) / 10}</td>
        <td style="font-weight: 700; color: var(--color-primary);">${rowOtHours > 0 ? (Math.round((rowOtHours / 1.5) * 100) / 100) + ' ca' : '-'}</td>
        <td style="font-weight: 600; color: ${rowLateMins > 0 ? '#B91C1C' : 'inherit'};">${rowLateMins > 0 ? rowLateMins + 'p' : '-'}</td>
      `;
    } else {
      summaryCols = `
        <td style="font-weight: 700; color: var(--color-accent);">${rowTotalSlots > 0 ? (Math.round(rowTotalSlots * 100) / 100).toFixed(2).replace(/\.?0+$/, '') : 0} ca</td>
        <td style="font-weight: 700; color: var(--color-primary);">${rowBoardingCount > 0 ? rowBoardingCount + ' buổi' : '-'}</td>
      `;
    }

    bodyHtml += `
      <tr>
        <td class="sticky-col-code text-left"><strong style="color: var(--color-primary);">${emp.employee_code}</strong></td>
        <td class="sticky-col-name text-left"><strong>${emp.full_name}</strong></td>
        ${cellsHtml}
        ${summaryCols}
      </tr>
    `;
  });

  tbody.innerHTML = bodyHtml;
}

window.jumpToDailyDate = function(day) {
  currentWorkDate = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  document.getElementById('input-daily-date').value = currentWorkDate;
  setMode('daily');
};
