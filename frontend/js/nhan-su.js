/**
 * LOGIC TRANG QUẢN LÝ HỒ SƠ GIÁO VIÊN
 */

let currentBranchId = 1;
let currentSalaryTypeFilter = '';
let allEmployees = [];
let probEndDateManuallyEdited = false;

function addOneMonthStr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return '';
  const parts = dateStr.split('-').map(Number);
  let y = parts[0];
  let m = parts[1] + 1;
  const d = parts[2];
  if (m > 12) { m = 1; y += 1; }
  const maxDay = new Date(y, m, 0).getDate();
  const clampedD = Math.min(d, maxDay);
  return `${y}-${String(m).padStart(2, '0')}-${String(clampedD).padStart(2, '0')}`;
}

function addOneDayStr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getActiveProbEndDateInput() {
  const type = document.getElementById('emp-form-salary-type')?.value || 'FIXED';
  return document.getElementById(type === 'HOURLY' ? 'emp-form-probation-end-date' : 'emp-form-fixed-probation-end-date');
}

function syncBothProbEndDateInputs(val) {
  const elH = document.getElementById('emp-form-probation-end-date');
  const elF = document.getElementById('emp-form-fixed-probation-end-date');
  if (elH) elH.value = val || '';
  if (elF) elF.value = val || '';
}

window.onEmpStartDateChange = function() {
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  if (startDate && !probEndDateManuallyEdited) {
    const autoEnd = addOneMonthStr(startDate);
    // Chỉ tự điền vào ô nếu đã có lương thử việc/chính thức khác nhau hoặc người dùng chọn ngày vào làm mới
    const type = document.getElementById('emp-form-salary-type')?.value || 'FIXED';
    const hasProb = type === 'HOURLY'
      ? (parseFloat(document.getElementById('emp-form-probation-hourly-rate')?.value || '0') > 0 || parseFloat(document.getElementById('emp-form-probation-boarding-rate')?.value || '0') > 0)
      : (parseFloat(document.getElementById('emp-form-probation-salary')?.value || '0') > 0);
    if (hasProb) {
      syncBothProbEndDateInputs(autoEnd);
    }
  }
  updateEmpProbationPreview();
};

window.onEmpProbationEndDateManualChange = function(sourceType) {
  const srcEl = document.getElementById(sourceType === 'HOURLY' ? 'emp-form-probation-end-date' : 'emp-form-fixed-probation-end-date');
  const val = srcEl?.value || '';
  probEndDateManuallyEdited = Boolean(val);
  syncBothProbEndDateInputs(val);
  updateEmpProbationPreview();
};

window.onEmployeeProbationInputChange = function() {
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  const type = document.getElementById('emp-form-salary-type')?.value || 'FIXED';

  if (type === 'HOURLY') {
    const pHR = parseFloat(document.getElementById('emp-form-probation-hourly-rate')?.value || '0') || 0;
    const oHR = parseFloat(document.getElementById('emp-form-official-hourly-rate')?.value || '0') || 0;
    const pBR = parseFloat(document.getElementById('emp-form-probation-boarding-rate')?.value || '0') || 0;
    const oBR = parseFloat(document.getElementById('emp-form-official-boarding-rate')?.value || '0') || 0;
    const hasDiff = (pHR > 0 && oHR > 0 && Math.abs(pHR - oHR) > 0.01)
                 || (pBR > 0 && oBR > 0 && Math.abs(pBR - oBR) > 0.01);
    if (hasDiff && startDate && !probEndDateManuallyEdited) {
      syncBothProbEndDateInputs(addOneMonthStr(startDate));
    }
  } else {
    const pSal = parseFloat(document.getElementById('emp-form-probation-salary')?.value || '0') || 0;
    const oSal = parseFloat(document.getElementById('emp-form-official-salary')?.value || '0') || 0;
    const baseEl = document.getElementById('emp-form-base-salary');
    if (oSal > 0 && baseEl && (!baseEl.value || parseFloat(baseEl.value) === 0)) {
      baseEl.value = oSal;
      calcEmpDailyRateLive();
    }
    const hasDiff = pSal > 0 && oSal > 0 && Math.abs(pSal - oSal) > 0.01;
    if (hasDiff && startDate && !probEndDateManuallyEdited) {
      syncBothProbEndDateInputs(addOneMonthStr(startDate));
    }
  }
  updateEmpProbationPreview();
};

function updateEmpProbationPreview() {
  const type = document.getElementById('emp-form-salary-type')?.value || 'FIXED';
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  const probEnd = (getActiveProbEndDateInput()?.value || '') || (startDate ? addOneMonthStr(startDate) : '');

  const fixedBox = document.getElementById('emp-fixed-probation-preview');
  const hourlyBox = document.getElementById('emp-hourly-probation-preview');

  if (type === 'HOURLY') {
    if (fixedBox) fixedBox.style.display = 'none';
    if (!hourlyBox) return;
    const pHR = parseFloat(document.getElementById('emp-form-probation-hourly-rate')?.value || '0') || 0;
    const oHR = parseFloat(document.getElementById('emp-form-official-hourly-rate')?.value || '0') || 0;
    const pBR = parseFloat(document.getElementById('emp-form-probation-boarding-rate')?.value || '0') || 0;
    const oBR = parseFloat(document.getElementById('emp-form-official-boarding-rate')?.value || '0') || 0;
    const hasDiff = (pHR > 0 && oHR > 0 && Math.abs(pHR - oHR) > 0.01)
                 || (pBR > 0 && oBR > 0 && Math.abs(pBR - oBR) > 0.01);

    if (hasDiff && probEnd) {
      const offStart = addOneDayStr(probEnd);
      const [ey, em] = probEnd.split('-').map(Number);
      const lastDayM = new Date(ey, em, 0).getDate();
      const monthEndStr = `${ey}-${String(em).padStart(2, '0')}-${String(lastDayM).padStart(2, '0')}`;
      const probPeriodStart = (startDate && startDate > `${ey}-${String(em).padStart(2, '0')}-01` && startDate <= probEnd)
        ? utils.formatDate(startDate)
        : `01/${String(em).padStart(2, '0')}/${ey}`;
      const pBtTxt = pBR > 0 ? ` + BT ${utils.formatCurrency(pBR)}/buổi` : '';
      const oBtTxt = oBR > 0 ? ` + BT ${utils.formatCurrency(oBR)}/buổi` : '';
      hourlyBox.style.display = 'block';
      hourlyBox.innerHTML = `
        <strong>✨ Tự động tách 2 bảng lương Tháng ${em}/${ey}:</strong><br>
        • <strong>Bảng 1 (Thử việc ${probPeriodStart} → ${utils.formatDate(probEnd)}):</strong> ${utils.formatCurrency(pHR)}/ca${pBtTxt}<br>
        • <strong>Bảng 2 (Chính thức ${utils.formatDate(offStart)} → ${utils.formatDate(monthEndStr)}):</strong> ${utils.formatCurrency(oHR)}/ca${oBtTxt}
      `;
    } else if (hasDiff && !startDate) {
      hourlyBox.style.display = 'block';
      hourlyBox.innerHTML = `💡 Hãy chọn <strong>Ngày vào làm</strong> ở mục 1 — hệ thống sẽ tự tính ngày kết thúc thử việc (+1 tháng) và tự chia 2 bảng lương.`;
    } else {
      hourlyBox.style.display = 'none';
    }
  } else {
    if (hourlyBox) hourlyBox.style.display = 'none';
    if (!fixedBox) return;
    const pSal = parseFloat(document.getElementById('emp-form-probation-salary')?.value || '0') || 0;
    const oSal = parseFloat(document.getElementById('emp-form-official-salary')?.value || '0') || 0;
    const hasDiff = pSal > 0 && oSal > 0 && Math.abs(pSal - oSal) > 0.01;

    if (hasDiff && probEnd) {
      const offStart = addOneDayStr(probEnd);
      const [ey, em] = probEnd.split('-').map(Number);
      const lastDayM = new Date(ey, em, 0).getDate();
      const monthEndStr = `${ey}-${String(em).padStart(2, '0')}-${String(lastDayM).padStart(2, '0')}`;
      const probPeriodStart = (startDate && startDate > `${ey}-${String(em).padStart(2, '0')}-01` && startDate <= probEnd)
        ? utils.formatDate(startDate)
        : `01/${String(em).padStart(2, '0')}/${ey}`;
      fixedBox.style.display = 'block';
      fixedBox.innerHTML = `
        <strong>✨ Tự động tách 2 bảng lương Tháng ${em}/${ey}:</strong><br>
        • <strong>Bảng 1 (Thử việc ${probPeriodStart} → ${utils.formatDate(probEnd)}):</strong> mức ${utils.formatCurrency(pSal)}/tháng<br>
        • <strong>Bảng 2 (Chính thức ${utils.formatDate(offStart)} → ${utils.formatDate(monthEndStr)}):</strong> mức ${utils.formatCurrency(oSal)}/tháng
      `;
    } else if (hasDiff && !startDate) {
      fixedBox.style.display = 'block';
      fixedBox.innerHTML = `💡 Hãy chọn <strong>Ngày vào làm</strong> ở mục 1 — hệ thống sẽ tự tính ngày kết thúc thử việc (+1 tháng) và tự chia 2 bảng lương.`;
    } else {
      fixedBox.style.display = 'none';
    }
  }
}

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

document.addEventListener('DOMContentLoaded', async () => {
  await auth.checkSession();
  utils.initIcons();

  currentBranchId = utils.getCurrentBranchId();
  const branchSelect = document.getElementById('sidebar-branch-select');
  if (branchSelect) {
    branchSelect.value = currentBranchId;
    branchSelect.addEventListener('change', (e) => {
      currentBranchId = parseInt(e.target.value);
      utils.setCurrentBranchId(currentBranchId);
      loadEmployees();
    });
  }

  // Bộ lọc loại lương
  document.getElementById('filter-all')?.addEventListener('click', () => setFilter(''));
  document.getElementById('filter-fixed')?.addEventListener('click', () => setFilter('FIXED'));
  document.getElementById('filter-hourly')?.addEventListener('click', () => setFilter('HOURLY'));

  // Tìm kiếm
  document.getElementById('input-search')?.addEventListener('input', (e) => {
    filterAndRender(e.target.value.toLowerCase().trim());
  });

  // Nút Xuất Excel Danh Sách Giáo Viên
  document.getElementById('btn-export-emp-excel')?.addEventListener('click', () => {
    const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
    excelExporter.exportEmployees(currentBranchId, branchName, allEmployees);
  });

  // Modal Thêm mới
  document.getElementById('btn-add-employee')?.addEventListener('click', openAddModal);
  document.getElementById('btn-save-employee')?.addEventListener('click', saveEmployee);

  // Thay đổi Loại lương trong Form -> ẩn/hiện trường lương
  document.getElementById('emp-form-salary-type')?.addEventListener('change', (e) => {
    toggleSalaryFields(e.target.value);
  });

  // Bật/tắt cấp tài khoản đăng nhập
  document.getElementById('emp-form-has-account')?.addEventListener('change', (e) => {
    toggleAccountFields(e.target.checked);
  });

  // Tự động gợi ý username khi gõ mã nhân viên lúc thêm mới
  document.getElementById('emp-form-code')?.addEventListener('input', (e) => {
    const id = document.getElementById('emp-form-id').value;
    const accUserInput = document.getElementById('emp-acc-username');
    if (!id && accUserInput) {
      accUserInput.value = e.target.value.toLowerCase().trim();
    }
  });

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());
  document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
    document.querySelector('.app-sidebar')?.classList.toggle('show');
  });

  await loadEmployees();
});

function setFilter(type) {
  currentSalaryTypeFilter = type;
  document.querySelectorAll('.tab-pill').forEach(btn => btn.classList.remove('active'));
  if (!type) document.getElementById('filter-all')?.classList.add('active');
  if (type === 'FIXED') document.getElementById('filter-fixed')?.classList.add('active');
  if (type === 'HOURLY') document.getElementById('filter-hourly')?.classList.add('active');
  filterAndRender();
}

async function loadEmployees() {
  const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  document.getElementById('page-branch-title').textContent = `Hồ Sơ Giáo Viên — ${branchName}`;

  const tbody = document.getElementById('employee-tbody');
  tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 40px; color: var(--color-text-secondary);">Đang nạp dữ liệu...</td></tr>`;

  const res = await api.get('employees.php', { branch_id: currentBranchId });
  if (res.status === 'success' && res.data) {
    allEmployees = res.data;
    filterAndRender();
  } else {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 40px; color: var(--color-danger);">Lỗi: ${res.message}</td></tr>`;
  }
}

function filterAndRender(searchTerm = '') {
  let list = allEmployees;
  if (currentSalaryTypeFilter) {
    if (currentSalaryTypeFilter === 'HOURLY') {
      list = list.filter(e => e.salary_type === 'HOURLY' || e.has_hourly_work == 1);
    } else {
      list = list.filter(e => e.salary_type === currentSalaryTypeFilter);
    }
  }
  if (searchTerm) {
    list = list.filter(e => 
      e.full_name.toLowerCase().includes(searchTerm) || 
      e.employee_code.toLowerCase().includes(searchTerm) ||
      (e.phone && e.phone.includes(searchTerm))
    );
  }

  const tbody = document.getElementById('employee-tbody');
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Không tìm thấy giáo viên nào phù hợp.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((emp, index) => {
    const isFixed = emp.salary_type === 'FIXED';
    const isDual = isFixed && emp.has_hourly_work == 1;
    const bBaseSal = !isFixed ? parseFloat(emp.boarding_base_salary || 0) : 0;
    const bFlatRate = !isFixed ? parseFloat(emp.boarding_allowance || 0) : 0;
    const hasExtShifts = !isFixed && (emp.has_extended_shifts == 1 || bBaseSal > 0 || bFlatRate > 0);
    const typeBadge = isDual
      ? `<span class="badge" style="background: #EEF2FF; color: #3730A3; border: 1px solid #A5B4FC; font-weight: 700;">Lương cứng + Giờ</span>`
      : (isFixed 
          ? `<span class="badge badge-success">Lương cứng</span>` 
          : `<div style="display:flex; flex-direction:column; gap:3px; align-items:flex-start;">
               <span class="badge badge-warning">Lương theo giờ</span>
               ${hasExtShifts ? `<span class="badge" style="background:#ECFDF5; color:#065F46; border:1px solid #6EE7B7; font-size:10.5px; font-weight:700;">🔄 Mở rộng ca${(bBaseSal > 0 || bFlatRate > 0) ? ' + BT' : ''}</span>` : ''}
             </div>`);
    
    const nowRef = new Date();
    const curM = nowRef.getMonth() + 1;
    const curY = nowRef.getFullYear();
    const stdMode = utils.inferStdDaysMode(emp);
    const stdDays = isFixed ? utils.calcStandardWorkDays(emp, curM, curY, 26) : 0;
    const baseSal = isFixed ? parseFloat(emp.base_salary || 0) : 0;
    const dailyRate = (isFixed && stdDays > 0) ? Math.round(baseSal / stdDays) : 0;

    let salaryDisplay = isFixed 
      ? `<strong>${utils.formatCurrency(emp.base_salary)}</strong>` 
      : `<strong>${utils.formatCurrency(emp.hourly_rate)}</strong>/ca`;

    if (isDual) {
      const hRate = parseFloat(emp.hourly_rate || 150000);
      salaryDisplay += `
        <div style="margin-top: 3px;">
          <span style="background: #EEF2FF; color: #3730A3; font-size: 10.5px; padding: 1px 5px; border-radius: 3px; font-weight: 600; border: 1px solid #C7D2FE;">
            + Giờ: ${utils.formatCurrency(hRate)}/ca (90p)
          </span>
        </div>
      `;
    }

    if (!isFixed) {
      const bRate = parseFloat(emp.boarding_allowance || 0);
      const mRate = parseFloat(emp.morning_rate || 0);
      const eRate = parseFloat(emp.evening_rate || 0);
      if (mRate > 0 && eRate > 0 && Math.abs(mRate - eRate) > 1) {
        salaryDisplay += `
          <div style="margin-top: 3px;">
            <span style="background: #EFF6FF; color: #1D4ED8; font-size: 10px; padding: 1px 5px; border-radius: 3px; font-weight: 600; border: 1px solid #BFDBFE;">
              ☀️ ${Math.round(mRate / 1000)}k | 🌙 ${Math.round(eRate / 1000)}k
            </span>
          </div>
        `;
      }
      if (bBaseSal > 0) {
        const bStdDays = utils.calcStandardWorkDays(emp, curM, curY, 26);
        const bDaily = bStdDays > 0 ? Math.round(bBaseSal / bStdDays) : 0;
        salaryDisplay += `
          <div style="margin-top: 3px;">
            <span style="background: #ECFDF5; color: #065F46; font-size: 10.5px; padding: 1px 5px; border-radius: 3px; font-weight: 700; border: 1px solid #6EE7B7;" title="Lương chuẩn Bán trú ${utils.formatCurrency(bBaseSal)} ÷ ${bStdDays} ngày chuẩn T${curM} = ${utils.formatCurrency(bDaily)}/ngày">
              🍱 BT chuẩn: ${utils.formatCurrency(bBaseSal)}/th (${Math.round(bDaily / 1000)}k/ng)
            </span>
          </div>
        `;
      } else if (bRate > 0) {
        salaryDisplay += `
          <div style="margin-top: 3px;">
            <span style="background: #ECFDF5; color: #065F46; font-size: 10.5px; padding: 1px 5px; border-radius: 3px; font-weight: 700; border: 1px solid #6EE7B7;">
              🍱 Bán trú: ${utils.formatCurrency(bRate)}/buổi
            </span>
          </div>
        `;
      }
    }

    const effProbEnd = emp.probation_end_date || (emp.start_date ? addOneMonthStr(emp.start_date) : '');
    const effOffStart = effProbEnd ? addOneDayStr(effProbEnd) : '';

    if (isFixed && parseFloat(emp.probation_salary || 0) > 0) {
      salaryDisplay += `
        <div style="margin-top: 3px; display: flex; flex-direction: column; gap: 2px;">
          <span style="background: #FEF3C7; color: #92400E; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #FCD34D;">
            ⏳ TV: ${utils.formatCurrency(emp.probation_salary)}${effProbEnd ? ' (đến ' + utils.formatDate(effProbEnd) + ')' : ''}
          </span>
          <span style="background: #ECFDF5; color: #065F46; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #A7F3D0;">
            ✓ CT: ${utils.formatCurrency(emp.official_salary || emp.base_salary)}${effOffStart ? ' (từ ' + utils.formatDate(effOffStart) + ')' : ''}
          </span>
        </div>
      `;
    } else if (!isFixed && (parseFloat(emp.probation_hourly_rate || 0) > 0 || parseFloat(emp.official_boarding_rate || 0) > 0)) {
      const pHR = parseFloat(emp.probation_hourly_rate || emp.hourly_rate || 0);
      const oHR = parseFloat(emp.official_hourly_rate || emp.hourly_rate || 0);
      const pBR = parseFloat(emp.probation_boarding_rate || 0);
      const oBR = parseFloat(emp.official_boarding_rate || 0);
      if (pHR !== oHR || pBR !== oBR) {
        salaryDisplay += `
          <div style="margin-top: 3px; display: flex; flex-direction: column; gap: 2px;">
            <span style="background: #FEF3C7; color: #92400E; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #FCD34D;">
              ⏳ TV: ${utils.formatCurrency(pHR)}/ca${pBR > 0 ? ' • BT ' + Math.round(pBR / 1000) + 'k' : ''}${effProbEnd ? ' (đến ' + utils.formatDate(effProbEnd) + ')' : ''}
            </span>
            <span style="background: #ECFDF5; color: #065F46; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #A7F3D0;">
              ✓ CT: ${utils.formatCurrency(oHR)}/ca${oBR > 0 ? ' • BT ' + Math.round(oBR / 1000) + 'k' : ''}${effOffStart ? ' (từ ' + utils.formatDate(effOffStart) + ')' : ''}
            </span>
          </div>
        `;
      }
    }

    const stdModeShort = stdMode === 'FIXED'
      ? 'Cố định'
      : (stdMode === 'AUTO_OFF_SAT_SUN' ? `Tự động T${curM} (T2-T6)` : (stdMode === 'AUTO_HALF_SAT' ? `Tự động T${curM} (Nửa T7)` : `Tự động T${curM} (Nghỉ CN)`));
    const stdDaysDisplay = isFixed 
      ? `<div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
           <span class="badge badge-info" style="font-weight: 600;">${stdDays} ngày</span>
           <span style="font-size: 10.5px; color: var(--color-text-secondary);">${stdModeShort}</span>
         </div>` 
      : `-`;

    const dailyDisplay = isFixed 
      ? `<strong style="color: var(--color-primary);">${utils.formatCurrency(dailyRate)}</strong>` 
      : `-`;

    const travelDisplay = emp.travel_allowance > 0 
      ? `<span style="font-weight: 600; color: #047857;">${utils.formatCurrency(emp.travel_allowance)}</span>` 
      : `<span style="color: #9CA3AF;">-</span>`;

    const lunchDisplay = isFixed 
      ? (emp.has_lunch_allowance == 1 
          ? `<span class="badge badge-success" title="Được hưởng 25.000đ/ngày đi làm">Có (25k)</span>` 
          : `<span class="badge badge-danger" style="background:#FFE4E6; color:#BE123C; border:1px solid #FECDD3;" title="Không hưởng phụ cấp cơm">Không</span>`)
      : `<span style="color: #9CA3AF;">-</span>`;

    const accountBadge = emp.has_account == 1
      ? `<div style="margin-top: 3px;"><span class="badge" style="background: #EFF6FF; color: #1D4ED8; border: 1px solid #BFDBFE; font-size: 11px; padding: 2px 6px;" title="Tài khoản đăng nhập: ${emp.user_username} (${emp.user_role})"><i data-lucide="shield-check" style="width: 11px; height: 11px; display: inline-block; vertical-align: middle; margin-right: 3px;"></i>${emp.user_username}</span></div>`
      : `<div style="margin-top: 3px;"><span class="badge" style="background: #F1F5F9; color: #64748B; border: 1px solid #CBD5E1; font-size: 11px; padding: 2px 6px;" title="Chưa cấp tài khoản đăng nhập"><i data-lucide="shield-alert" style="width: 11px; height: 11px; display: inline-block; vertical-align: middle; margin-right: 3px;"></i>Chưa có TK</span></div>`;

    let statusBadge = '';
    if (emp.status === 'RESIGNED') {
      const rDateText = emp.resigned_date ? utils.formatDate(emp.resigned_date) : '';
      statusBadge = `<div style="margin-top: 3px;">
        <span class="badge" style="background: #FEE2E2; color: #B91C1C; border: 1px solid #FECDD3; font-size: 11px; padding: 2px 6px; font-weight: 700;" title="Đã nghỉ việc từ ngày ${rDateText || 'chưa ghi nhận'}">
          ⛔ Đã nghỉ${rDateText ? ': ' + rDateText : ''}
        </span>
      </div>`;
    } else if (emp.status === 'LEAVE') {
      statusBadge = `<div style="margin-top: 3px;">
        <span class="badge" style="background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; font-size: 11px; padding: 2px 6px; font-weight: 600;">
          ⏳ Tạm nghỉ phép
        </span>
      </div>`;
    } else if (emp.start_date) {
      statusBadge = `<div style="margin-top: 3px;">
        <span style="font-size: 11px; color: #059669; font-weight: 500;" title="Ngày vào làm: ${utils.formatDate(emp.start_date)}">
          ✓ Vào làm: ${utils.formatDate(emp.start_date)}
        </span>
      </div>`;
    }

    return `
      <tr style="${emp.status === 'RESIGNED' ? 'background: #FFFBFB; opacity: 0.85;' : ''}">
        <td style="text-align: center; color: var(--color-text-secondary); font-size: 12.5px;">${index + 1}</td>
        <td><strong style="color: var(--color-primary);">${emp.employee_code}</strong></td>
        <td>
          <strong>${emp.full_name}</strong>
          ${statusBadge}
          ${accountBadge}
        </td>
        <td>${emp.position || '-'}</td>
        <td>${typeBadge}</td>
        <td>${salaryDisplay}</td>
        <td style="text-align: center;">${stdDaysDisplay}</td>
        <td>${dailyDisplay}</td>
        <td>${travelDisplay}</td>
        <td style="text-align: center;">${lunchDisplay}</td>
        <td><span style="font-size: 12px; color: var(--color-text-secondary);">${emp.time_frame || '-'}</span></td>
        <td style="text-align: right;">
          <button class="btn btn-secondary btn-sm" onclick="openEditModal(${emp.id})" title="Chỉnh sửa hồ sơ">
            <i data-lucide="edit-2"></i>
          </button>
          <button class="btn btn-secondary btn-sm" onclick="deleteEmployee(${emp.id})" title="Chuyển trạng thái nghỉ việc" style="color: var(--color-danger);">
            <i data-lucide="trash-2"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');

  utils.initIcons();
}

function toggleSalaryFields(type) {
  const fixedSection = document.getElementById('section-salary-fixed');
  const hourlySection = document.getElementById('section-salary-hourly');

  if (type === 'FIXED') {
    if (fixedSection) fixedSection.style.display = 'block';
    if (hourlySection) hourlySection.style.display = 'none';
  } else {
    if (fixedSection) fixedSection.style.display = 'none';
    if (hourlySection) hourlySection.style.display = 'block';
  }
  updateEmpProbationPreview();
}

window.toggleFixedHourlyRateBox = function(checked) {
  const box = document.getElementById('emp-fixed-hourly-rate-box');
  if (box) box.style.display = checked ? 'block' : 'none';
};

window.toggleHourlyExtendedBox = function(checked) {
  const box = document.getElementById('emp-hourly-extended-box');
  if (box) box.style.display = checked ? 'block' : 'none';
};

window.setEmpBoardingBaseSalary = function(amount) {
  const inp = document.getElementById('emp-form-boarding-base-salary');
  if (inp) {
    inp.value = amount > 0 ? amount : '';
    if (amount > 0) {
      const flatInp = document.getElementById('emp-form-hourly-board-rate');
      if (flatInp) flatInp.value = '0';
    }
    calcHourlyBoardDailyLive();
  }
};

window.setEmpHourlyBoardRate = function(amount) {
  const inp = document.getElementById('emp-form-hourly-board-rate');
  if (inp) {
    inp.value = amount;
    if (amount > 0) {
      const baseInp = document.getElementById('emp-form-boarding-base-salary');
      if (baseInp) baseInp.value = '';
      calcHourlyBoardDailyLive();
    }
    onEmployeeProbationInputChange();
  }
};

window.onHourlyStdModeChange = function() {
  const modeEl = document.getElementById('emp-form-hourly-std-mode');
  const daysEl = document.getElementById('emp-form-hourly-std-days');
  if (!modeEl || !daysEl) return;
  const mode = modeEl.value || 'AUTO_OFF_SUN';
  const now = new Date();
  const m = now.getMonth() + 1;
  const y = now.getFullYear();
  if (mode === 'FIXED') {
    daysEl.readOnly = false;
    daysEl.style.background = '';
  } else {
    daysEl.value = utils.calcStandardWorkDays(mode, m, y, 26);
    daysEl.readOnly = true;
    daysEl.style.background = '#F3F4F6';
  }
  calcHourlyBoardDailyLive();
};

window.calcHourlyBoardDailyLive = function() {
  const base = parseFloat(document.getElementById('emp-form-boarding-base-salary')?.value || '0') || 0;
  const stdDays = parseFloat(document.getElementById('emp-form-hourly-std-days')?.value || '26') || 26;
  const previewEl = document.getElementById('emp-form-hourly-board-daily-preview');
  if (!previewEl) return;
  if (base > 0 && stdDays > 0) {
    const perDay = Math.round(base / stdDays);
    const now = new Date();
    previewEl.textContent = `= ${utils.formatCurrency(perDay)}/ngày (T${now.getMonth() + 1})`;
  } else {
    previewEl.textContent = '';
  }
};

function toggleAccountFields(show) {
  const sec = document.getElementById('section-account-fields');
  if (sec) {
    sec.style.display = show ? 'block' : 'none';
    utils.initIcons();
  }
}

window.toggleResignedDateField = function() {
  const status = document.getElementById('emp-form-status')?.value;
  const group = document.getElementById('group-resigned-date');
  if (group) {
    group.style.display = (status === 'RESIGNED') ? 'block' : 'none';
  }
};

window.onStdDaysModeChange = function() {
  const modeEl = document.getElementById('emp-form-std-mode');
  const daysEl = document.getElementById('emp-form-std-days');
  const hintEl = document.getElementById('emp-form-std-days-hint');
  if (!modeEl || !daysEl) return;

  const mode = modeEl.value || 'AUTO_OFF_SUN';
  const now = new Date();
  const m = now.getMonth() + 1;
  const y = now.getFullYear();

  if (mode === 'FIXED') {
    daysEl.readOnly = false;
    daysEl.style.background = '';
    if (hintEl) hintEl.textContent = 'Nhập cố định theo hợp đồng (VD: 26, 22...)';
  } else {
    const autoDays = utils.calcStandardWorkDays(mode, m, y, 26);
    daysEl.value = autoDays;
    daysEl.readOnly = true;
    daysEl.style.background = '#F3F4F6';
    if (hintEl) hintEl.textContent = `Tháng ${m}/${y}: tự tính ${autoDays} ngày (thay đổi tự động mỗi tháng)`;
  }
  calcEmpDailyRateLive();
};

window.calcEmpDailyRateLive = function() {
  const base = parseFloat(document.getElementById('emp-form-base-salary')?.value) || 0;
  const stdDays = parseFloat(document.getElementById('emp-form-std-days')?.value) || 26.0;
  const dailyRate = stdDays > 0 ? Math.round(base / stdDays) : 0;
  const el = document.getElementById('emp-form-daily-rate');
  if (el) {
    el.value = dailyRate > 0 ? utils.formatCurrency(dailyRate) : '0 ₫';
  }
};

function openAddModal() {
  document.getElementById('emp-modal-title').textContent = 'Thêm Hồ Sơ Giáo Viên Mới';
  document.getElementById('emp-form-id').value = '';
  document.getElementById('emp-form-code').value = '';
  document.getElementById('emp-form-name').value = '';
  document.getElementById('emp-form-position').value = '';
  document.getElementById('emp-form-phone').value = '';
  document.getElementById('emp-form-salary-type').value = 'FIXED';
  
  // Fields lương cứng
  probEndDateManuallyEdited = false;
  document.getElementById('emp-form-base-salary').value = '';
  if (document.getElementById('emp-form-probation-salary')) document.getElementById('emp-form-probation-salary').value = '';
  if (document.getElementById('emp-form-official-salary')) document.getElementById('emp-form-official-salary').value = '';
  if (document.getElementById('emp-form-efficiency-bonus')) document.getElementById('emp-form-efficiency-bonus').value = '';
  if (document.getElementById('emp-form-std-mode')) {
    document.getElementById('emp-form-std-mode').value = 'AUTO_OFF_SUN';
  }
  onStdDaysModeChange();
  document.getElementById('emp-form-att-rate').value = '0';
  document.getElementById('emp-form-travel-rate').value = '';
  document.getElementById('emp-form-has-lunch').value = '1';
  document.getElementById('emp-form-ot-rate').value = '150000';
  document.getElementById('emp-form-board-rate').value = '';
  if (document.getElementById('emp-form-has-hourly-work')) document.getElementById('emp-form-has-hourly-work').checked = false;
  if (document.getElementById('emp-form-fixed-hourly-rate')) document.getElementById('emp-form-fixed-hourly-rate').value = '150000';
  toggleFixedHourlyRateBox(false);

  // Fields lương theo giờ
  if (document.getElementById('emp-form-hourly-rate')) document.getElementById('emp-form-hourly-rate').value = '120000';
  if (document.getElementById('emp-form-has-extended-shifts')) document.getElementById('emp-form-has-extended-shifts').checked = false;
  toggleHourlyExtendedBox(false);
  if (document.getElementById('emp-form-boarding-base-salary')) document.getElementById('emp-form-boarding-base-salary').value = '';
  if (document.getElementById('emp-form-hourly-std-mode')) document.getElementById('emp-form-hourly-std-mode').value = 'AUTO_OFF_SUN';
  onHourlyStdModeChange();
  if (document.getElementById('emp-form-hourly-board-rate')) document.getElementById('emp-form-hourly-board-rate').value = '0';
  if (document.getElementById('emp-form-morning-rate')) document.getElementById('emp-form-morning-rate').value = '';
  if (document.getElementById('emp-form-evening-rate')) document.getElementById('emp-form-evening-rate').value = '';
  if (document.getElementById('emp-form-probation-hourly-rate')) document.getElementById('emp-form-probation-hourly-rate').value = '';
  if (document.getElementById('emp-form-official-hourly-rate')) document.getElementById('emp-form-official-hourly-rate').value = '';
  if (document.getElementById('emp-form-probation-boarding-rate')) document.getElementById('emp-form-probation-boarding-rate').value = '';
  if (document.getElementById('emp-form-official-boarding-rate')) document.getElementById('emp-form-official-boarding-rate').value = '';
  syncBothProbEndDateInputs('');
  if (document.getElementById('emp-form-hourly-travel-rate')) document.getElementById('emp-form-hourly-travel-rate').value = '';
  if (document.getElementById('emp-form-hourly-att-rate')) document.getElementById('emp-form-hourly-att-rate').value = '0';

  // Khung giờ & ghi chú
  document.getElementById('emp-form-time-frame').value = '8:00 - 17:30 (9h30)';
  document.getElementById('emp-form-std-hours').value = '8.0';
  document.getElementById('emp-form-time-in').value = '08:00';
  document.getElementById('emp-form-time-out').value = '17:30';
  if (document.getElementById('emp-form-notes')) document.getElementById('emp-form-notes').value = '';

  // Tài khoản đăng nhập (mặc định bật khi thêm mới để thuận tiện)
  const hasAccCheckbox = document.getElementById('emp-form-has-account');
  if (hasAccCheckbox) hasAccCheckbox.checked = true;
  if (document.getElementById('emp-acc-username')) document.getElementById('emp-acc-username').value = '';
  if (document.getElementById('emp-acc-email')) document.getElementById('emp-acc-email').value = '';
  if (document.getElementById('emp-acc-password')) {
    document.getElementById('emp-acc-password').value = '123456';
    document.getElementById('emp-acc-password').placeholder = 'Mặc định: 123456';
  }
  if (document.getElementById('emp-acc-role')) document.getElementById('emp-acc-role').value = 'STAFF';
  if (document.getElementById('emp-acc-status')) document.getElementById('emp-acc-status').value = 'ACTIVE';
  if (document.getElementById('emp-acc-pwd-hint')) {
    document.getElementById('emp-acc-pwd-hint').innerHTML = 'Thêm mới: Mặc định là <strong>123456</strong> (có thể thay đổi).';
  }
  if (document.getElementById('emp-form-status')) document.getElementById('emp-form-status').value = 'ACTIVE';
  if (document.getElementById('emp-form-start-date')) document.getElementById('emp-form-start-date').value = '';
  if (document.getElementById('emp-form-resigned-date')) document.getElementById('emp-form-resigned-date').value = '';
  toggleResignedDateField();

  toggleAccountFields(true);

  calcEmpDailyRateLive();
  toggleSalaryFields('FIXED');
  document.getElementById('employee-modal').classList.add('active');
  utils.initIcons();
}

window.openEditModal = function(id) {
  const emp = allEmployees.find(e => e.id == id);
  if (!emp) return;

  document.getElementById('emp-modal-title').textContent = `Chỉnh Sửa Hồ Sơ: ${emp.full_name} (${emp.employee_code})`;
  document.getElementById('emp-form-id').value = emp.id;
  document.getElementById('emp-form-code').value = emp.employee_code;
  document.getElementById('emp-form-name').value = emp.full_name;
  document.getElementById('emp-form-position').value = emp.position || '';
  document.getElementById('emp-form-phone').value = emp.phone || '';
  document.getElementById('emp-form-salary-type').value = emp.salary_type;
  
  if (emp.salary_type === 'HOURLY') {
    if (document.getElementById('emp-form-hourly-rate')) document.getElementById('emp-form-hourly-rate').value = emp.hourly_rate || 120000;
    const empBoardBase = parseFloat(emp.boarding_base_salary || 0);
    const hasExt = emp.has_extended_shifts == 1 || empBoardBase > 0 || parseFloat(emp.boarding_allowance || 0) > 0 || parseFloat(emp.morning_rate || 0) > 0;
    if (document.getElementById('emp-form-has-extended-shifts')) document.getElementById('emp-form-has-extended-shifts').checked = hasExt;
    toggleHourlyExtendedBox(hasExt);
    if (document.getElementById('emp-form-boarding-base-salary')) document.getElementById('emp-form-boarding-base-salary').value = empBoardBase > 0 ? empBoardBase : '';
    const hStdMode = empBoardBase > 0
      ? utils.inferStdDaysMode(emp)
      : ((emp.std_days_mode && emp.std_days_mode !== 'FIXED') ? emp.std_days_mode : 'AUTO_OFF_SUN');
    if (document.getElementById('emp-form-hourly-std-mode')) document.getElementById('emp-form-hourly-std-mode').value = hStdMode;
    if (document.getElementById('emp-form-hourly-std-days')) document.getElementById('emp-form-hourly-std-days').value = emp.standard_work_days || '26';
    onHourlyStdModeChange();
    if (document.getElementById('emp-form-hourly-board-rate')) document.getElementById('emp-form-hourly-board-rate').value = emp.boarding_allowance || 0;
    if (document.getElementById('emp-form-morning-rate')) document.getElementById('emp-form-morning-rate').value = parseFloat(emp.morning_rate || 0) > 0 ? emp.morning_rate : '';
    if (document.getElementById('emp-form-evening-rate')) document.getElementById('emp-form-evening-rate').value = parseFloat(emp.evening_rate || 0) > 0 ? emp.evening_rate : '';
    if (document.getElementById('emp-form-probation-hourly-rate')) document.getElementById('emp-form-probation-hourly-rate').value = emp.probation_hourly_rate || '';
    if (document.getElementById('emp-form-official-hourly-rate')) document.getElementById('emp-form-official-hourly-rate').value = emp.official_hourly_rate || '';
    if (document.getElementById('emp-form-probation-boarding-rate')) document.getElementById('emp-form-probation-boarding-rate').value = emp.probation_boarding_rate || '';
    if (document.getElementById('emp-form-official-boarding-rate')) document.getElementById('emp-form-official-boarding-rate').value = emp.official_boarding_rate || '';
    if (document.getElementById('emp-form-hourly-travel-rate')) document.getElementById('emp-form-hourly-travel-rate').value = emp.travel_allowance || '';
    if (document.getElementById('emp-form-hourly-att-rate')) document.getElementById('emp-form-hourly-att-rate').value = '0';
  } else {
    document.getElementById('emp-form-base-salary').value = emp.base_salary || '';
    if (document.getElementById('emp-form-probation-salary')) document.getElementById('emp-form-probation-salary').value = emp.probation_salary || '';
    if (document.getElementById('emp-form-official-salary')) document.getElementById('emp-form-official-salary').value = emp.official_salary || '';
    if (document.getElementById('emp-form-efficiency-bonus')) document.getElementById('emp-form-efficiency-bonus').value = emp.efficiency_bonus || '';
    const empStdMode = utils.inferStdDaysMode(emp);
    if (document.getElementById('emp-form-std-mode')) {
      document.getElementById('emp-form-std-mode').value = empStdMode;
    }
    document.getElementById('emp-form-std-days').value = emp.standard_work_days || '26.0';
    onStdDaysModeChange();
    document.getElementById('emp-form-att-rate').value = '0';
    document.getElementById('emp-form-travel-rate').value = emp.travel_allowance || '';
    document.getElementById('emp-form-has-lunch').value = (emp.has_lunch_allowance !== undefined && emp.has_lunch_allowance !== null) ? String(emp.has_lunch_allowance) : '1';
    document.getElementById('emp-form-ot-rate').value = emp.overtime_rate || '150000';
    document.getElementById('emp-form-board-rate').value = emp.boarding_allowance || '';
    const hasDualHourly = emp.has_hourly_work == 1;
    if (document.getElementById('emp-form-has-hourly-work')) document.getElementById('emp-form-has-hourly-work').checked = hasDualHourly;
    if (document.getElementById('emp-form-fixed-hourly-rate')) document.getElementById('emp-form-fixed-hourly-rate').value = parseFloat(emp.hourly_rate || 0) > 0 ? emp.hourly_rate : 150000;
    toggleFixedHourlyRateBox(hasDualHourly);
  }

  // Đồng bộ ngày kết thúc thử việc cho cả 2 hình thức (tự nhận biết chỉnh tay vs tự động +1 tháng)
  const expectedAutoEnd = emp.start_date ? addOneMonthStr(emp.start_date) : '';
  const initialProbEnd = emp.probation_end_date || '';
  probEndDateManuallyEdited = Boolean(initialProbEnd && expectedAutoEnd && initialProbEnd !== expectedAutoEnd);
  syncBothProbEndDateInputs(initialProbEnd);

  calcEmpDailyRateLive();

  document.getElementById('emp-form-time-frame').value = emp.time_frame || '';
  document.getElementById('emp-form-std-hours').value = emp.standard_hours || '8.0';
  document.getElementById('emp-form-time-in').value = emp.default_time_in ? emp.default_time_in.substring(0, 5) : '';
  document.getElementById('emp-form-time-out').value = emp.default_time_out ? emp.default_time_out.substring(0, 5) : '';
  if (document.getElementById('emp-form-notes')) document.getElementById('emp-form-notes').value = emp.notes || '';

  if (document.getElementById('emp-form-status')) document.getElementById('emp-form-status').value = emp.status || 'ACTIVE';
  if (document.getElementById('emp-form-start-date')) document.getElementById('emp-form-start-date').value = emp.start_date || '';
  if (document.getElementById('emp-form-resigned-date')) document.getElementById('emp-form-resigned-date').value = emp.resigned_date || '';
  toggleResignedDateField();

  // Thông tin tài khoản đăng nhập
  const hasAccount = (emp.has_account == 1 || emp.user_id || emp.user_username);
  const hasAccCheckbox = document.getElementById('emp-form-has-account');
  if (hasAccCheckbox) hasAccCheckbox.checked = Boolean(hasAccount);

  if (document.getElementById('emp-acc-username')) {
    document.getElementById('emp-acc-username').value = emp.user_username || (emp.employee_code || '').toLowerCase();
  }
  if (document.getElementById('emp-acc-email')) {
    document.getElementById('emp-acc-email').value = emp.user_email || '';
  }
  if (document.getElementById('emp-acc-password')) {
    document.getElementById('emp-acc-password').value = '';
    document.getElementById('emp-acc-password').placeholder = hasAccount ? 'Để trống nếu không đổi mật khẩu' : 'Mặc định: 123456';
  }
  if (document.getElementById('emp-acc-role')) {
    document.getElementById('emp-acc-role').value = emp.user_role || 'STAFF';
  }
  if (document.getElementById('emp-acc-status')) {
    document.getElementById('emp-acc-status').value = emp.user_status || 'ACTIVE';
  }
  if (document.getElementById('emp-acc-pwd-hint')) {
    document.getElementById('emp-acc-pwd-hint').innerHTML = hasAccount 
      ? 'Đang có tài khoản: Để trống nếu không muốn đổi mật khẩu; nhập mật khẩu mới nếu cần cấp lại.'
      : 'Chưa có tài khoản: Tích chọn để cấp tài khoản mới với mật khẩu mặc định <strong>123456</strong>.';
  }
  toggleAccountFields(Boolean(hasAccount));

  toggleSalaryFields(emp.salary_type);
  document.getElementById('employee-modal').classList.add('active');
  utils.initIcons();
};

window.closeEmployeeModal = function() {
  document.getElementById('employee-modal').classList.remove('active');
};

async function saveEmployee() {
  const id = document.getElementById('emp-form-id').value;
  const code = document.getElementById('emp-form-code').value.trim();
  const name = document.getElementById('emp-form-name').value.trim();

  if (!code || !name) {
    utils.showToast('Vui lòng điền Mã GV và Họ tên', 'error');
    return;
  }

  const salaryType = document.getElementById('emp-form-salary-type').value;

  const payload = {
    branch_id: currentBranchId,
    employee_code: code,
    full_name: name,
    position: document.getElementById('emp-form-position').value.trim(),
    phone: document.getElementById('emp-form-phone').value.trim(),
    salary_type: salaryType,
    time_frame: document.getElementById('emp-form-time-frame').value.trim(),
    standard_hours: parseFloat(document.getElementById('emp-form-std-hours').value) || 8.0,
    default_time_in: normalizeTime24(document.getElementById('emp-form-time-in').value) || null,
    default_time_out: normalizeTime24(document.getElementById('emp-form-time-out').value) || null,
    status: document.getElementById('emp-form-status')?.value || 'ACTIVE',
    start_date: document.getElementById('emp-form-start-date')?.value || null,
    resigned_date: (document.getElementById('emp-form-status')?.value === 'RESIGNED') ? (document.getElementById('emp-form-resigned-date')?.value || null) : null,
    notes: document.getElementById('emp-form-notes') ? document.getElementById('emp-form-notes').value.trim() : ''
  };

  if (salaryType === 'HOURLY') {
    payload.hourly_rate = parseFloat(document.getElementById('emp-form-hourly-rate')?.value) || 120000;
    const hasExt = Boolean(document.getElementById('emp-form-has-extended-shifts')?.checked);
    payload.has_extended_shifts = hasExt ? 1 : 0;
    payload.boarding_base_salary = hasExt ? (parseFloat(document.getElementById('emp-form-boarding-base-salary')?.value) || 0) : 0;
    payload.boarding_allowance = parseFloat(document.getElementById('emp-form-hourly-board-rate')?.value) || 0;
    payload.morning_rate = hasExt ? (parseFloat(document.getElementById('emp-form-morning-rate')?.value) || 0) : 0;
    payload.evening_rate = hasExt ? (parseFloat(document.getElementById('emp-form-evening-rate')?.value) || 0) : 0;
    payload.probation_hourly_rate = parseFloat(document.getElementById('emp-form-probation-hourly-rate')?.value) || 0;
    payload.official_hourly_rate = parseFloat(document.getElementById('emp-form-official-hourly-rate')?.value) || payload.hourly_rate;
    payload.probation_boarding_rate = parseFloat(document.getElementById('emp-form-probation-boarding-rate')?.value) || 0;
    payload.official_boarding_rate = parseFloat(document.getElementById('emp-form-official-boarding-rate')?.value) || 0;
    payload.probation_end_date = document.getElementById('emp-form-probation-end-date')?.value || null;
    payload.travel_allowance = parseFloat(document.getElementById('emp-form-hourly-travel-rate')?.value) || 0;
    payload.attendance_allowance = parseFloat(document.getElementById('emp-form-hourly-att-rate')?.value) || 0;
    payload.base_salary = 0;
    payload.std_days_mode = hasExt ? (document.getElementById('emp-form-hourly-std-mode')?.value || 'AUTO_OFF_SUN') : 'AUTO_OFF_SUN';
    payload.standard_work_days = hasExt ? (parseFloat(document.getElementById('emp-form-hourly-std-days')?.value) || 26.0) : 26.0;
    payload.has_lunch_allowance = 0;
    payload.overtime_rate = 150000;
  } else {
    payload.base_salary = parseFloat(document.getElementById('emp-form-base-salary').value) || 0;
    payload.probation_salary = parseFloat(document.getElementById('emp-form-probation-salary')?.value) || 0;
    payload.official_salary = parseFloat(document.getElementById('emp-form-official-salary')?.value) || (payload.base_salary || 0);
    payload.probation_end_date = document.getElementById('emp-form-fixed-probation-end-date')?.value || null;
    payload.efficiency_bonus = parseFloat(document.getElementById('emp-form-efficiency-bonus')?.value) || 0;
    payload.std_days_mode = document.getElementById('emp-form-std-mode')?.value || 'AUTO_OFF_SUN';
    payload.standard_work_days = parseFloat(document.getElementById('emp-form-std-days').value) || 26.0;
    payload.attendance_allowance = parseFloat(document.getElementById('emp-form-att-rate').value) || 0;
    payload.travel_allowance = parseFloat(document.getElementById('emp-form-travel-rate').value) || 0;
    payload.has_lunch_allowance = (currentBranchId === 2) ? 0 : parseInt(document.getElementById('emp-form-has-lunch').value);
    payload.overtime_rate = parseFloat(document.getElementById('emp-form-ot-rate').value) || 150000;
    payload.boarding_allowance = parseFloat(document.getElementById('emp-form-board-rate').value) || 0;
    const hasDualHourly = Boolean(document.getElementById('emp-form-has-hourly-work')?.checked);
    payload.has_hourly_work = hasDualHourly ? 1 : 0;
    payload.hourly_rate = hasDualHourly ? (parseFloat(document.getElementById('emp-form-fixed-hourly-rate')?.value) || 150000) : 0;
  }

  // Thu thập thông tin cấp tài khoản đăng nhập
  const hasAccount = document.getElementById('emp-form-has-account')?.checked;
  if (hasAccount) {
    const username = document.getElementById('emp-acc-username')?.value.trim();
    if (!username) {
      utils.showToast('Vui lòng nhập Tên đăng nhập (Username) cho nhân viên', 'warning');
      return;
    }
    const pwd = document.getElementById('emp-acc-password')?.value.trim();
    if (!id && !pwd) {
      // Khi thêm mới nếu để trống mật khẩu -> dùng mặc định 123456
      payload.account_password = '123456';
    } else if (pwd) {
      payload.account_password = pwd;
    }
    payload.create_account = true;
    payload.account_username = username;
    payload.account_email = document.getElementById('emp-acc-email')?.value.trim() || '';
    payload.account_role = document.getElementById('emp-acc-role')?.value || 'STAFF';
    payload.account_status = document.getElementById('emp-acc-status')?.value || 'ACTIVE';
  } else {
    payload.create_account = false;
  }

  utils.showToast('Đang lưu thông tin hồ sơ...', 'info');

  let res;
  if (id) {
    payload.id = parseInt(id);
    res = await api.put('employees.php', payload);
  } else {
    res = await api.post('employees.php', payload);
  }

  if (res.status === 'success') {
    utils.showToast(id ? 'Cập nhật thành công!' : 'Thêm giáo viên mới thành công!', 'success');
    closeEmployeeModal();
    await loadEmployees();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu dữ liệu', 'error');
  }
}

window.deleteEmployee = async function(id) {
  const emp = allEmployees.find(e => e.id == id);
  const name = emp ? `${emp.full_name} (${emp.employee_code})` : 'giáo viên này';

  const choice = prompt(
    `Bạn muốn xử lý hồ sơ "${name}":\n` +
    `1. Nhập '1' để chuyển trạng thái [NGHỈ VIỆC] (Lưu lại lịch sử chấm công các tháng cũ - Khuyên dùng)\n` +
    `2. Nhập '2' để [XÓA VĨNH VIỄN] khỏi cơ sở dữ liệu (Dành cho trường hợp nhập nhầm)\n` +
    `Hoặc bấm Cancel / Hủy để quay lại.`
  );

  if (choice === '1') {
    const defaultDate = emp?.resigned_date || new Date().toISOString().split('T')[0];
    const rDate = prompt(
      `Nhập ngày nghỉ việc chính thức của "${name}":\n` +
      `Định dạng YYYY-MM-DD (Ví dụ: 2026-10-31 hoặc để mặc định hôm nay)`,
      defaultDate
    );
    if (!rDate) return;
    const res = await api.delete('employees.php', { id: id, resigned_date: rDate.trim() });
    if (res.status === 'success') {
      utils.showToast(`Đã chuyển giáo viên sang trạng thái nghỉ việc (${rDate})!`, 'success');
      await loadEmployees();
    } else {
      utils.showToast(res.message || 'Lỗi khi cập nhật trạng thái', 'error');
    }
  } else if (choice === '2') {
    if (!confirm(`CẢNH BÁO: Bạn có chắc chắn muốn XÓA VĨNH VIỄN "${name}"? Toàn bộ dữ liệu liên quan sẽ bị xóa sạch.`)) return;

    const res = await api.delete('employees.php', { id: id, permanent: 1 });
    if (res.status === 'success') {
      utils.showToast('Đã xóa vĩnh viễn giáo viên khỏi Database', 'success');
      await loadEmployees();
    } else {
      utils.showToast(res.message || 'Lỗi khi xóa', 'error');
    }
  }
};
