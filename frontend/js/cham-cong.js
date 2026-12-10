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
  } else {
    onHourlyInputChange(empId);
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
    tbodyHourly.innerHTML = `<tr><td colspan="19" style="padding: 30px; text-align: center;">Đang nạp dữ liệu chi tiết ca...</td></tr>`;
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
    const errMsg = `<tr><td colspan="20" style="padding: 30px; text-align: center; color: var(--color-danger);">Lỗi nạp dữ liệu: ${res.message}</td></tr>`;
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

// Render bảng Lương Theo Giờ (Ảnh 2)
function renderDailyHourlyTable(employees) {
  const tbody = document.getElementById('daily-tbody-hourly');
  const hasCoNgoc = employees.some(emp => isCoNgoc(emp));
  const thShift = document.getElementById('th-hourly-shift');
  if (thShift) {
    thShift.style.display = hasCoNgoc ? '' : 'none';
  }

  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${hasCoNgoc ? 19 : 18}" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Không có giáo viên lương giờ nào.</td></tr>`;
    return;
  }

  let html = '';
  employees.forEach((emp, index) => {
    const att = emp.attendance || {};
    const sin = att.morning_in ? att.morning_in.substring(0, 5) : '';
    const sout = att.morning_out ? att.morning_out.substring(0, 5) : '';
    const smins = att.morning_minutes || 0;

    const cin = att.afternoon_in ? att.afternoon_in.substring(0, 5) : '';
    const cout = att.afternoon_out ? att.afternoon_out.substring(0, 5) : '';
    const cmins = att.afternoon_minutes || 0;

    const tin = att.evening_in ? att.evening_in.substring(0, 5) : '';
    const tout = att.evening_out ? att.evening_out.substring(0, 5) : '';
    const tmins = att.evening_minutes || 0;

    const totMins = att.total_minutes || 0;
    const actualSlots = (att.actual_slots !== undefined && att.actual_slots !== null && att.actual_slots !== '') ? att.actual_slots : '';
    // Nếu có số ca thực tế do quản lý nhập thì Tổng ca ưu tiên hiển thị theo số ca thực tế, ngược lại lấy theo phút / 90
    const rawActualNum = (actualSlots !== '' && !isNaN(parseFloat(actualSlots))) ? parseFloat(actualSlots) : null;
    const totSlots = (rawActualNum !== null) ? rawActualNum : (att.total_slots || 0);
    const note = att.notes || '';

    const isEntered = Boolean(sin || sout || cin || cout || tin || tout || totMins > 0 || rawActualNum !== null);
    const rowClass = isEntered ? '' : 'row-unentered'; // Hàng chưa nhập tô đỏ y hệt ảnh 2
    const confirmStatus = att.confirmation_status || (isEntered ? 'Đã xác nhận' : 'Chưa nhập');

    const isNgoc = isCoNgoc(emp);
    const isDual = emp.salary_type === 'FIXED' && emp.has_hourly_work == 1;
    const workSym = (att.work_symbol || '').toUpperCase();
    const notesText = (att.notes || '').toUpperCase();
    // DẤU TÍCH CHỌN CA CHỈ DÀNH CHO CÔ NGỌC (khi có ký hiệu ca hoặc ghi chú ca, không tự động tích theo giờ)
    const hasMorning = isNgoc && (workSym.includes('S') || notesText.includes('SÁNG') || notesText.includes('1S'));
    const hasAfternoon = isNgoc && (workSym.includes('C') || notesText.includes('CHIỀU') || notesText.includes('1C'));
    const hasEvening = isNgoc && (workSym.includes('T') || notesText.includes('TỐI') || notesText.includes('1T'));

    html += `
      <tr class="${rowClass}" id="hourly-row-${emp.id}">
        <td><strong>${index + 1}</strong></td>
        <td><strong style="color: var(--color-primary);">${emp.employee_code}</strong></td>
        <td class="text-left">
          <strong>${emp.full_name}</strong>
          ${isDual ? `<div style="margin-top: 2px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
            <span class="badge" style="background: #EEF2FF; color: #3730A3; border: 1px solid #A5B4FC; font-size: 10px; padding: 1px 5px; font-weight: 700;">Lương cứng + Giờ</span>
            <button type="button" onclick="quickFillEveningShift(${emp.id}, '17:30', '19:00', 1)" title="Điền nhanh 1 ca tối 17:30 - 19:00 (90 phút = 1 ca)" style="border: 1px solid #93C5FD; background: #EFF6FF; color: #1D4ED8; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 4px; cursor: pointer;">⚡ 17:30–19:00 (1 ca)</button>
          </div>` : ''}
        </td>
        <td class="text-left" style="font-size: 12px;">${emp.position || '-'}</td>
        <td style="font-size: 12px; font-weight: 500;">${emp.time_frame || (isDual ? '17:30 - 19:00 (1 ca 90p)' : 'Linh động (1 ca)')}</td>

        ${hasCoNgoc ? `
        <!-- 👉 BẤM TÍCH CHỌN CA (CHỈ DÀNH CHO CÔ NGỌC VÌ LÀM THEO CA LỘN XỘN) -->
        <td style="text-align: center; vertical-align: middle;">
          ${isNgoc ? `
            <div class="shift-pills-container">
              <label class="shift-check-pill ${hasMorning ? 'checked-morning' : ''}" id="lbl-s-${emp.id}" title="Ca sáng">
                <input type="checkbox" id="chk-s-${emp.id}" ${hasMorning ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>☀️ Sáng</span>
              </label>
              <label class="shift-check-pill ${hasAfternoon ? 'checked-afternoon' : ''}" id="lbl-c-${emp.id}" title="Ca chiều">
                <input type="checkbox" id="chk-c-${emp.id}" ${hasAfternoon ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>🌤️ Chiều</span>
              </label>
              <label class="shift-check-pill ${hasEvening ? 'checked-evening' : ''}" id="lbl-t-${emp.id}" title="Ca tối">
                <input type="checkbox" id="chk-t-${emp.id}" ${hasEvening ? 'checked' : ''} onchange="onShiftCheckboxChange(${emp.id})">
                <span>🌙 Tối</span>
              </label>
            </div>
          ` : `
            <span style="color: var(--color-text-muted); font-size: 13px;">—</span>
          `}
        </td>
        ` : ''}

        <!-- CA SÁNG -->
        <td><input type="text" class="cell-input-time" id="h-sin-${emp.id}" value="${sin}" placeholder="07:30" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td><input type="text" class="cell-input-time" id="h-sout-${emp.id}" value="${sout}" placeholder="11:30" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td id="txt-smins-${emp.id}" style="font-weight: 600;">${smins > 0 ? smins : '-'}</td>

        <!-- CA CHIỀU -->
        <td><input type="text" class="cell-input-time" id="h-cin-${emp.id}" value="${cin}" placeholder="13:30" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td><input type="text" class="cell-input-time" id="h-cout-${emp.id}" value="${cout}" placeholder="17:00" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td id="txt-cmins-${emp.id}" style="font-weight: 600;">${cmins > 0 ? cmins : '-'}</td>

        <!-- CA TỐI / ĐÊM (24 GIỜ) -->
        <td><input type="text" class="cell-input-time" id="h-tin-${emp.id}" value="${tin}" placeholder="${isDual ? '17:30' : '18:00'}" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td><input type="text" class="cell-input-time" id="h-tout-${emp.id}" value="${tout}" placeholder="${isDual ? '19:00' : '22:00'}" maxlength="5" onblur="onTimeBlur(this, ${emp.id}, 'hourly')" onchange="onHourlyInputChange(${emp.id})"></td>
        <td id="txt-tmins-${emp.id}" style="font-weight: 600;">${tmins > 0 ? tmins : '-'}</td>

        <!-- TỔNG PHÚT & TỔNG CA -->
        <td id="txt-totmins-${emp.id}" style="font-weight: 700; color: var(--color-secondary);">${totMins > 0 ? totMins : '-'}</td>
        <td id="txt-totslots-${emp.id}" style="font-weight: 700; color: var(--color-primary);">${(totSlots !== '' && totSlots > 0) ? parseFloat(totSlots).toFixed(2).replace(/\.?0+$/, '') : '-'}</td>

        <!-- BÁN TRÚ (BT) -->
        <td>
          <select class="cell-select" id="h-bt-${emp.id}" onchange="onHourlyInputChange(${emp.id})" style="font-weight: 600;">
            <option value="0" ${att.has_boarding != 1 ? 'selected' : ''}>Không</option>
            <option value="1" ${att.has_boarding == 1 ? 'selected' : ''}>Có (BT)</option>
          </select>
        </td>

        <td id="txt-hconfirm-${emp.id}">
          <span class="${isEntered ? 'badge-excel-confirmed' : 'badge-excel-unentered'}">${confirmStatus}</span>
        </td>

        <!-- GHI CHÚ -->
        <td>
          <input type="text" class="form-control" id="h-note-${emp.id}" value="${note}" 
                 placeholder="Ghi chú ca..." style="padding: 4px 8px; font-size: 11.5px;" onchange="saveSingleDailyHourly(${emp.id})">
        </td>

        <!-- 👉 SỐ CA THỰC TẾ (CHỈ TÍNH LƯƠNG KHI NGƯỜI QUẢN LÝ XÁC NHẬN VÀO ĐÂY) -->
        <td style="background: #ECFEFF !important;">
          <input type="text" class="cell-input-number" id="h-actslots-${emp.id}" 
                 value="${(actualSlots !== '' && actualSlots !== null) ? parseFloat(actualSlots).toFixed(2).replace(/\.?0+$/, '') : ''}" 
                 placeholder="0.0" title="Nhập số ca thực tế (ví dụ: 1, 0.67, 1.5)" 
                 oninput="onActualSlotsInput(${emp.id})"
                 onchange="saveSingleDailyHourly(${emp.id})">
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

// Điền nhanh ca tối chuẩn (VD: 17:30 - 19:00 = 90 phút = 1 ca)
window.quickFillEveningShift = function(empId, tIn = '17:30', tOut = '19:00', slots = 1) {
  const inEl = document.getElementById(`h-tin-${empId}`);
  const outEl = document.getElementById(`h-tout-${empId}`);
  const actEl = document.getElementById(`h-actslots-${empId}`);
  if (inEl) inEl.value = tIn;
  if (outEl) outEl.value = tOut;
  if (actEl) actEl.value = String(slots);
  onHourlyInputChange(empId);
};

// Cập nhật ngay Tổng ca khi gõ vào Số ca thực tế
window.onActualSlotsInput = function(empId) {
  const actInput = document.getElementById(`h-actslots-${empId}`);
  const totSlotsEl = document.getElementById(`txt-totslots-${empId}`);
  if (!actInput || !totSlotsEl) return;

  const rawVal = String(actInput.value || '').trim().replace(',', '.');
  const row = document.getElementById(`hourly-row-${empId}`);
  const confirmEl = document.getElementById(`txt-hconfirm-${empId}`);

  if (rawVal !== '' && !isNaN(parseFloat(rawVal))) {
    const num = parseFloat(rawVal);
    totSlotsEl.textContent = num.toFixed(2).replace(/\.?0+$/, '');
    if (row) row.classList.remove('row-unentered');
    if (confirmEl) confirmEl.innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
  } else {
    // Nếu xóa trống thì quay về tính theo phút / 90
    const rawTotMins = parseInt(document.getElementById(`txt-totmins-${empId}`)?.textContent) || 0;
    const calcSlots = rawTotMins > 0 ? Math.round((rawTotMins / 90.0) * 100) / 100 : 0;
    totSlotsEl.textContent = calcSlots > 0 ? calcSlots.toFixed(2).replace(/\.?0+$/, '') : '-';
    const hasBt = document.getElementById(`h-bt-${empId}`)?.value === '1';
    if (rawTotMins <= 0 && !hasBt) {
      if (row) row.classList.add('row-unentered');
      if (confirmEl) confirmEl.innerHTML = `<span class="badge-excel-unentered">Chưa nhập</span>`;
    }
  }
};

// Tự động tính toán khi nhập các ca sáng/chiều/tối
window.onHourlyInputChange = function(empId) {
  const calcMins = (inId, outId) => {
    const rawIn = document.getElementById(inId)?.value;
    const rawOut = document.getElementById(outId)?.value;
    const tin = normalizeTime24(rawIn);
    const tout = normalizeTime24(rawOut);
    if (!tin || !tout) return 0;
    const [hIn, mIn] = tin.split(':').map(Number);
    const [hOut, mOut] = tout.split(':').map(Number);
    let diff = (hOut * 60 + mOut) - (hIn * 60 + mIn);
    if (diff < 0) diff += 1440; // Hỗ trợ ca làm đêm qua 24h
    return Math.max(0, diff);
  };

  const smins = calcMins(`h-sin-${empId}`, `h-sout-${empId}`);
  const cmins = calcMins(`h-cin-${empId}`, `h-cout-${empId}`);
  const tmins = calcMins(`h-tin-${empId}`, `h-tout-${empId}`);

  document.getElementById(`txt-smins-${empId}`).textContent = smins > 0 ? smins : '-';
  document.getElementById(`txt-cmins-${empId}`).textContent = cmins > 0 ? cmins : '-';
  document.getElementById(`txt-tmins-${empId}`).textContent = tmins > 0 ? tmins : '-';

  // KHÔNG tự động tích checkbox khi nhập giờ ra vô (dấu tích chỉ dành riêng cho Cô Ngọc khi bấm tích thủ công)

  const totMins = smins + cmins + tmins;
  document.getElementById(`txt-totmins-${empId}`).textContent = totMins > 0 ? totMins : '-';

  // Quy đổi số ca: 90 phút = 1 ca
  const calcSlots = totMins > 0 ? Math.round((totMins / 90.0) * 100) / 100 : 0;
  
  // Nếu đã có Số ca thực tế thì Tổng ca ưu tiên lấy Số ca thực tế
  const actVal = String(document.getElementById(`h-actslots-${empId}`)?.value || '').trim().replace(',', '.');
  if (actVal !== '' && !isNaN(parseFloat(actVal))) {
    document.getElementById(`txt-totslots-${empId}`).textContent = parseFloat(actVal).toFixed(2).replace(/\.?0+$/, '');
  } else {
    document.getElementById(`txt-totslots-${empId}`).textContent = calcSlots > 0 ? calcSlots.toFixed(2).replace(/\.?0+$/, '') : '-';
  }

  const row = document.getElementById(`hourly-row-${empId}`);
  const actInput = document.getElementById(`h-actslots-${empId}`);

  const hasBt = document.getElementById(`h-bt-${empId}`)?.value === '1';

  if (totMins > 0 || hasBt || (actVal !== '' && !isNaN(parseFloat(actVal)))) {
    row.classList.remove('row-unentered');
    document.getElementById(`txt-hconfirm-${empId}`).innerHTML = `<span class="badge-excel-confirmed">Đã xác nhận</span>`;
  } else {
    row.classList.add('row-unentered');
    document.getElementById(`txt-hconfirm-${empId}`).innerHTML = `<span class="badge-excel-unentered">Chưa nhập</span>`;
  }

  saveSingleDailyHourly(empId);
};

// 👉 XỬ LÝ KHI BẤM TÍCH VÀO Ô CA SÁNG / CHIỀU / TỐI (TÍNH TIỀN TỰ ĐỘNG)
window.onShiftCheckboxChange = function(empId) {
  const chkS = document.getElementById(`chk-s-${empId}`);
  const chkC = document.getElementById(`chk-c-${empId}`);
  const chkT = document.getElementById(`chk-t-${empId}`);
  const lblS = document.getElementById(`lbl-s-${empId}`);
  const lblC = document.getElementById(`lbl-c-${empId}`);
  const lblT = document.getElementById(`lbl-t-${empId}`);

  const inSin = document.getElementById(`h-sin-${empId}`);
  const inSout = document.getElementById(`h-sout-${empId}`);
  const inCin = document.getElementById(`h-cin-${empId}`);
  const inCout = document.getElementById(`h-cout-${empId}`);
  const inTin = document.getElementById(`h-tin-${empId}`);
  const inTout = document.getElementById(`h-tout-${empId}`);
  const actInput = document.getElementById(`h-actslots-${empId}`);
  const noteInput = document.getElementById(`h-note-${empId}`);

  const isS = Boolean(chkS && chkS.checked);
  const isC = Boolean(chkC && chkC.checked);
  const isT = Boolean(chkT && chkT.checked);

  if (lblS) lblS.classList.toggle('checked-morning', isS);
  if (lblC) lblC.classList.toggle('checked-afternoon', isC);
  if (lblT) lblT.classList.toggle('checked-evening', isT);

  // Tự động điền hoặc xóa giờ vào ra chuẩn
  if (isS) {
    if (inSin && !inSin.value) inSin.value = '08:00';
    if (inSout && !inSout.value) inSout.value = '09:30';
  } else {
    if (inSin) inSin.value = '';
    if (inSout) inSout.value = '';
  }

  if (isC) {
    if (inCin && !inCin.value) inCin.value = '14:00';
    if (inCout && !inCout.value) inCout.value = '15:30';
  } else {
    if (inCin) inCin.value = '';
    if (inCout) inCout.value = '';
  }

  if (isT) {
    if (inTin && !inTin.value) inTin.value = '17:30';
    if (inTout && !inTout.value) inTout.value = '19:00';
  } else {
    if (inTin) inTin.value = '';
    if (inTout) inTout.value = '';
  }

  // Tạo ký hiệu ca: 1S, 1C, 1T, 1S+1T...
  const parts = [];
  let slots = 0;
  if (isS) { parts.push('1S'); slots++; }
  if (isC) { parts.push('1C'); slots++; }
  if (isT) { parts.push('1T'); slots++; }

  const sym = parts.join('+');
  if (actInput) actInput.value = slots > 0 ? slots : '';
  if (noteInput) {
    if (sym) {
      noteInput.value = sym;
    } else if (/^[0-9.]+\s*[SCTsct]/.test(noteInput.value)) {
      noteInput.value = '';
    }
  }

  onHourlyInputChange(empId);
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

// Lưu 1 dòng lương giờ
async function saveSingleDailyHourly(empId) {
  const sin = normalizeTime24(document.getElementById(`h-sin-${empId}`).value);
  const sout = normalizeTime24(document.getElementById(`h-sout-${empId}`).value);
  const cin = normalizeTime24(document.getElementById(`h-cin-${empId}`).value);
  const cout = normalizeTime24(document.getElementById(`h-cout-${empId}`).value);
  const tin = normalizeTime24(document.getElementById(`h-tin-${empId}`).value);
  const tout = normalizeTime24(document.getElementById(`h-tout-${empId}`).value);
  const hasBt = parseInt(document.getElementById(`h-bt-${empId}`)?.value || '0');
  const note = document.getElementById(`h-note-${empId}`).value.trim();
  const actVal = String(document.getElementById(`h-actslots-${empId}`)?.value || '').trim().replace(',', '.');
  const actSlots = (actVal !== '' && actVal !== null && !isNaN(parseFloat(actVal))) ? parseFloat(actVal) : null;
  onActualSlotsInput(empId);

  const chkS = document.getElementById(`chk-s-${empId}`);
  const chkC = document.getElementById(`chk-c-${empId}`);
  const chkT = document.getElementById(`chk-t-${empId}`);
  const isS = Boolean(chkS && chkS.checked);
  const isC = Boolean(chkC && chkC.checked);
  const isT = Boolean(chkT && chkT.checked);
  const parts = [];
  if (isS) parts.push('1S');
  if (isC) parts.push('1C');
  if (isT) parts.push('1T');
  const calcSym = parts.join('+');
  const symToSave = (/^[0-9.]+\s*[SCTsct]/.test(note)) ? note : (calcSym || null);

  const payload = {
    employee_id: empId,
    work_date: currentWorkDate,
    attendance_mode: 'HOURLY',
    morning_in: sin || null,
    morning_out: sout || null,
    afternoon_in: cin || null,
    afternoon_out: cout || null,
    evening_in: tin || null,
    evening_out: tout || null,
    has_boarding: hasBt,
    work_symbol: symToSave,
    notes: note,
    actual_slots: actSlots
  };

  const res = await api.post('attendance.php', payload);
  if (res.status === 'success') {
    utils.showToast(`Đã lưu ca dạy ngày ${currentWorkDate}`, 'success');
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
      const sin = normalizeTime24(document.getElementById(`h-sin-${emp.id}`)?.value);
      const sout = normalizeTime24(document.getElementById(`h-sout-${emp.id}`)?.value);
      const cin = normalizeTime24(document.getElementById(`h-cin-${emp.id}`)?.value);
      const cout = normalizeTime24(document.getElementById(`h-cout-${emp.id}`)?.value);
      const tin = normalizeTime24(document.getElementById(`h-tin-${emp.id}`)?.value);
      const tout = normalizeTime24(document.getElementById(`h-tout-${emp.id}`)?.value);
      const hasBt = parseInt(document.getElementById(`h-bt-${emp.id}`)?.value || '0');
      const note = document.getElementById(`h-note-${emp.id}`)?.value.trim();
      const actVal = String(document.getElementById(`h-actslots-${emp.id}`)?.value || '').trim().replace(',', '.');
      const actSlots = (actVal !== '' && actVal !== null && !isNaN(parseFloat(actVal))) ? parseFloat(actVal) : null;

      const chkS = document.getElementById(`chk-s-${emp.id}`);
      const chkC = document.getElementById(`chk-c-${emp.id}`);
      const chkT = document.getElementById(`chk-t-${emp.id}`);
      const isS = Boolean(chkS && chkS.checked);
      const isC = Boolean(chkC && chkC.checked);
      const isT = Boolean(chkT && chkT.checked);
      const parts = [];
      if (isS) parts.push('1S');
      if (isC) parts.push('1C');
      if (isT) parts.push('1T');
      const calcSym = parts.join('+');
      const symToSave = (/^[0-9.]+\s*[SCTsct]/.test(note)) ? note : (calcSym || null);

      batch.push({
        employee_id: emp.id,
        work_date: currentWorkDate,
        attendance_mode: 'HOURLY',
        morning_in: sin || null,
        morning_out: sout || null,
        afternoon_in: cin || null,
        afternoon_out: cout || null,
        evening_in: tin || null,
        evening_out: tout || null,
        has_boarding: hasBt,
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
          const hasBt = parseInt(att.has_boarding || 0) === 1;
          const rawSym = (att.work_symbol && att.work_symbol !== '-' && att.work_symbol !== '0') ? att.work_symbol : '';
          if (rawSym) {
            cellText = rawSym;
            cellClass = 'cell-tc';
          } else if (slots > 0 && hasBt) {
            cellText = `${slotsFormatted}+BT`;
            cellClass = 'cell-tc';
          } else if (slots > 0) {
            cellText = `${slotsFormatted}`;
            cellClass = 'cell-x';
          } else if (hasBt) {
            cellText = 'BT';
            cellClass = 'cell-tc';
          }
          rowTotalSlots += slots;
          if (hasBt) rowBoardingCount++;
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
