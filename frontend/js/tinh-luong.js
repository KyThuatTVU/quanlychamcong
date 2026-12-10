/**
 * LOGIC TRANG TÍNH LƯƠNG & XUẤT BẢNG LƯƠNG — HỖ TRỢ ĐẦY ĐỦ THÊM, XÓA, SỬA
 */

const _now = new Date();
const _urlParams = new URLSearchParams(window.location.search);

let currentBranchId = utils.getCurrentBranchId() || 1;
let currentSalaryType = _urlParams.get('type') || 'FIXED';
let currentMonth = _urlParams.get('month') ? parseInt(_urlParams.get('month')) : (_now.getMonth() + 1);
let currentYear = _urlParams.get('year') ? parseInt(_urlParams.get('year')) : _now.getFullYear();
let payrollList = [];
let allBranchEmployees = [];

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
      loadPayroll();
    });
  }

  const selMonth = document.getElementById('select-month');
  if (selMonth) {
    selMonth.value = currentMonth;
    selMonth.addEventListener('change', (e) => {
      currentMonth = parseInt(e.target.value);
      loadPayroll();
    });
  }

  const selYear = document.getElementById('select-year');
  if (selYear) {
    selYear.value = currentYear;
    selYear.addEventListener('change', (e) => {
      currentYear = parseInt(e.target.value);
      loadPayroll();
    });
  }

  document.getElementById('tab-fixed')?.addEventListener('click', () => switchTab('FIXED'));
  document.getElementById('tab-hourly')?.addEventListener('click', () => switchTab('HOURLY'));

  // Nút Tính lại tự động toàn bộ
  document.getElementById('btn-recalculate')?.addEventListener('click', () => {
    if (confirm(`Bạn có chắc muốn hệ thống tính toán lại tự động toàn bộ bảng lương Tháng ${currentMonth}/${currentYear} theo dữ liệu chấm công không?`)) {
      utils.showToast('Đang tính lại bảng lương từ chấm công...', 'info');
      loadPayroll(true);
    }
  });

  // Nút Xuất Excel Bản Đẹp
  document.getElementById('btn-export-excel')?.addEventListener('click', () => {
    const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
    excelExporter.exportPayroll(currentBranchId, branchName, currentMonth, currentYear);
  });

  // Nút Thêm Dòng Lương
  document.getElementById('btn-add-payroll')?.addEventListener('click', openAddPayrollModal);
  document.getElementById('btn-submit-add-payroll')?.addEventListener('click', submitAddPayroll);

  // Nút Lưu Sửa Chi Tiết
  document.getElementById('btn-submit-edit-payroll')?.addEventListener('click', submitEditPayroll);

  // Nút Thêm Cột / Thành Phần Phát Sinh
  document.getElementById('btn-add-custom-col')?.addEventListener('click', () => openCustomColModal());

  // Nút Cấu Hình Chuyên Cần Tháng
  document.getElementById('btn-batch-attendance')?.addEventListener('click', openBatchAttendanceModal);

  // Nút Lưu Điều Chỉnh Nhanh
  document.getElementById('btn-save-adjustment')?.addEventListener('click', saveAdjustment);

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());

  // Đồng bộ tab ban đầu theo URL (?type=HOURLY)
  document.querySelectorAll('.tab-pill').forEach(b => b.classList.remove('active'));
  if (currentSalaryType === 'HOURLY') {
    document.getElementById('tab-hourly')?.classList.add('active');
  } else {
    document.getElementById('tab-fixed')?.classList.add('active');
  }
  updateHeaderButtonsVisibility();

  await loadPayroll();
});

function updateHeaderButtonsVisibility() {
  const btnBatchAtt = document.getElementById('btn-batch-attendance');
  if (btnBatchAtt) {
    // Bảng lương giờ không mặc định có Chuyên cần
    btnBatchAtt.style.display = currentSalaryType === 'FIXED' ? '' : 'none';
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsStr(str) {
  return String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function parseItemCustomItems(item) {
  if (!item) return [];
  let raw = item.custom_items;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (e) { raw = []; }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(x => x && String(x.name || '').trim() !== '')
    .map(x => ({
      name: String(x.name).trim(),
      type: x.type === 'deduct' ? 'deduct' : 'add',
      amount: Math.max(0, Math.round(parseFloat(x.amount) || 0))
    }));
}

function collectCustomColumns(list) {
  const map = new Map();
  (list || []).forEach(item => {
    const items = parseItemCustomItems(item);
    items.forEach(ci => {
      const key = ci.name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, name: ci.name, type: ci.type });
      }
    });
  });
  return Array.from(map.values());
}

function switchTab(type) {
  currentSalaryType = type;
  document.querySelectorAll('.tab-pill').forEach(b => b.classList.remove('active'));
  if (type === 'FIXED') {
    document.getElementById('tab-fixed')?.classList.add('active');
  } else {
    document.getElementById('tab-hourly')?.classList.add('active');
  }
  updateHeaderButtonsVisibility();
  loadPayroll();
}

async function loadPayroll(forceRecalculate = false) {
  const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  const typeText = currentSalaryType === 'FIXED' ? 'Lương Cứng' : 'Lương Theo Giờ';
  document.getElementById('page-branch-title').textContent = `Bảng Lương — ${branchName} (${typeText})`;
  document.getElementById('payroll-card-title').textContent = `Bảng Lương Tháng ${currentMonth}/${currentYear} — ${typeText}`;

  const calEl = document.getElementById('payroll-calendar-info');
  if (calEl) {
    const cal = utils.getMonthCalendarInfo(currentMonth, currentYear);
    calEl.textContent = `📅 Tháng ${currentMonth}/${currentYear}: ${cal.daysInMonth} ngày · ${cal.sundays} CN → Chuẩn nghỉ CN: ${cal.offSunDays} ngày | Nghỉ T7-CN: ${cal.offSatSunDays} ngày (Nghỉ lễ giữ nguyên ngày chuẩn)`;
  }

  const thead = document.getElementById('payroll-thead');
  const tbody = document.getElementById('payroll-tbody');
  tbody.innerHTML = `<tr><td colspan="15" style="text-align: center; padding: 40px; color: var(--color-text-secondary);">Đang nạp bảng lương...</td></tr>`;

  const params = {
    branch_id: currentBranchId,
    salary_type: currentSalaryType,
    month: currentMonth,
    year: currentYear
  };
  if (forceRecalculate) {
    params.force_recalculate = 1;
  }

  const res = await api.get('payroll.php', params);

  if (res.status === 'success' && res.data) {
    payrollList = res.data.payroll_list || [];
    renderPayrollTable();
  } else {
    tbody.innerHTML = `<tr><td colspan="15" style="text-align: center; padding: 40px; color: var(--color-danger);">Lỗi: ${res.message}</td></tr>`;
  }
}

function renderPayrollTable() {
  const thead = document.getElementById('payroll-thead');
  const tbody = document.getElementById('payroll-tbody');

  let totalExpense = 0;
  let totalOtPay = 0;
  let totalOtHours = 0;
  let totalOtStaffCount = 0;

  const isNov = parseInt(currentMonth, 10) === 11;
  const customCols = collectCustomColumns(payrollList);

  const renderCustomColHeaders = () => customCols.map(col => {
    const isDeduct = col.type === 'deduct';
    const bg = isDeduct ? '#FFF1F2' : '#F5F3FF';
    const fg = isDeduct ? '#BE123C' : '#5B21B6';
    const sign = isDeduct ? '(-)' : '(+)';
    return `<th style="background:${bg}; color:${fg}; cursor:pointer;" onclick="openCustomColModal('${escapeJsStr(col.name)}', '${col.type}')" title="Bấm để nhập nhanh cột '${escapeHtml(col.name)}' cho toàn bộ giáo viên">${escapeHtml(col.name)} ${sign} ✏️</th>`;
  }).join('');

  const renderCustomColCells = (item, empId) => {
    const empItems = parseItemCustomItems(item);
    return customCols.map(col => {
      const found = empItems.find(x => x.name.toLowerCase() === col.key);
      const amt = found ? found.amount : 0;
      const type = found ? found.type : col.type;
      const isDeduct = type === 'deduct';
      const color = isDeduct ? '#BE123C' : '#5B21B6';
      const sign = isDeduct ? '-' : '+';
      return `<td class="editable-cell" style="text-align: right;" onclick="openQuickCustomItemModal(${empId}, '${escapeJsStr(col.name)}', '${type}', ${amt}, '${escapeJsStr(item.full_name)}')" title="Bấm để chỉnh sửa '${escapeHtml(col.name)}'">
        ${amt > 0
          ? `<span class="editable-val" style="font-weight: 700; color: ${color};">${sign}${utils.formatCurrency(amt)} <span class="editable-hint-icon">✏️</span></span>`
          : `<span class="badge" style="background:${isDeduct ? '#FFF1F2' : '#F5F3FF'}; color:${color}; border: 1px dashed ${isDeduct ? '#FDA4AF' : '#C4B5FD'}; font-weight: 600; cursor: pointer;">+ Nhập</span>`
        }
      </td>`;
    }).join('');
  };

  if (currentSalaryType === 'FIXED') {
    const showDualHourlyCols = payrollList.some(it =>
      it.has_hourly_work == 1 || parseFloat(it.total_slots || 0) > 0 || parseFloat(it.salary_by_slots || 0) > 0
    );
    const colSpanFixed = (isNov ? 23 : 21) + (showDualHourlyCols ? 2 : 0) + customCols.length;
    thead.innerHTML = `
      <tr>
        <th style="width: 45px;">STT</th>
        <th>Mã GV</th>
        <th>Họ và Tên</th>
        <th>Chức Vụ</th>
        <th>Lương Cơ Bản</th>
        <th>Ngày Chuẩn</th>
        <th>Lương / Ngày</th>
        <th>Công (X)</th>
        <th>Lương Ngày Công</th>
        ${showDualHourlyCols ? '<th style="background:#EEF2FF; color:#3730A3;">Ca Giờ (90p)</th><th style="background:#EEF2FF; color:#3730A3;">Lương Giờ</th>' : ''}
        ${isNov ? '<th style="background:#ECFDF5; color:#047857;">Dạy Thế (+×2)</th>' : ''}
        <th>Số Ca TC</th>
        <th>Tiền TC</th>
        <th>Bán Trú</th>
        <th>Chuyên Cần</th>
        <th>Hiệu Quả CV</th>
        <th>Tiền Cơm</th>
        <th>Thưởng Đi Lại</th>
        <th>Thưởng Khác</th>
        ${isNov ? '<th style="background:#ECFDF5; color:#047857;">Tiền Áo (+)</th>' : ''}
        ${renderCustomColHeaders()}
        <th>Khấu Trừ</th>
        <th>THỰC LĨNH</th>
        <th>Nhận Xét Của GĐ</th>
        <th style="text-align: right; min-width: 165px;">Thao Tác</th>
      </tr>
    `;

    if (payrollList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colSpanFixed}" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Chưa có dữ liệu tính lương tháng ${currentMonth}/${currentYear}. Bấm <strong>"Thêm Dòng Lương"</strong> hoặc <strong>"Tính Lại Tự Động"</strong> để tạo bảng lương.</td></tr>`;
      document.getElementById('summary-total-cost').textContent = `Tổng chi lương: 0 ₫`;
      const otBadge = document.getElementById('summary-total-ot');
      if (otBadge) otBadge.style.display = 'none';
      return;
    }

    tbody.innerHTML = payrollList.map((item, index) => {
      const net = parseFloat(item.net_salary || 0);
      const ot = parseFloat(item.ot_pay || 0);
      const otH = parseFloat(item.total_ot_hours || 0);
      const otSlots = parseFloat(item.ot_count || (otH > 0 ? (otH / 1.5).toFixed(1) : 0));

      totalExpense += net;
      if (ot > 0 || otSlots > 0 || otH > 0) {
        totalOtPay += ot;
        totalOtHours += otSlots;
        totalOtStaffCount++;
      }

      const empId = item.employee_id || item.id;
      const stdDays = parseFloat(item.standard_work_days || 0) || utils.calcStandardWorkDays(item, currentMonth, currentYear, 26);
      const dailyRate = item.daily_salary_rate || (stdDays > 0 ? Math.round(item.base_salary / stdDays) : 0);
      const travelPay = parseFloat(item.travel_allowance || 0);
      const effBonus = parseFloat(item.efficiency_bonus || 0);
      const subDays = isNov ? parseFloat(item.substitute_days || 0) : 0;
      const subPay = isNov ? parseFloat(item.substitute_pay || 0) : 0;
      const uniformFee = isNov ? parseFloat(item.uniform_fee || 0) : 0;
      const isLinhNov = isNov && (utils.isSubstituteEmployeeNov(item, currentMonth) || subDays > 0 || subPay > 0);
      const isUniformNov = isNov && (utils.isUniformEmployeeNov(item, currentMonth) || uniformFee > 0);

      const dualSlots = parseFloat(item.total_slots || 0);
      const dualRate = parseFloat(item.hourly_rate || item.emp_hourly_rate || 150000) || 150000;
      const dualSlotPay = parseFloat(item.salary_by_slots || 0);
      const isDualRow = item.has_hourly_work == 1 || dualSlots > 0 || dualSlotPay > 0;
      const fmtDualSlots = (v) => parseFloat(v || 0).toFixed(2).replace(/\.?0+$/, '');

      const dualHourlyCellsHtml = showDualHourlyCols
        ? `<td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa số ca lương giờ (90p/ca)" style="${isDualRow ? 'background: #EEF2FF;' : ''}">
            ${isDualRow
              ? `<div style="font-weight: 700; color: #3730A3;">${fmtDualSlots(dualSlots)} ca ✏️</div>
                 <div style="font-size: 10.5px; color: #4338CA;">${Math.round(dualRate / 1000)}k/ca (90p)</div>`
              : '-'}
          </td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa tiền lương giờ" style="text-align: right; ${isDualRow ? 'background: #EEF2FF;' : ''}">
            ${dualSlotPay > 0
              ? `<strong style="color: #3730A3;">${utils.formatCurrency(dualSlotPay)} ✏️</strong>`
              : (isDualRow ? `<span style="color: #6366F1; font-size: 11.5px;">0 ₫ ✏️</span>` : '-')}
          </td>`
        : '';

      const subCellHtml = isNov
        ? `<td style="text-align: right; ${isLinhNov ? 'background: #F0FDF4; cursor: pointer;' : ''}" ${isLinhNov ? `onclick="openEditPayrollModal(${empId})" title="Bấm để nhập số ngày dạy thế tháng 11 (nhân 2 ngày đó)"` : ''}>
            ${subPay > 0 || subDays > 0
              ? `<div style="font-weight: 700; color: #047857;">+${utils.formatCurrency(subPay)}</div><div style="font-size: 11px; color: #059669;">${subDays} ngày (×2) ✏️</div>`
              : (isLinhNov ? `<span class="badge" style="background:#ECFDF5; color:#047857; border:1px dashed #6EE7B7; font-weight:600; cursor:pointer;">+ Dạy thế</span>` : '-')
            }
          </td>`
        : '';

      const uniformCellHtml = isNov
        ? `<td style="text-align: right; ${isUniformNov ? 'background: #F0FDF4; cursor: pointer;' : ''}" ${isUniformNov ? `onclick="openEditPayrollModal(${empId})" title="Bấm để nhập tiền áo trung tâm hoàn lại tháng 11"` : ''}>
            ${uniformFee > 0
              ? `<span style="font-weight: 700; color: #047857; border-bottom: 1px dashed #34D399;">+${utils.formatCurrency(uniformFee)} ✏️</span>`
              : (isUniformNov ? `<span class="badge" style="background:#ECFDF5; color:#047857; border:1px dashed #6EE7B7; font-weight:600; cursor:pointer;">+ Tiền áo</span>` : '-')
            }
          </td>`
        : '';

      return `
        <tr>
          <td>${index + 1}</td>
          <td><strong style="color: var(--color-primary);">${item.employee_code}</strong></td>
          <td>
            <strong>${item.full_name}</strong>
            ${isDualRow ? `<div style="margin-top: 2px;"><span class="badge" style="background: #EEF2FF; color: #3730A3; border: 1px solid #A5B4FC; font-size: 10px; padding: 1px 6px; font-weight: 700;">Lương cứng + Giờ</span></div>` : ''}
          </td>
          <td><span style="font-size: 12px; color: var(--color-text-secondary);">${item.position || 'Giáo viên'}</span></td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa lương tháng này">
            <span class="editable-val"><strong>${utils.formatCurrency(item.base_salary)}</strong> <span class="editable-hint-icon">✏️</span></span>
            ${parseFloat(item.probation_salary || 0) > 0 ? `
              <div style="margin-top: 3px; display: flex; flex-direction: column; gap: 2px;">
                <span style="background: #FEF3C7; color: #92400E; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #FCD34D;">
                  ⏳ TV: ${utils.formatCurrency(item.probation_salary)}
                </span>
                <span style="background: #ECFDF5; color: #065F46; font-size: 10px; padding: 1px 4px; border-radius: 3px; font-weight: 600; text-align: left; border: 1px solid #A7F3D0;">
                  ✓ CT: ${utils.formatCurrency(item.official_salary || item.base_salary)}
                </span>
              </div>
            ` : ''}
          </td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa ngày chuẩn"><strong>${stdDays}</strong></td>
          <td>${utils.formatCurrency(dailyRate)}</td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa ngày công"><span class="editable-val"><strong style="color: var(--color-accent);">${item.total_days_x} ngày</strong> <span class="editable-hint-icon">✏️</span></span></td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa lương ngày công"><strong class="cell-currency-bold">${utils.formatCurrency(item.salary_by_days)}</strong></td>
          ${dualHourlyCellsHtml}
          ${subCellHtml}
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa số ca tăng ca" style="${otSlots > 0 ? 'font-weight: 700; color: #B45309; background: #FFFBEB;' : ''}">${otSlots > 0 ? otSlots + ' ca' : '-'}</td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa tiền tăng ca" style="${ot > 0 ? 'font-weight: 700; color: #B45309; background: #FEF3C7;' : ''}">${ot > 0 ? utils.formatCurrency(ot) : '-'}</td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa bán trú">${item.boarding_pay > 0 ? utils.formatCurrency(item.boarding_pay) : '-'}</td>
          <td class="editable-cell" style="text-align: right;" onclick="openQuickAttendanceModal(${empId}, ${item.attendance_allowance || 0}, '${escapeJsStr(item.full_name)}')" title="Bấm vào để cấu hình tiền Chuyên cần cho cô">
            ${item.attendance_allowance > 0 
              ? `<span style="font-weight: 700; color: #1D4ED8; border-bottom: 1px dashed #2563EB;">${utils.formatCurrency(item.attendance_allowance)} ✏️</span>` 
              : `<span class="badge" style="background:#EFF6FF; color:#2563EB; border: 1px dashed #93C5FD; font-weight: 600; cursor: pointer;">+ Nhập CC</span>`
            }
          </td>
          <td class="editable-cell" style="text-align: right; font-weight: 600; color: #047857;" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa thưởng hiệu quả CV">${effBonus > 0 ? `<span class="editable-val">${utils.formatCurrency(effBonus)} <span class="editable-hint-icon">✏️</span></span>` : '-'}</td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa tiền cơm">${item.lunch_allowance > 0 ? utils.formatCurrency(item.lunch_allowance) : '-'}</td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa thưởng đi lại">${travelPay > 0 ? utils.formatCurrency(travelPay) : '-'}</td>
          <td class="editable-cell" style="color: var(--color-accent);" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa thưởng khác">${item.bonus > 0 ? '+' + utils.formatCurrency(item.bonus) : '-'}</td>
          ${uniformCellHtml}
          ${renderCustomColCells(item, empId)}
          <td class="editable-cell" style="color: var(--color-danger);" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa khấu trừ">${item.deductions > 0 ? '-' + utils.formatCurrency(item.deductions) : '-'}</td>
          <td><strong class="cell-net-salary">${utils.formatCurrency(item.net_salary)}</strong></td>
          <td style="max-width: 250px; font-size: 12px; color: #374151;" title="${escapeHtml(item.director_review || item.note || '')}">${(item.director_review || item.note) ? `<em>${escapeHtml(item.director_review || item.note)}</em>` : '-'}</td>
          <td style="text-align: right;">
            <div class="action-btn-group">
              <button class="btn btn-secondary btn-sm" onclick="openEditPayrollModal(${empId})" title="Chỉnh sửa đầy đủ phiếu lương của giáo viên" style="color: #1D4ED8; border-color: #93C5FD; background: #EFF6FF; font-weight: 600;">
                <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i> Chỉnh sửa
              </button>
              <button class="btn btn-secondary btn-sm" onclick="openAdjustmentModal(${empId})" title="Thưởng / Khấu trừ nhanh">
                <i data-lucide="sliders" style="width: 14px; height: 14px;"></i>
              </button>
              <a href="phieu-luong.html?employee_id=${empId}&month=${currentMonth}&year=${currentYear}&branch_id=${currentBranchId}" target="_blank" class="btn btn-secondary btn-sm" title="Mở phiếu lương cá nhân (Điền tổng / In / Xuất Excel)">
                <i data-lucide="printer" style="width: 14px; height: 14px;"></i>
              </a>
              <button class="btn btn-danger btn-sm" onclick="deletePayrollRow(${empId}, '${escapeJsStr(item.full_name)}')" title="Xóa dòng tính lương này">
                <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } else {
    // LƯƠNG THEO GIỜ — KHÔNG HIỂN THỊ CHUYÊN CẦN & HIỆU QUẢ MẶC ĐỊNH (chỉ hiện nếu dữ liệu cũ > 0; nếu muốn tự thêm qua Cột Phát Sinh / Thành phần tùy chỉnh)
    const showHourlyAtt = payrollList.some(it => parseFloat(it.attendance_allowance || 0) > 0);
    const showHourlyEff = payrollList.some(it => parseFloat(it.efficiency_bonus || 0) > 0);
    const colSpanHourly = 11 + (showHourlyAtt ? 1 : 0) + (showHourlyEff ? 1 : 0) + customCols.length;

    thead.innerHTML = `
      <tr>
        <th style="width: 50px;">STT</th>
        <th>Mã GV</th>
        <th>Họ và Tên</th>
        <th>Tổng Ca Dạy</th>
        <th>Đơn Giá / Ca</th>
        <th>Lương Theo Ca</th>
        <th>Phụ Cấp Bán Trú</th>
        ${showHourlyAtt ? '<th>Chuyên Cần</th>' : ''}
        ${showHourlyEff ? '<th>Hiệu Quả CV</th>' : ''}
        <th>Thưởng Khác</th>
        ${renderCustomColHeaders()}
        <th>Khấu Trừ</th>
        <th>THỰC LĨNH</th>
        <th style="text-align: right; min-width: 175px;">Thao Tác</th>
      </tr>
    `;

    if (payrollList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colSpanHourly}" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Chưa có dữ liệu tính lương tháng ${currentMonth}/${currentYear}. Bấm <strong>"Thêm Dòng Lương"</strong> hoặc <strong>"Tính Lại Tự Động"</strong> để tạo bảng lương.</td></tr>`;
      document.getElementById('summary-total-cost').textContent = `Tổng chi lương: 0 ₫`;
      return;
    }

    tbody.innerHTML = payrollList.map((item, index) => {
      const net = parseFloat(item.net_salary || 0);
      totalExpense += net;
      const empId = item.employee_id || item.id;
      const attPay = parseFloat(item.attendance_allowance || 0);
      const effBonus = parseFloat(item.efficiency_bonus || 0);
      const isNgoc = item.employee_code === 'GV010' || (item.full_name && (item.full_name.includes('Mỹ Ngọc') || (item.full_name.includes('Ngọc') && !item.full_name.includes('Thi') && !item.full_name.includes('Trâm'))));
      const hasDiffRates = Boolean(item.has_diff_rates) || isNgoc;
      const hasSplit = Boolean(item.has_probation_split);
      const effRate = parseFloat(item.effective_hourly_rate || item.hourly_rate || item.emp_hourly_rate || 120000);
      const mSlots = parseFloat(item.morning_slots || 0);
      const eSlots = parseFloat(item.evening_slots || 0);
      const mRate = parseFloat(item.morning_rate || 120000);
      const eRate = parseFloat(item.evening_rate || 100000);
      const fmtSlots = (v) => parseFloat(v || 0).toFixed(2).replace(/\.?0+$/, '');

      let splitSubRows = '';
      if (hasSplit) {
        const pSlots = parseFloat(item.probation_slots || 0);
        const oSlots = parseFloat(item.official_slots || 0);
        const pRate = parseFloat(item.probation_hourly_rate || 120000);
        const oRate = parseFloat(item.official_hourly_rate || 150000);
        const pSlotPay = parseFloat(item.probation_slot_pay !== undefined ? item.probation_slot_pay : Math.round(pSlots * pRate));
        const oSlotPay = parseFloat(item.official_slot_pay !== undefined ? item.official_slot_pay : Math.round(oSlots * oRate));
        const pBoardDays = parseInt(item.probation_boarding_days || 0, 10);
        const oBoardDays = parseInt(item.official_boarding_days || 0, 10);
        const pBoardRate = parseFloat(item.probation_boarding_rate || 270000);
        const oBoardRate = parseFloat(item.official_boarding_rate || 350000);
        const pBoardPay = parseFloat(item.probation_boarding_pay !== undefined ? item.probation_boarding_pay : Math.round(pBoardDays * pBoardRate));
        const oBoardPay = parseFloat(item.official_boarding_pay !== undefined ? item.official_boarding_pay : Math.round(oBoardDays * oBoardRate));
        const pSub = parseFloat(item.probation_subtotal !== undefined ? item.probation_subtotal : (pSlotPay + pBoardPay));
        const oSub = parseFloat(item.official_subtotal !== undefined ? item.official_subtotal : (oSlotPay + oBoardPay));
        const pLabel = item.probation_period_label || '01/11 – 21/11';
        const oLabel = item.official_period_label || '22/11 – 30/11';
        const extraDashCells = (showHourlyAtt ? '<td>-</td>' : '') + (showHourlyEff ? '<td>-</td>' : '') + customCols.map(() => '<td>-</td>').join('');

        splitSubRows = `
          <tr style="background: #FFFBEB; font-size: 12.5px;">
            <td style="color: #B45309; font-weight: 600;">${index + 1}.1</td>
            <td><span class="badge" style="background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; font-size: 10.5px;">Bảng 1 • TV</span></td>
            <td style="padding-left: 18px;">
              <strong style="color: #92400E;">↳ Lương Thử việc</strong>
              <div style="font-size: 11px; color: #B45309;">Giai đoạn: ${pLabel}</div>
            </td>
            <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa số ca thử việc"><strong style="color: #92400E;">${fmtSlots(pSlots)} ca ✏️</strong></td>
            <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa đơn giá thử việc">
              <div style="color: #92400E; font-weight: 600;">${utils.formatCurrency(pRate)}/ca</div>
              ${pBoardRate > 0 ? `<div style="font-size: 10.5px; color: #B45309;">BT: ${utils.formatCurrency(pBoardRate)}/buổi</div>` : ''}
            </td>
            <td style="font-weight: 600; color: #92400E;">${utils.formatCurrency(pSlotPay)}</td>
            <td style="color: #92400E;">${pBoardPay > 0 ? `${utils.formatCurrency(pBoardPay)} (${pBoardDays} buổi)` : '-'}</td>
            ${extraDashCells}
            <td>-</td>
            <td>-</td>
            <td><strong style="color: #B45309;">${utils.formatCurrency(pSub)}</strong></td>
            <td style="text-align: right;">
              <a href="phieu-luong.html?employee_id=${empId}&month=${currentMonth}&year=${currentYear}&branch_id=${currentBranchId}&split_part=probation" target="_blank" class="btn btn-secondary btn-sm" style="border-color: #FCD34D; color: #92400E; background: #FEF3C7;" title="Mở riêng Phiếu lương Thử việc (${pLabel})">
                <i data-lucide="file-text" style="width: 13px; height: 13px;"></i> Phiếu TV
              </a>
            </td>
          </tr>
          <tr style="background: #ECFDF5; font-size: 12.5px; border-bottom: 2px solid #A7F3D0;">
            <td style="color: #047857; font-weight: 600;">${index + 1}.2</td>
            <td><span class="badge" style="background: #D1FAE5; color: #065F46; border: 1px solid #6EE7B7; font-size: 10.5px;">Bảng 2 • CT</span></td>
            <td style="padding-left: 18px;">
              <strong style="color: #065F46;">↳ Lương Chính thức</strong>
              <div style="font-size: 11px; color: #047857;">Giai đoạn: ${oLabel}</div>
            </td>
            <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa số ca chính thức"><strong style="color: #065F46;">${fmtSlots(oSlots)} ca ✏️</strong></td>
            <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa đơn giá chính thức">
              <div style="color: #065F46; font-weight: 600;">${utils.formatCurrency(oRate)}/ca</div>
              ${oBoardRate > 0 ? `<div style="font-size: 10.5px; color: #047857;">BT: ${utils.formatCurrency(oBoardRate)}/buổi</div>` : ''}
            </td>
            <td style="font-weight: 600; color: #065F46;">${utils.formatCurrency(oSlotPay)}</td>
            <td style="color: #065F46;">${oBoardPay > 0 ? `${utils.formatCurrency(oBoardPay)} (${oBoardDays} buổi)` : '-'}</td>
            ${extraDashCells}
            <td>-</td>
            <td>-</td>
            <td><strong style="color: #047857;">${utils.formatCurrency(oSub)}</strong></td>
            <td style="text-align: right;">
              <a href="phieu-luong.html?employee_id=${empId}&month=${currentMonth}&year=${currentYear}&branch_id=${currentBranchId}&split_part=official" target="_blank" class="btn btn-secondary btn-sm" style="border-color: #6EE7B7; color: #065F46; background: #D1FAE5;" title="Mở riêng Phiếu lương Chính thức (${oLabel})">
                <i data-lucide="file-text" style="width: 13px; height: 13px;"></i> Phiếu CT
              </a>
            </td>
          </tr>
        `;
      }

      return `
        <tr>
          <td>${index + 1}</td>
          <td><strong style="color: var(--color-primary);">${item.employee_code}</strong></td>
          <td>
            <strong>${item.full_name}</strong>
            ${hasSplit ? `<span class="badge" style="background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B; font-size: 10px; margin-left: 4px; padding: 1px 6px;">2 bảng lương</span>` : ''}
            ${(item.director_review || item.note) ? `
              <div style="font-size: 11px; color: #4B5563; margin-top: 2px; max-width: 240px; line-height: 1.25;">
                <em>${escapeHtml(item.director_review || item.note)}</em>
              </div>
            ` : ''}
          </td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa số ca dạy tháng này">
            <span class="editable-val"><strong style="color: var(--color-accent);">${fmtSlots(item.total_slots)} ca</strong> <span class="editable-hint-icon">✏️</span></span>
            ${hasDiffRates ? `
              <div style="font-size: 10.5px; color: #475569; margin-top: 3px;">
                ☀️ ${fmtSlots(mSlots)} sáng • 🌙 ${fmtSlots(eSlots)} chiều/tối
              </div>
            ` : ''}
          </td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa đơn giá ca tháng này">
            ${hasDiffRates ? `
              <div><strong style="color: #1D4ED8; font-size: 11.5px; background: #EFF6FF; padding: 2px 6px; border-radius: 4px; border: 1px dashed #60A5FA;">Sáng ${Math.round(mRate / 1000)}k | Tối ${Math.round(eRate / 1000)}k ✏️</strong></div>
            ` : hasSplit ? `
              <div><strong style="color: #92400E; font-size: 11px; background: #FFFBEB; padding: 2px 6px; border-radius: 4px; border: 1px dashed #F59E0B;">Tách 2 mức (TV → CT) ✏️</strong></div>
            ` : `
              <span class="editable-val"><strong style="color: #1F2937;">${utils.formatCurrency(effRate)}/ca</strong> <span class="editable-hint-icon">✏️</span></span>
            `}
            ${(!hasDiffRates && (parseFloat(item.probation_hourly_rate || 0) > 0 || (parseFloat(item.official_hourly_rate || 0) > 0 && parseFloat(item.probation_hourly_rate || 0) !== parseFloat(item.official_hourly_rate || 0)))) ? `
              <div style="margin-top: 4px; display: flex; flex-direction: column; gap: 2px;">
                ${parseFloat(item.probation_hourly_rate || 0) > 0 ? `
                  <span class="badge" style="background: #FEF3C7; color: #92400E; font-size: 10px; padding: 1px 5px; border-radius: 4px; border: 1px solid #FCD34D; width: fit-content; font-weight: 600;">
                    ⏳ TV: ${utils.formatCurrency(item.probation_hourly_rate)}${parseFloat(item.probation_boarding_rate || 0) > 0 ? ' • BT ' + Math.round(parseFloat(item.probation_boarding_rate) / 1000) + 'k' : ''}
                  </span>
                ` : ''}
                ${parseFloat(item.official_hourly_rate || 0) > 0 ? `
                  <span class="badge" style="background: #ECFDF5; color: #065F46; font-size: 10px; padding: 1px 5px; border-radius: 4px; border: 1px solid #A7F3D0; width: fit-content; font-weight: 600;">
                    ✓ CT: ${utils.formatCurrency(item.official_hourly_rate)}${parseFloat(item.official_boarding_rate || 0) > 0 ? ' • BT ' + Math.round(parseFloat(item.official_boarding_rate) / 1000) + 'k' : ''}
                  </span>
                ` : ''}
              </div>
            ` : ''}
          </td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa tiền lương theo ca"><span class="editable-val"><strong class="cell-currency-bold">${utils.formatCurrency(item.salary_by_slots)}</strong> <span class="editable-hint-icon">✏️</span></span></td>
          <td class="editable-cell" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa phụ cấp bán trú">${item.boarding_pay > 0 ? utils.formatCurrency(item.boarding_pay) + ` (${item.total_boarding_days || 0} buổi)` : '-'}</td>
          ${showHourlyAtt ? `<td class="editable-cell" onclick="openEditPayrollModal(${empId})">${attPay > 0 ? `<span style="font-weight: 700; color: #1D4ED8;">${utils.formatCurrency(attPay)}</span>` : '-'}</td>` : ''}
          ${showHourlyEff ? `<td class="editable-cell" style="font-weight: 600; color: #047857;" onclick="openEditPayrollModal(${empId})">${effBonus > 0 ? utils.formatCurrency(effBonus) : '-'}</td>` : ''}
          <td class="editable-cell" style="color: var(--color-accent);" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa thưởng khác">${item.bonus > 0 ? '+' + utils.formatCurrency(item.bonus) : '-'}</td>
          ${renderCustomColCells(item, empId)}
          <td class="editable-cell" style="color: var(--color-danger);" onclick="openEditPayrollModal(${empId})" title="Bấm để chỉnh sửa khấu trừ">${item.deductions > 0 ? '-' + utils.formatCurrency(item.deductions) : '-'}</td>
          <td><strong class="cell-net-salary">${utils.formatCurrency(item.net_salary)}</strong></td>
          <td style="text-align: right;">
            <div class="action-btn-group">
              <button class="btn btn-secondary btn-sm" onclick="openEditPayrollModal(${empId})" title="Chỉnh sửa đầy đủ phiếu lương & số ca" style="color: #1D4ED8; border-color: #93C5FD; background: #EFF6FF; font-weight: 600;">
                <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i> Chỉnh sửa
              </button>
              <button class="btn btn-secondary btn-sm" onclick="openAdjustmentModal(${empId})" title="Thưởng / Khấu trừ nhanh">
                <i data-lucide="sliders" style="width: 14px; height: 14px;"></i>
              </button>
              <a href="phieu-luong.html?employee_id=${empId}&month=${currentMonth}&year=${currentYear}&branch_id=${currentBranchId}" target="_blank" class="btn btn-secondary btn-sm" title="Mở phiếu lương cá nhân (Điền tổng / In / Xuất Excel)">
                <i data-lucide="printer" style="width: 14px; height: 14px;"></i>
              </a>
              <button class="btn btn-danger btn-sm" onclick="deletePayrollRow(${empId}, '${escapeJsStr(item.full_name)}')" title="Xóa dòng tính lương này">
                <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
              </button>
            </div>
          </td>
        </tr>
        ${splitSubRows}
      `;
    }).join('');
  }

  document.getElementById('summary-total-cost').textContent = `Tổng chi lương: ${utils.formatCurrency(totalExpense)}`;

  const otBadge = document.getElementById('summary-total-ot');
  const otText = document.getElementById('summary-total-ot-text');
  if (otBadge && otText) {
    if (totalOtPay > 0) {
      otBadge.style.display = 'inline-flex';
      const slotsText = totalOtHours > 0 ? `${totalOtHours} ca` : '';
      otText.textContent = `Tăng ca: ${totalOtStaffCount} GV ${slotsText ? `(${slotsText})` : ''} — ${utils.formatCurrency(totalOtPay)}`;
    } else {
      otBadge.style.display = 'none';
    }
  }

  utils.initIcons();
}

// =========================================================================
// 1. CHỨC NĂNG CHỈNH SỬA / CẤU HÌNH PHIẾU LƯƠNG ĐẦY ĐỦ CHO 1 GIÁO VIÊN
// =========================================================================
window.renderEditCustomItems = function(items) {
  const container = document.getElementById('edit-custom-items-list');
  if (!container) return;
  container.innerHTML = '';
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    container.innerHTML = `<div class="custom-empty-hint" style="font-size: 12px; color: #64748B; font-style: italic; padding: 4px 2px;">Chưa có thành phần phát sinh thêm. Bấm nút bên dưới để thêm (VD: Phát sinh, Chuyên cần, Hỗ trợ...).</div>`;
    return;
  }
  list.forEach(it => addEditCustomItemRow(it.name || '', it.type || 'add', it.amount || 0, true));
};

window.addEditCustomItemRow = function(name = '', type = 'add', amount = 0, skipFocus = false) {
  const container = document.getElementById('edit-custom-items-list');
  if (!container) return;
  const emptyHint = container.querySelector('.custom-empty-hint');
  if (emptyHint) emptyHint.remove();

  const row = document.createElement('div');
  row.className = 'custom-item-row';
  row.innerHTML = `
    <input type="text" class="form-control edit-ci-name" placeholder="Tên thành phần (VD: Phát sinh)" value="${escapeHtml(name)}">
    <select class="form-control edit-ci-type" onchange="calcEditLiveNet()">
      <option value="add" ${type !== 'deduct' ? 'selected' : ''}>➕ Cộng (+)</option>
      <option value="deduct" ${type === 'deduct' ? 'selected' : ''}>➖ Trừ (-)</option>
    </select>
    <input type="number" class="form-control edit-ci-amount" step="10000" min="0" placeholder="Số tiền (VNĐ)" value="${amount > 0 ? amount : ''}" oninput="calcEditLiveNet()">
    <button type="button" class="btn btn-danger btn-sm" onclick="removeEditCustomItemRow(this)" title="Xóa thành phần này" style="padding: 6px; display: flex; align-items: center; justify-content: center;">
      <i data-lucide="x" style="width: 14px; height: 14px;"></i>
    </button>
  `;
  container.appendChild(row);
  utils.initIcons();
  calcEditLiveNet();
  if (!skipFocus) {
    const focusEl = name ? row.querySelector('.edit-ci-amount') : row.querySelector('.edit-ci-name');
    focusEl?.focus();
  }
};

window.removeEditCustomItemRow = function(btn) {
  const row = btn.closest('.custom-item-row');
  if (row) row.remove();
  const container = document.getElementById('edit-custom-items-list');
  if (container && container.querySelectorAll('.custom-item-row').length === 0) {
    renderEditCustomItems([]);
  }
  calcEditLiveNet();
};

function getEditCustomItemsFromDom() {
  const rows = document.querySelectorAll('#edit-custom-items-list .custom-item-row');
  const items = [];
  rows.forEach(row => {
    const name = (row.querySelector('.edit-ci-name')?.value || '').trim();
    const type = row.querySelector('.edit-ci-type')?.value === 'deduct' ? 'deduct' : 'add';
    const amount = Math.max(0, Math.round(parseFloat(row.querySelector('.edit-ci-amount')?.value || '0') || 0));
    if (name !== '') {
      items.push({ name, type, amount });
    }
  });
  return items;
}

window.toggleEditDiffRatesBox = function(checked) {
  const diffBox = document.getElementById('edit-h-diff-rates-box');
  const singleRow = document.getElementById('edit-h-single-rate-row');
  const probOffRow = document.getElementById('edit-h-prob-off-rates-row');
  if (diffBox) diffBox.style.display = checked ? 'block' : 'none';
  if (singleRow) singleRow.style.display = checked ? 'none' : 'grid';
  if (probOffRow) probOffRow.style.display = checked ? 'none' : 'grid';
  if (checked) {
    calcEditDiffRatesLive();
  } else {
    calcEditLive();
  }
};

window.calcEditDiffRatesLive = function() {
  const mSlots = parseFloat(String(document.getElementById('edit-h-morning-slots')?.value || '0').replace(',', '.')) || 0;
  const eSlots = parseFloat(String(document.getElementById('edit-h-evening-slots')?.value || '0').replace(',', '.')) || 0;
  const mRate = parseFloat(document.getElementById('edit-h-morning-rate')?.value || '120000') || 0;
  const eRate = parseFloat(document.getElementById('edit-h-evening-rate')?.value || '100000') || 0;

  const mPay = Math.round(mSlots * mRate);
  const ePay = Math.round(eSlots * eRate);
  const totalSlots = Math.round((mSlots + eSlots) * 100) / 100;
  const totalPay = mPay + ePay;

  if (document.getElementById('edit-h-morning-pay-disp')) {
    document.getElementById('edit-h-morning-pay-disp').textContent = utils.formatCurrency(mPay);
  }
  if (document.getElementById('edit-h-evening-pay-disp')) {
    document.getElementById('edit-h-evening-pay-disp').textContent = utils.formatCurrency(ePay);
  }
  document.getElementById('edit-h-slots').value = totalSlots;
  document.getElementById('edit-h-salary-by-slots').value = totalPay;
  calcEditLiveNet();
};

window.openEditPayrollModal = function(empId) {
  const item = payrollList.find(p => (p.employee_id || p.id) == empId);
  if (!item) return;

  document.getElementById('edit-payroll-title').textContent = `Chỉnh Sửa Lương Tháng ${currentMonth}/${currentYear} — ${item.full_name} (${item.employee_code})`;
  document.getElementById('edit-emp-id').value = empId;
  const salaryType = item.salary_type || currentSalaryType;
  document.getElementById('edit-salary-type').value = salaryType;

  document.getElementById('edit-emp-display-name').textContent = `${item.full_name} (${item.employee_code})`;
  document.getElementById('edit-emp-display-type').textContent = salaryType === 'FIXED' ? 'Lương Cứng' : 'Lương Theo Giờ';

  // Hiện/ẩn chip gợi ý Chuyên cần & Hiệu quả trong phần Thành phần tùy chỉnh (chủ yếu cho Lương Giờ)
  const chipCC = document.getElementById('chip-edit-add-cc');
  const chipHQ = document.getElementById('chip-edit-add-hq');
  if (chipCC) chipCC.style.display = salaryType === 'HOURLY' ? '' : 'none';
  if (chipHQ) chipHQ.style.display = salaryType === 'HOURLY' ? '' : 'none';

  if (salaryType === 'FIXED') {
    document.getElementById('edit-section-fixed').style.display = 'block';
    document.getElementById('edit-section-hourly').style.display = 'none';

    document.getElementById('edit-f-base-salary').value = item.base_salary || 0;
    if (document.getElementById('edit-f-probation-salary')) {
      document.getElementById('edit-f-probation-salary').value = item.probation_salary || '';
    }
    if (document.getElementById('edit-f-official-salary')) {
      document.getElementById('edit-f-official-salary').value = item.official_salary || item.base_salary || '';
    }
    const stdDays = parseFloat(item.standard_work_days || 0) || utils.calcStandardWorkDays(item, currentMonth, currentYear, 26);
    document.getElementById('edit-f-std-days').value = stdDays;
    const dailyRate = parseFloat(item.daily_salary_rate || 0) || (stdDays > 0 ? Math.round((item.base_salary || 0) / stdDays) : 0);
    document.getElementById('edit-f-daily-rate').value = dailyRate;

    document.getElementById('edit-f-days-x').value = item.total_days_x || 0;
    document.getElementById('edit-f-salary-by-days').value = item.salary_by_days || 0;

    // Dạy thế x2 (Chỉ tháng 11 cho cô Linh)
    const isNovEdit = parseInt(currentMonth, 10) === 11;
    const subDays = isNovEdit ? parseFloat(item.substitute_days || 0) : 0;
    const subPay = isNovEdit ? (parseFloat(item.substitute_pay || 0) || (subDays > 0 ? Math.round(dailyRate * subDays) : 0)) : 0;
    const showEditSub = isNovEdit && (utils.isSubstituteEmployeeNov(item, currentMonth) || subDays > 0 || subPay > 0);
    const editSubBox = document.getElementById('edit-nov-substitute-box');
    if (editSubBox) editSubBox.style.display = showEditSub ? 'grid' : 'none';
    if (document.getElementById('edit-f-sub-days')) document.getElementById('edit-f-sub-days').value = showEditSub ? subDays : 0;
    if (document.getElementById('edit-f-sub-pay')) document.getElementById('edit-f-sub-pay').value = showEditSub ? subPay : 0;

    document.getElementById('edit-f-ot-hours').value = item.ot_count || (item.total_ot_hours ? (item.total_ot_hours / 1.5).toFixed(1) : '');
    document.getElementById('edit-f-ot-pay').value = item.ot_pay || 0;

    // Phần Lương Theo Giờ (cho nhân sự vừa lương cứng vừa lương giờ)
    const dualSlots = parseFloat(item.total_slots || 0);
    const dualRate = parseFloat(item.hourly_rate || item.emp_hourly_rate || 150000) || 150000;
    const dualSlotPay = parseFloat(item.salary_by_slots || 0);
    const isDualEdit = item.has_hourly_work == 1 || dualSlots > 0 || dualSlotPay > 0;
    const hToggle = document.getElementById('edit-f-hourly-toggle');
    const hBox = document.getElementById('edit-f-hourly-box');
    if (hToggle) hToggle.checked = isDualEdit;
    if (hBox) hBox.style.display = isDualEdit ? 'grid' : 'none';
    if (document.getElementById('edit-f-hourly-slots')) document.getElementById('edit-f-hourly-slots').value = isDualEdit ? dualSlots : 0;
    if (document.getElementById('edit-f-hourly-rate')) document.getElementById('edit-f-hourly-rate').value = dualRate;
    if (document.getElementById('edit-f-salary-by-slots')) document.getElementById('edit-f-salary-by-slots').value = isDualEdit ? dualSlotPay : 0;

    document.getElementById('edit-f-boarding-pay').value = item.boarding_pay || 0;
    document.getElementById('edit-f-att-allowance').value = item.attendance_allowance || 0;
    if (document.getElementById('edit-f-efficiency')) {
      document.getElementById('edit-f-efficiency').value = item.efficiency_bonus || 0;
    }
    document.getElementById('edit-f-lunch-pay').value = item.lunch_allowance || 0;
    document.getElementById('edit-f-travel-pay').value = item.travel_allowance || 0;
  } else {
    document.getElementById('edit-section-fixed').style.display = 'none';
    document.getElementById('edit-section-hourly').style.display = 'block';
    const editSubBox = document.getElementById('edit-nov-substitute-box');
    if (editSubBox) editSubBox.style.display = 'none';

    const isNgoc = item.employee_code === 'GV010' || (item.full_name && (item.full_name.includes('Mỹ Ngọc') || (item.full_name.includes('Ngọc') && !item.full_name.includes('Thi') && !item.full_name.includes('Trâm'))));
    const hasDiffRates = Boolean(item.has_diff_rates) || isNgoc;

    document.getElementById('edit-h-slots').value = item.total_slots || 0;
    document.getElementById('edit-h-rate').value = item.effective_hourly_rate || item.hourly_rate || item.emp_hourly_rate || 120000;
    document.getElementById('edit-h-probation-rate').value = item.probation_hourly_rate || item.emp_probation_hourly_rate || '';
    document.getElementById('edit-h-official-rate').value = item.official_hourly_rate || item.emp_official_hourly_rate || '';
    document.getElementById('edit-h-salary-by-slots').value = item.salary_by_slots || 0;
    document.getElementById('edit-h-boarding-days').value = item.total_boarding_days || 0;
    document.getElementById('edit-h-boarding-pay').value = item.boarding_pay || 0;

    // Chi tiết ca Sáng / Chiều-Tối (Cô Ngọc & GV bật chia ca)
    const diffToggle = document.getElementById('edit-h-diff-rates-toggle');
    const diffBox = document.getElementById('edit-h-diff-rates-box');
    const singleRow = document.getElementById('edit-h-single-rate-row');
    const probOffRow = document.getElementById('edit-h-prob-off-rates-row');
    if (diffToggle) diffToggle.checked = hasDiffRates;
    if (diffBox) diffBox.style.display = hasDiffRates ? 'block' : 'none';
    if (singleRow) singleRow.style.display = hasDiffRates ? 'none' : 'grid';
    if (probOffRow) probOffRow.style.display = hasDiffRates ? 'none' : 'grid';

    const mSlots = parseFloat(item.morning_slots || 0);
    const eSlots = parseFloat(item.evening_slots || 0);
    const mRate = parseFloat(item.morning_rate || 120000);
    const eRate = parseFloat(item.evening_rate || 100000);
    if (document.getElementById('edit-h-morning-slots')) document.getElementById('edit-h-morning-slots').value = mSlots;
    if (document.getElementById('edit-h-evening-slots')) document.getElementById('edit-h-evening-slots').value = eSlots;
    if (document.getElementById('edit-h-morning-rate')) document.getElementById('edit-h-morning-rate').value = mRate;
    if (document.getElementById('edit-h-evening-rate')) document.getElementById('edit-h-evening-rate').value = eRate;
    if (document.getElementById('edit-h-morning-pay-disp')) document.getElementById('edit-h-morning-pay-disp').textContent = utils.formatCurrency(Math.round(mSlots * mRate));
    if (document.getElementById('edit-h-evening-pay-disp')) document.getElementById('edit-h-evening-pay-disp').textContent = utils.formatCurrency(Math.round(eSlots * eRate));

    const splitBox = document.getElementById('edit-h-split-box');
    if (splitBox) {
      if (item.has_probation_split && !hasDiffRates) {
        splitBox.style.display = 'block';
        if (document.getElementById('edit-h-prob-period-label')) document.getElementById('edit-h-prob-period-label').textContent = item.probation_period_label || '01/11 – 21/11';
        if (document.getElementById('edit-h-off-period-label')) document.getElementById('edit-h-off-period-label').textContent = item.official_period_label || '22/11 – 30/11';
        document.getElementById('edit-h-prob-slots').value = item.probation_slots || 0;
        document.getElementById('edit-h-off-slots').value = item.official_slots || 0;
        document.getElementById('edit-h-prob-board-days').value = item.probation_boarding_days || 0;
        document.getElementById('edit-h-off-board-days').value = item.official_boarding_days || 0;
        document.getElementById('edit-h-prob-board-rate').value = item.probation_boarding_rate || 270000;
        document.getElementById('edit-h-off-board-rate').value = item.official_boarding_rate || 350000;
        document.getElementById('edit-h-prob-end-date').value = item.probation_end_date || '';
        updateEditSplitSubtotalsDisplay();
      } else {
        splitBox.style.display = 'none';
      }
    }
  }

  document.getElementById('edit-bonus').value = item.bonus || 0;
  document.getElementById('edit-deductions').value = item.deductions || 0;

  // Tiền áo khấu trừ (Chỉ tháng 11 cho Ý & Thư)
  const isNovU = parseInt(currentMonth, 10) === 11;
  const uFee = isNovU ? parseFloat(item.uniform_fee || 0) : 0;
  const showEditUniform = isNovU && (utils.isUniformEmployeeNov(item, currentMonth) || uFee > 0);
  const editUniformBox = document.getElementById('edit-nov-uniform-box');
  if (editUniformBox) editUniformBox.style.display = showEditUniform ? 'block' : 'none';
  if (document.getElementById('edit-uniform-fee')) document.getElementById('edit-uniform-fee').value = showEditUniform ? uFee : 0;

  // Nạp các thành phần lương tùy chỉnh (VD: Phát sinh...)
  renderEditCustomItems(parseItemCustomItems(item));

  document.getElementById('edit-director-review').value = item.director_review || '';
  document.getElementById('edit-note').value = item.note || '';

  calcEditLiveNet();
  document.getElementById('edit-payroll-modal').classList.add('active');
  utils.initIcons();
};

window.closeEditPayrollModal = function() {
  document.getElementById('edit-payroll-modal').classList.remove('active');
};

// Tính toán tự động theo ngày công / số ca khi đang mở form sửa
window.calcEditLive = function() {
  const salaryType = document.getElementById('edit-salary-type').value;
  if (salaryType === 'FIXED') {
    const base = parseFloat(document.getElementById('edit-f-base-salary').value) || 0;
    const stdDays = parseFloat(document.getElementById('edit-f-std-days').value) || 26.0;
    const dailyRate = stdDays > 0 ? Math.round(base / stdDays) : 0;
    document.getElementById('edit-f-daily-rate').value = dailyRate;

    const daysX = parseFloat(document.getElementById('edit-f-days-x').value) || 0;
    // Lương ngày công = Lương/ngày * Ngày công (đủ ngày chuẩn thì = đúng Lương cơ bản)
    const byDays = (daysX === stdDays) ? Math.round(base) : Math.round(dailyRate * daysX);
    document.getElementById('edit-f-salary-by-days').value = byDays;

    // Tự cập nhật tiền dạy thế tháng 11 nếu đang bật
    const editSubBox = document.getElementById('edit-nov-substitute-box');
    if (editSubBox && editSubBox.style.display !== 'none') {
      const subDays = parseFloat(document.getElementById('edit-f-sub-days')?.value || '0') || 0;
      if (document.getElementById('edit-f-sub-pay')) {
        document.getElementById('edit-f-sub-pay').value = Math.round(dailyRate * subDays);
      }
    }
  } else {
    const diffToggle = document.getElementById('edit-h-diff-rates-toggle');
    if (diffToggle && diffToggle.checked) {
      calcEditDiffRatesLive();
      return;
    }
    const splitBox = document.getElementById('edit-h-split-box');
    if (splitBox && splitBox.style.display !== 'none') {
      calcEditSplitLive();
      return;
    }
    const rawSlots = String(document.getElementById('edit-h-slots').value || '0').replace(',', '.');
    const slots = parseFloat(rawSlots) || 0;
    const rate = parseFloat(document.getElementById('edit-h-rate').value) || 120000;
    document.getElementById('edit-h-salary-by-slots').value = Math.round(slots * rate);

    const empId = document.getElementById('edit-emp-id').value;
    const item = payrollList.find(p => (p.employee_id || p.id) == empId);
    const boardRate = parseFloat(item?.effective_boarding_rate || item?.boarding_allowance || 30000) || 30000;
    const bDays = parseInt(document.getElementById('edit-h-boarding-days').value) || 0;
    document.getElementById('edit-h-boarding-pay').value = Math.round(bDays * boardRate);
  }
  calcEditLiveNet();
};

function updateEditSplitSubtotalsDisplay() {
  const pSlots = parseFloat(String(document.getElementById('edit-h-prob-slots')?.value || '0').replace(',', '.')) || 0;
  const oSlots = parseFloat(String(document.getElementById('edit-h-off-slots')?.value || '0').replace(',', '.')) || 0;
  const pRate = parseFloat(document.getElementById('edit-h-probation-rate')?.value || '120000') || 120000;
  const oRate = parseFloat(document.getElementById('edit-h-official-rate')?.value || '150000') || 150000;
  const pBDays = parseInt(document.getElementById('edit-h-prob-board-days')?.value || '0', 10) || 0;
  const oBDays = parseInt(document.getElementById('edit-h-off-board-days')?.value || '0', 10) || 0;
  const pBRate = parseFloat(document.getElementById('edit-h-prob-board-rate')?.value || '270000') || 0;
  const oBRate = parseFloat(document.getElementById('edit-h-off-board-rate')?.value || '350000') || 0;

  const pSub = Math.round(pSlots * pRate) + Math.round(pBDays * pBRate);
  const oSub = Math.round(oSlots * oRate) + Math.round(oBDays * oBRate);
  if (document.getElementById('edit-h-prob-subtotal')) {
    document.getElementById('edit-h-prob-subtotal').textContent = utils.formatCurrency(pSub);
  }
  if (document.getElementById('edit-h-off-subtotal')) {
    document.getElementById('edit-h-off-subtotal').textContent = utils.formatCurrency(oSub);
  }
  return { pSlots, oSlots, pRate, oRate, pBDays, oBDays, pBRate, oBRate, pSub, oSub };
}

window.calcEditSplitLive = function() {
  const splitBox = document.getElementById('edit-h-split-box');
  if (!splitBox || splitBox.style.display === 'none') return;
  const s = updateEditSplitSubtotalsDisplay();
  const totalSlots = Math.round((s.pSlots + s.oSlots) * 100) / 100;
  const salaryBySlots = Math.round(s.pSlots * s.pRate) + Math.round(s.oSlots * s.oRate);
  const totalBoardDays = s.pBDays + s.oBDays;
  const boardingPay = Math.round(s.pBDays * s.pBRate) + Math.round(s.oBDays * s.oBRate);

  document.getElementById('edit-h-slots').value = totalSlots;
  document.getElementById('edit-h-salary-by-slots').value = salaryBySlots;
  document.getElementById('edit-h-boarding-days').value = totalBoardDays;
  document.getElementById('edit-h-boarding-pay').value = boardingPay;
  calcEditLiveNet();
};

window.toggleEditFixedHourlyBox = function(checked) {
  const box = document.getElementById('edit-f-hourly-box');
  if (box) box.style.display = checked ? 'grid' : 'none';
  if (!checked) {
    if (document.getElementById('edit-f-hourly-slots')) document.getElementById('edit-f-hourly-slots').value = 0;
    if (document.getElementById('edit-f-salary-by-slots')) document.getElementById('edit-f-salary-by-slots').value = 0;
  } else {
    calcEditFixedHourlyLive();
  }
  calcEditLiveNet();
};

window.calcEditFixedHourlyLive = function() {
  const rawSlots = String(document.getElementById('edit-f-hourly-slots')?.value || '0').replace(',', '.');
  const slots = parseFloat(rawSlots) || 0;
  const rate = parseFloat(document.getElementById('edit-f-hourly-rate')?.value || '150000') || 150000;
  if (document.getElementById('edit-f-salary-by-slots')) {
    document.getElementById('edit-f-salary-by-slots').value = Math.round(slots * rate);
  }
  calcEditLiveNet();
};

window.calcAddFixedHourlyLive = function() {
  const rawSlots = String(document.getElementById('add-f-hourly-slots')?.value || '0').replace(',', '.');
  const slots = parseFloat(rawSlots) || 0;
  const rate = parseFloat(document.getElementById('add-f-hourly-rate')?.value || '150000') || 150000;
  if (document.getElementById('add-f-salary-by-slots')) {
    document.getElementById('add-f-salary-by-slots').value = Math.round(slots * rate);
  }
  calcAddLive();
};

window.calcEditOtLive = function() {
  const rawOt = String(document.getElementById('edit-f-ot-hours').value || '0').replace(',', '.');
  const otSlots = parseFloat(rawOt) || 0;
  const empId = document.getElementById('edit-emp-id').value;
  const item = payrollList.find(p => (p.employee_id || p.id) == empId);
  const otRate = item ? (parseFloat(item.overtime_rate || item.emp_overtime_rate) || 100000) : 100000;
  const otPay = Math.round(otSlots * otRate);
  document.getElementById('edit-f-ot-pay').value = otPay;
  calcEditLiveNet();
};

window.calcAddOtLive = function() {
  const rawOt = String(document.getElementById('add-f-ot-hours').value || '0').replace(',', '.');
  const otSlots = parseFloat(rawOt) || 0;
  const select = document.getElementById('add-emp-select');
  const empId = select ? select.value : null;
  const emp = allBranchEmployees.find(e => e.id == empId);
  const otRate = emp ? (parseFloat(emp.overtime_rate) || 100000) : 100000;
  const otPay = Math.round(otSlots * otRate);
  document.getElementById('add-f-ot-pay').value = otPay;
  calcAddLive();
};

window.calcEditSubLive = function() {
  const dailyRate = parseFloat(document.getElementById('edit-f-daily-rate')?.value || '0') || 0;
  const subDays = parseFloat(document.getElementById('edit-f-sub-days')?.value || '0') || 0;
  if (document.getElementById('edit-f-sub-pay')) {
    document.getElementById('edit-f-sub-pay').value = subDays > 0 ? Math.round(dailyRate * subDays) : 0;
  }
  calcEditLiveNet();
};

window.calcAddSubLive = function() {
  const base = parseFloat(document.getElementById('add-f-base-salary')?.value || '0') || 0;
  const stdDays = parseFloat(document.getElementById('add-f-std-days')?.value || '26') || 26;
  const dailyRate = stdDays > 0 ? Math.round(base / stdDays) : 0;
  const subDays = parseFloat(document.getElementById('add-f-sub-days')?.value || '0') || 0;
  if (document.getElementById('add-f-sub-pay')) {
    document.getElementById('add-f-sub-pay').value = subDays > 0 ? Math.round(dailyRate * subDays) : 0;
  }
  calcAddLive();
};

window.calcEditLiveNet = function() {
  const salaryType = document.getElementById('edit-salary-type').value;
  let totalIncome = 0;

  if (salaryType === 'FIXED') {
    const byDays = parseFloat(document.getElementById('edit-f-salary-by-days').value) || 0;
    const subBox = document.getElementById('edit-nov-substitute-box');
    const subPay = (subBox && subBox.style.display !== 'none') ? (parseFloat(document.getElementById('edit-f-sub-pay')?.value || '0') || 0) : 0;
    const hToggle = document.getElementById('edit-f-hourly-toggle');
    const bySlots = (hToggle && hToggle.checked) ? (parseFloat(document.getElementById('edit-f-salary-by-slots')?.value || '0') || 0) : 0;
    const ot = parseFloat(document.getElementById('edit-f-ot-pay').value) || 0;
    const board = parseFloat(document.getElementById('edit-f-boarding-pay').value) || 0;
    const att = parseFloat(document.getElementById('edit-f-att-allowance').value) || 0;
    const eff = parseFloat(document.getElementById('edit-f-efficiency')?.value || '0') || 0;
    const lunch = parseFloat(document.getElementById('edit-f-lunch-pay').value) || 0;
    const travel = parseFloat(document.getElementById('edit-f-travel-pay').value) || 0;
    totalIncome = byDays + subPay + bySlots + ot + board + att + eff + lunch + travel;
  } else {
    const bySlots = parseFloat(document.getElementById('edit-h-salary-by-slots').value) || 0;
    const board = parseFloat(document.getElementById('edit-h-boarding-pay').value) || 0;
    const empId = document.getElementById('edit-emp-id').value;
    const curItem = payrollList.find(p => (p.employee_id || p.id) == empId);
    const legacyAtt = parseFloat(curItem?.attendance_allowance || 0);
    const legacyEff = parseFloat(curItem?.efficiency_bonus || 0);
    const legacyTravel = parseFloat(curItem?.travel_allowance || 0);
    totalIncome = bySlots + board + legacyAtt + legacyEff + legacyTravel;
  }

  const bonus = parseFloat(document.getElementById('edit-bonus').value) || 0;
  const deductions = parseFloat(document.getElementById('edit-deductions').value) || 0;
  const uniformBox = document.getElementById('edit-nov-uniform-box');
  const uniformFee = (uniformBox && uniformBox.style.display !== 'none') ? (parseFloat(document.getElementById('edit-uniform-fee')?.value || '0') || 0) : 0;

  const customItems = getEditCustomItemsFromDom();
  let customAdd = 0;
  let customDeduct = 0;
  customItems.forEach(ci => {
    if (ci.type === 'deduct') customDeduct += ci.amount;
    else customAdd += ci.amount;
  });

  totalIncome += bonus + uniformFee + customAdd;
  const net = Math.max(0, totalIncome - deductions - customDeduct);
  document.getElementById('edit-display-net').textContent = utils.formatCurrency(net);
};

async function submitEditPayroll() {
  const empId = document.getElementById('edit-emp-id').value;
  const salaryType = document.getElementById('edit-salary-type').value;
  const curItem = payrollList.find(p => (p.employee_id || p.id) == empId);

  const uniformBox = document.getElementById('edit-nov-uniform-box');
  const payload = {
    employee_id: parseInt(empId),
    salary_type: salaryType,
    month: currentMonth,
    year: currentYear,
    bonus: parseFloat(document.getElementById('edit-bonus').value) || 0,
    deductions: parseFloat(document.getElementById('edit-deductions').value) || 0,
    uniform_fee: (parseInt(currentMonth, 10) === 11 && uniformBox && uniformBox.style.display !== 'none')
      ? (parseFloat(document.getElementById('edit-uniform-fee')?.value || '0') || 0)
      : 0,
    custom_items: getEditCustomItemsFromDom(),
    director_review: document.getElementById('edit-director-review').value.trim(),
    note: document.getElementById('edit-note').value.trim()
  };

  if (salaryType === 'FIXED') {
    const subBox = document.getElementById('edit-nov-substitute-box');
    const hasSubBox = parseInt(currentMonth, 10) === 11 && subBox && subBox.style.display !== 'none';
    payload.base_salary = parseFloat(document.getElementById('edit-f-base-salary').value) || 0;
    if (document.getElementById('edit-f-probation-salary')) {
      payload.probation_salary = parseFloat(document.getElementById('edit-f-probation-salary').value) || 0;
    }
    if (document.getElementById('edit-f-official-salary')) {
      payload.official_salary = parseFloat(document.getElementById('edit-f-official-salary').value) || (payload.base_salary || 0);
    }
    payload.standard_work_days = parseFloat(document.getElementById('edit-f-std-days').value) || 26.0;
    payload.daily_salary_rate = parseFloat(document.getElementById('edit-f-daily-rate').value) || 0;
    payload.total_days_x = parseFloat(document.getElementById('edit-f-days-x').value) || 0;
    payload.salary_by_days = parseFloat(document.getElementById('edit-f-salary-by-days').value) || 0;
    payload.substitute_days = hasSubBox ? (parseFloat(document.getElementById('edit-f-sub-days')?.value || '0') || 0) : 0;
    payload.substitute_pay = hasSubBox ? (parseFloat(document.getElementById('edit-f-sub-pay')?.value || '0') || 0) : 0;
    const rawOt = String(document.getElementById('edit-f-ot-hours').value || '0').replace(',', '.');
    payload.ot_count = parseFloat(rawOt) || 0;
    payload.total_ot_hours = payload.ot_count * 1.5;
    payload.ot_pay = parseFloat(document.getElementById('edit-f-ot-pay').value) || 0;
    const hToggle = document.getElementById('edit-f-hourly-toggle');
    if (hToggle && hToggle.checked) {
      const rawHSlots = String(document.getElementById('edit-f-hourly-slots')?.value || '0').replace(',', '.');
      payload.total_slots = parseFloat(rawHSlots) || 0;
      payload.hourly_rate = parseFloat(document.getElementById('edit-f-hourly-rate')?.value || '150000') || 150000;
      payload.salary_by_slots = parseFloat(document.getElementById('edit-f-salary-by-slots')?.value || '0') || 0;
    } else {
      payload.total_slots = 0;
      payload.hourly_rate = 0;
      payload.salary_by_slots = 0;
    }
    payload.boarding_pay = parseFloat(document.getElementById('edit-f-boarding-pay').value) || 0;
    payload.attendance_allowance = parseFloat(document.getElementById('edit-f-att-allowance').value) || 0;
    payload.efficiency_bonus = parseFloat(document.getElementById('edit-f-efficiency')?.value || '0') || 0;
    payload.lunch_allowance = parseFloat(document.getElementById('edit-f-lunch-pay').value) || 0;
    payload.travel_allowance = parseFloat(document.getElementById('edit-f-travel-pay').value) || 0;
  } else {
    const diffToggle = document.getElementById('edit-h-diff-rates-toggle');
    const useDiffRates = Boolean(diffToggle && diffToggle.checked);
    payload.has_diff_rates = useDiffRates;

    if (useDiffRates) {
      payload.morning_slots = parseFloat(String(document.getElementById('edit-h-morning-slots').value || '0').replace(',', '.')) || 0;
      payload.evening_slots = parseFloat(String(document.getElementById('edit-h-evening-slots').value || '0').replace(',', '.')) || 0;
      payload.morning_rate = parseFloat(document.getElementById('edit-h-morning-rate').value || '120000') || 120000;
      payload.evening_rate = parseFloat(document.getElementById('edit-h-evening-rate').value || '100000') || 100000;
      payload.total_slots = Math.round((payload.morning_slots + payload.evening_slots) * 100) / 100;
      payload.hourly_rate = payload.evening_rate;
    } else {
      const rawSlots = String(document.getElementById('edit-h-slots').value || '0').replace(',', '.');
      payload.total_slots = parseFloat(rawSlots) || 0;
      payload.hourly_rate = parseFloat(document.getElementById('edit-h-rate').value) || 120000;
    }

    payload.probation_hourly_rate = parseFloat(document.getElementById('edit-h-probation-rate').value) || 0;
    payload.official_hourly_rate = parseFloat(document.getElementById('edit-h-official-rate').value) || 0;
    payload.salary_by_slots = parseFloat(document.getElementById('edit-h-salary-by-slots').value) || 0;
    payload.total_boarding_days = parseInt(document.getElementById('edit-h-boarding-days').value) || 0;
    payload.boarding_pay = parseFloat(document.getElementById('edit-h-boarding-pay').value) || 0;
    payload.attendance_allowance = parseFloat(curItem?.attendance_allowance || 0);
    payload.efficiency_bonus = parseFloat(curItem?.efficiency_bonus || 0);
    payload.travel_allowance = parseFloat(curItem?.travel_allowance || 0);

    const splitBox = document.getElementById('edit-h-split-box');
    if (!useDiffRates && splitBox && splitBox.style.display !== 'none') {
      payload.probation_slots = parseFloat(String(document.getElementById('edit-h-prob-slots').value || '0').replace(',', '.')) || 0;
      payload.official_slots = parseFloat(String(document.getElementById('edit-h-off-slots').value || '0').replace(',', '.')) || 0;
      payload.probation_boarding_days = parseInt(document.getElementById('edit-h-prob-board-days').value || '0', 10) || 0;
      payload.official_boarding_days = parseInt(document.getElementById('edit-h-off-board-days').value || '0', 10) || 0;
      payload.probation_boarding_rate = parseFloat(document.getElementById('edit-h-prob-board-rate').value || '0') || 0;
      payload.official_boarding_rate = parseFloat(document.getElementById('edit-h-off-board-rate').value || '0') || 0;
      payload.probation_end_date = document.getElementById('edit-h-prob-end-date')?.value || '';
    }
  }

  utils.showToast('Đang lưu thông số lương...', 'info');
  const res = await api.put('payroll.php', payload);

  if (res.status === 'success') {
    utils.showToast('Đã cập nhật bảng lương thành công!', 'success');
    closeEditPayrollModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi cập nhật bảng lương', 'error');
  }
}

// =========================================================================
// 2. CHỨC NĂNG THÊM DÒNG TÍNH LƯƠNG THỦ CÔNG
// =========================================================================
window.openAddPayrollModal = async function() {
  utils.showToast('Đang tải danh sách giáo viên...', 'info');

  const res = await api.get('employees.php', {
    branch_id: currentBranchId,
    salary_type: currentSalaryType
  });

  if (res.status === 'success' && res.data) {
    allBranchEmployees = Array.isArray(res.data) ? res.data : (res.data.employees || []);
    const select = document.getElementById('add-emp-select');
    select.innerHTML = `<option value="">-- Chọn giáo viên thuộc ${currentBranchId === 1 ? 'Càng Long' : 'Tân Nhựt'} --</option>`;

    allBranchEmployees.forEach(emp => {
      // Đánh dấu nếu đã có trong bảng lương tháng này
      const exists = payrollList.some(p => (p.employee_id || p.id) == emp.id);
      select.innerHTML += `<option value="${emp.id}">${emp.employee_code} - ${emp.full_name} (${emp.position || 'GV'}) ${exists ? '— (Đã có trong bảng lương)' : ''}</option>`;
    });

    // Reset các ô nhập
    document.getElementById('add-fields-fixed').style.display = 'none';
    document.getElementById('add-fields-hourly').style.display = 'none';
    document.getElementById('add-fields-common').style.display = 'none';
    document.getElementById('add-banner-net').style.display = 'none';
    document.getElementById('add-group-review').style.display = 'none';
    if (document.getElementById('add-group-note')) document.getElementById('add-group-note').style.display = 'none';

    document.getElementById('add-payroll-modal').classList.add('active');
    utils.initIcons();
  } else {
    utils.showToast('Không tải được danh sách nhân sự', 'error');
  }
};

window.closeAddPayrollModal = function() {
  document.getElementById('add-payroll-modal').classList.remove('active');
};

window.onSelectAddEmployee = function(empId) {
  if (!empId) {
    document.getElementById('add-fields-fixed').style.display = 'none';
    document.getElementById('add-fields-hourly').style.display = 'none';
    document.getElementById('add-fields-common').style.display = 'none';
    document.getElementById('add-banner-net').style.display = 'none';
    document.getElementById('add-group-review').style.display = 'none';
    return;
  }

  const emp = allBranchEmployees.find(e => e.id == empId);
  if (!emp) return;

  document.getElementById('add-fields-common').style.display = 'block';
  document.getElementById('add-banner-net').style.display = 'flex';
  document.getElementById('add-group-review').style.display = 'block';
  document.getElementById('add-director-review').value = emp.notes || '';

  if (emp.salary_type === 'FIXED') {
    document.getElementById('add-fields-fixed').style.display = 'block';
    document.getElementById('add-fields-hourly').style.display = 'none';

    const stdDays = utils.calcStandardWorkDays(emp, currentMonth, currentYear, 26);
    document.getElementById('add-f-base-salary').value = emp.base_salary || 5500000;
    document.getElementById('add-f-std-days').value = stdDays;
    document.getElementById('add-f-days-x').value = stdDays;
    document.getElementById('add-f-ot-hours').value = 0;
    document.getElementById('add-f-ot-pay').value = 0;
    document.getElementById('add-f-boarding-pay').value = emp.boarding_allowance || 0;
    document.getElementById('add-f-att-pay').value = emp.attendance_allowance || 0;
    document.getElementById('add-f-travel-pay').value = emp.travel_allowance || 0;

    const showAddSub = utils.isSubstituteEmployeeNov(emp, currentMonth);
    if (document.getElementById('add-nov-substitute-box')) document.getElementById('add-nov-substitute-box').style.display = showAddSub ? 'grid' : 'none';
    if (document.getElementById('add-f-sub-days')) document.getElementById('add-f-sub-days').value = 0;
    if (document.getElementById('add-f-sub-pay')) document.getElementById('add-f-sub-pay').value = 0;

    const showAddDual = emp.has_hourly_work == 1;
    if (document.getElementById('add-f-hourly-box')) document.getElementById('add-f-hourly-box').style.display = showAddDual ? 'grid' : 'none';
    if (document.getElementById('add-f-hourly-slots')) document.getElementById('add-f-hourly-slots').value = 0;
    if (document.getElementById('add-f-hourly-rate')) document.getElementById('add-f-hourly-rate').value = parseFloat(emp.hourly_rate || 0) > 0 ? emp.hourly_rate : 150000;
    if (document.getElementById('add-f-salary-by-slots')) document.getElementById('add-f-salary-by-slots').value = 0;
  } else {
    document.getElementById('add-fields-fixed').style.display = 'none';
    document.getElementById('add-fields-hourly').style.display = 'block';
    if (document.getElementById('add-nov-substitute-box')) document.getElementById('add-nov-substitute-box').style.display = 'none';

    document.getElementById('add-h-slots').value = 10;
    document.getElementById('add-h-rate').value = emp.hourly_rate || 120000;
    document.getElementById('add-h-probation-rate').value = emp.probation_hourly_rate || '';
    document.getElementById('add-h-official-rate').value = emp.official_hourly_rate || '';
    document.getElementById('add-h-boarding-days').value = 0;
    document.getElementById('add-h-boarding-pay').value = 0;
  }

  const showAddUniform = utils.isUniformEmployeeNov(emp, currentMonth);
  if (document.getElementById('add-nov-uniform-box')) document.getElementById('add-nov-uniform-box').style.display = showAddUniform ? 'block' : 'none';
  if (document.getElementById('add-uniform-fee')) document.getElementById('add-uniform-fee').value = 0;

  calcAddLive();
};

window.calcAddLive = function() {
  const empId = document.getElementById('add-emp-select').value;
  const emp = allBranchEmployees.find(e => e.id == empId);
  if (!emp) return;

  let totalIncome = 0;
  if (emp.salary_type === 'FIXED') {
    const base = parseFloat(document.getElementById('add-f-base-salary').value) || 0;
    const stdDays = parseFloat(document.getElementById('add-f-std-days').value) || 26.0;
    const dailyRate = stdDays > 0 ? Math.round(base / stdDays) : 0;
    const daysX = parseFloat(document.getElementById('add-f-days-x').value) || 0;
    const byDays = (daysX === stdDays) ? Math.round(base) : Math.round(dailyRate * daysX);
    const addSubBox = document.getElementById('add-nov-substitute-box');
    const subPay = (addSubBox && addSubBox.style.display !== 'none') ? (parseFloat(document.getElementById('add-f-sub-pay')?.value || '0') || 0) : 0;
    const addDualBox = document.getElementById('add-f-hourly-box');
    const dualSlotPay = (addDualBox && addDualBox.style.display !== 'none') ? (parseFloat(document.getElementById('add-f-salary-by-slots')?.value || '0') || 0) : 0;
    const ot = parseFloat(document.getElementById('add-f-ot-pay').value) || 0;
    const board = parseFloat(document.getElementById('add-f-boarding-pay').value) || 0;
    const att = parseFloat(document.getElementById('add-f-att-pay').value) || 0;
    const travel = parseFloat(document.getElementById('add-f-travel-pay').value) || 0;
    const isTanNhut = parseInt(emp.branch_id) === 2;
    const hasLunch = !isTanNhut && emp.has_lunch_allowance !== 0 && emp.has_lunch_allowance !== '0';
    const lunch = hasLunch ? Math.round(daysX * 25000) : 0;
    totalIncome = byDays + subPay + dualSlotPay + ot + board + att + lunch + travel;
  } else {
    const rawSlots = String(document.getElementById('add-h-slots').value || '0').replace(',', '.');
    const slots = parseFloat(rawSlots) || 0;
    const rate = parseFloat(document.getElementById('add-h-rate').value) || 120000;
    const board = parseFloat(document.getElementById('add-h-boarding-pay').value) || 0;
    totalIncome = Math.round(slots * rate) + board;
  }

  const bonus = parseFloat(document.getElementById('add-bonus').value) || 0;
  const deductions = parseFloat(document.getElementById('add-deductions').value) || 0;
  const addUBox = document.getElementById('add-nov-uniform-box');
  const uniformFee = (addUBox && addUBox.style.display !== 'none') ? (parseFloat(document.getElementById('add-uniform-fee')?.value || '0') || 0) : 0;
  totalIncome += bonus + uniformFee;
  const net = Math.max(0, totalIncome - deductions);
  document.getElementById('add-display-net').textContent = utils.formatCurrency(net);
};

async function submitAddPayroll() {
  const empId = document.getElementById('add-emp-select').value;
  if (!empId) {
    utils.showToast('Vui lòng chọn giáo viên cần thêm', 'warning');
    return;
  }

  const emp = allBranchEmployees.find(e => e.id == empId);
  if (!emp) return;

  const addUBox = document.getElementById('add-nov-uniform-box');
  const payload = {
    employee_id: parseInt(empId),
    salary_type: emp.salary_type,
    month: currentMonth,
    year: currentYear,
    bonus: parseFloat(document.getElementById('add-bonus').value) || 0,
    deductions: parseFloat(document.getElementById('add-deductions').value) || 0,
    uniform_fee: (parseInt(currentMonth, 10) === 11 && addUBox && addUBox.style.display !== 'none')
      ? (parseFloat(document.getElementById('add-uniform-fee')?.value || '0') || 0)
      : 0,
    director_review: document.getElementById('add-director-review').value.trim(),
    note: document.getElementById('add-note').value.trim()
  };

  if (emp.salary_type === 'FIXED') {
    const addSubBox = document.getElementById('add-nov-substitute-box');
    const hasAddSub = parseInt(currentMonth, 10) === 11 && addSubBox && addSubBox.style.display !== 'none';
    payload.base_salary = parseFloat(document.getElementById('add-f-base-salary').value) || 0;
    payload.standard_work_days = parseFloat(document.getElementById('add-f-std-days').value) || 26.0;
    payload.total_days_x = parseFloat(document.getElementById('add-f-days-x').value) || 0;
    payload.substitute_days = hasAddSub ? (parseFloat(document.getElementById('add-f-sub-days')?.value || '0') || 0) : 0;
    payload.substitute_pay = hasAddSub ? (parseFloat(document.getElementById('add-f-sub-pay')?.value || '0') || 0) : 0;
    const rawOt = String(document.getElementById('add-f-ot-hours').value || '0').replace(',', '.');
    payload.ot_count = parseFloat(rawOt) || 0;
    payload.total_ot_hours = payload.ot_count * 1.5;
    payload.ot_pay = parseFloat(document.getElementById('add-f-ot-pay').value) || 0;
    const addDualBox = document.getElementById('add-f-hourly-box');
    if (addDualBox && addDualBox.style.display !== 'none') {
      const rawAddSlots = String(document.getElementById('add-f-hourly-slots')?.value || '0').replace(',', '.');
      payload.total_slots = parseFloat(rawAddSlots) || 0;
      payload.hourly_rate = parseFloat(document.getElementById('add-f-hourly-rate')?.value || '150000') || 150000;
      payload.salary_by_slots = parseFloat(document.getElementById('add-f-salary-by-slots')?.value || '0') || 0;
    }
    payload.boarding_pay = parseFloat(document.getElementById('add-f-boarding-pay').value) || 0;
    payload.attendance_allowance = parseFloat(document.getElementById('add-f-att-pay').value) || 0;
    payload.travel_allowance = parseFloat(document.getElementById('add-f-travel-pay').value) || 0;
  } else {
    const rawSlots = String(document.getElementById('add-h-slots').value || '0').replace(',', '.');
    payload.total_slots = parseFloat(rawSlots) || 0;
    payload.hourly_rate = parseFloat(document.getElementById('add-h-rate').value) || 120000;
    payload.probation_hourly_rate = parseFloat(document.getElementById('add-h-probation-rate').value) || 0;
    payload.official_hourly_rate = parseFloat(document.getElementById('add-h-official-rate').value) || 0;
    payload.total_boarding_days = parseInt(document.getElementById('add-h-boarding-days').value) || 0;
    payload.boarding_pay = parseFloat(document.getElementById('add-h-boarding-pay').value) || 0;
  }

  utils.showToast('Đang thêm giáo viên vào bảng lương...', 'info');
  const res = await api.post('payroll.php', payload);

  if (res.status === 'success') {
    utils.showToast('Đã thêm giáo viên vào bảng lương thành công!', 'success');
    closeAddPayrollModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi thêm giáo viên vào bảng lương', 'error');
  }
}

// =========================================================================
// 3. CHỨC NĂNG XÓA DÒNG LƯƠNG
// =========================================================================
window.deletePayrollRow = async function(empId, empName) {
  const confirmMsg = `Bạn có chắc chắn muốn xóa bản ghi tính lương của giáo viên "${empName}" trong Tháng ${currentMonth}/${currentYear} không?\n\n(Lưu ý: Dòng này sẽ được xóa khỏi bảng lương tháng hiện tại).`;
  if (!confirm(confirmMsg)) return;

  utils.showToast('Đang xóa dòng tính lương...', 'info');
  const res = await api.delete('payroll.php', {
    employee_id: empId,
    month: currentMonth,
    year: currentYear
  });

  if (res.status === 'success') {
    utils.showToast(`Đã xóa thành công bảng lương của ${empName}!`, 'success');
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi xóa bảng lương', 'error');
  }
};

// =========================================================================
// 4. ĐIỀU CHỈNH NHANH THƯỞNG / CHUYÊN CẦN / KHẤU TRỪ
// =========================================================================
window.openAdjustmentModal = function(empId) {
  const item = payrollList.find(p => (p.employee_id || p.id) == empId);
  if (!item) return;

  const isHourly = (item.salary_type || currentSalaryType) === 'HOURLY';
  document.getElementById('adj-emp-id').value = empId;
  if (document.getElementById('adj-salary-type')) {
    document.getElementById('adj-salary-type').value = isHourly ? 'HOURLY' : 'FIXED';
  }
  document.getElementById('adj-emp-name').textContent = `Đánh Giá & Điều Chỉnh: ${item.full_name} (${item.employee_code})`;

  const attVal = parseFloat(item.attendance_allowance || 0);
  const effVal = parseFloat(item.efficiency_bonus || 0);
  const grpAtt = document.getElementById('adj-group-att');
  const grpEff = document.getElementById('adj-group-eff');
  if (grpAtt) grpAtt.style.display = (!isHourly || attVal > 0) ? '' : 'none';
  if (grpEff) grpEff.style.display = (!isHourly || effVal > 0) ? '' : 'none';

  document.getElementById('adj-attendance').value = attVal || '';
  if (document.getElementById('adj-efficiency')) {
    document.getElementById('adj-efficiency').value = effVal || '';
  }
  document.getElementById('adj-bonus').value = item.bonus || '';
  document.getElementById('adj-deductions').value = item.deductions || '';
  document.getElementById('adj-note').value = item.note || '';

  document.getElementById('adjustment-modal').classList.add('active');
};

window.closeAdjustmentModal = function() {
  document.getElementById('adjustment-modal').classList.remove('active');
};

async function saveAdjustment() {
  const empId = document.getElementById('adj-emp-id').value;
  const grpAtt = document.getElementById('adj-group-att');
  const grpEff = document.getElementById('adj-group-eff');
  const bonus = parseFloat(document.getElementById('adj-bonus').value) || 0;
  const deductions = parseFloat(document.getElementById('adj-deductions').value) || 0;
  const note = document.getElementById('adj-note').value.trim();

  const body = {
    employee_id: empId,
    month: currentMonth,
    year: currentYear,
    bonus: bonus,
    deductions: deductions,
    note: note
  };
  if (!grpAtt || grpAtt.style.display !== 'none') {
    body.attendance_allowance = parseFloat(document.getElementById('adj-attendance').value) || 0;
  }
  if (!grpEff || grpEff.style.display !== 'none') {
    body.efficiency_bonus = parseFloat(document.getElementById('adj-efficiency')?.value) || 0;
  }

  const res = await api.post('payroll.php?action=adjust', body);

  if (res.status === 'success') {
    utils.showToast('Đã lưu đánh giá & điều chỉnh lương thành công!', 'success');
    closeAdjustmentModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu điều chỉnh', 'error');
  }
}

// =========================================================================
// 5. CẤU HÌNH NHANH CHUYÊN CẦN CHO 1 GIÁO VIÊN (1-CHẠM)
// =========================================================================
window.openQuickAttendanceModal = function(empId, currentAtt, empName) {
  document.getElementById('quick-att-emp-id').value = empId;
  document.getElementById('quick-att-emp-name').textContent = empName;
  document.getElementById('quick-att-month-text').textContent = `Kỳ Lương Tháng ${currentMonth} / ${currentYear}`;
  document.getElementById('quick-att-amount').value = currentAtt || '';
  document.getElementById('quick-att-modal').classList.add('active');
  setTimeout(() => {
    document.getElementById('quick-att-amount')?.focus();
    document.getElementById('quick-att-amount')?.select();
  }, 100);
};

window.closeQuickAttendanceModal = function() {
  document.getElementById('quick-att-modal').classList.remove('active');
};

window.setQuickAttAmount = function(val) {
  document.getElementById('quick-att-amount').value = val;
};

window.saveQuickAttendance = async function() {
  const empId = document.getElementById('quick-att-emp-id').value;
  const att = parseFloat(document.getElementById('quick-att-amount').value) || 0;

  utils.showToast('Đang lưu chuyên cần...', 'info');
  const res = await api.post('payroll.php?action=adjust', {
    employee_id: empId,
    month: currentMonth,
    year: currentYear,
    attendance_allowance: att
  });

  if (res.status === 'success') {
    utils.showToast('Đã cập nhật tiền chuyên cần thành công!', 'success');
    closeQuickAttendanceModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu chuyên cần', 'error');
  }
};

// =========================================================================
// 6. CẤU HÌNH CHUYÊN CẦN HÀNG LOẠT TOÀN TRƯỜNG TRONG THÁNG
// =========================================================================
window.openBatchAttendanceModal = function() {
  document.getElementById('batch-att-title').textContent = `Cấu Hình Chuyên Cần — Tháng ${currentMonth}/${currentYear}`;
  const tbody = document.getElementById('batch-att-tbody');

  if (payrollList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 30px; color: var(--color-text-secondary);">Chưa có dữ liệu bảng lương tháng này. Hãy bấm <strong>"Tính Lại Tự Động"</strong> trước.</td></tr>`;
    document.getElementById('batch-att-modal').classList.add('active');
    return;
  }

  tbody.innerHTML = payrollList.map((item, idx) => {
    const empId = item.employee_id || item.id;
    const currentAtt = parseFloat(item.attendance_allowance || 0);
    const daysX = item.total_days_x || item.total_slots || 0;
    const unit = item.salary_type === 'FIXED' ? 'công' : 'ca';

    return `
      <tr>
        <td style="text-align: center; font-size: 12px; color: var(--color-text-secondary);">${idx + 1}</td>
        <td><strong style="color: var(--color-primary);">${item.employee_code}</strong></td>
        <td><strong>${item.full_name}</strong></td>
        <td><span style="font-size: 12px; color: var(--color-text-secondary);">${item.position || '-'}</span></td>
        <td style="text-align: center;"><span class="badge badge-info">${daysX} ${unit}</span></td>
        <td>
          <input type="number" step="50000" class="form-control batch-att-input" 
                 data-emp-id="${empId}" 
                 id="batch-input-${empId}" 
                 value="${currentAtt > 0 ? currentAtt : ''}" 
                 placeholder="0"
                 style="font-weight: 700; color: #1D4ED8; max-width: 150px;">
        </td>
        <td>
          <div style="display: flex; gap: 4px; flex-wrap: wrap;">
            <button type="button" class="btn btn-secondary btn-sm" style="padding: 2px 7px; font-size: 11px;" onclick="setBatchRowAmount(${empId}, 700000)">700k</button>
            <button type="button" class="btn btn-secondary btn-sm" style="padding: 2px 7px; font-size: 11px;" onclick="setBatchRowAmount(${empId}, 500000)">500k</button>
            <button type="button" class="btn btn-secondary btn-sm" style="padding: 2px 7px; font-size: 11px;" onclick="setBatchRowAmount(${empId}, 300000)">300k</button>
            <button type="button" class="btn btn-secondary btn-sm" style="padding: 2px 7px; font-size: 11px; color: #BE123C;" onclick="setBatchRowAmount(${empId}, 0)">0đ</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('batch-att-modal').classList.add('active');
  utils.initIcons();
};

window.closeBatchAttendanceModal = function() {
  document.getElementById('batch-att-modal').classList.remove('active');
};

window.setBatchRowAmount = function(empId, val) {
  const inp = document.getElementById(`batch-input-${empId}`);
  if (inp) {
    inp.value = val;
  }
};

window.saveBatchAttendance = async function() {
  const inputs = document.querySelectorAll('.batch-att-input');
  if (inputs.length === 0) return;

  utils.showToast('Đang lưu chuyên cần cho tất cả giáo viên...', 'info');
  let successCount = 0;

  for (const inp of inputs) {
    const empId = inp.getAttribute('data-emp-id');
    const att = parseFloat(inp.value) || 0;

    const res = await api.post('payroll.php?action=adjust', {
      employee_id: empId,
      month: currentMonth,
      year: currentYear,
      attendance_allowance: att
    });
    if (res.status === 'success') {
      successCount++;
    }
  }

  utils.showToast(`Đã cấu hình thành công chuyên cần cho ${successCount} giáo viên!`, 'success');
  closeBatchAttendanceModal();
  await loadPayroll();
};

// =========================================================================
// 7. THÊM / SỬA CỘT THÀNH PHẦN LƯƠNG TÙY CHỈNH (VD: PHÁT SINH...)
// =========================================================================
function renderCustomColTableRows(colName) {
  const tbody = document.getElementById('custom-col-tbody');
  if (!tbody) return;
  if (payrollList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 24px; color: var(--color-text-secondary);">Chưa có dữ liệu bảng lương tháng này. Hãy bấm <strong>"Tính Lại Tự Động"</strong> trước.</td></tr>`;
    return;
  }
  const key = (colName || '').trim().toLowerCase();
  tbody.innerHTML = payrollList.map((item, idx) => {
    const empId = item.employee_id || item.id;
    const empItems = parseItemCustomItems(item);
    const found = key ? empItems.find(x => x.name.toLowerCase() === key) : null;
    const amt = found ? found.amount : 0;
    return `
      <tr>
        <td style="text-align: center; font-size: 12px; color: var(--color-text-secondary);">${idx + 1}</td>
        <td><strong style="color: var(--color-primary);">${item.employee_code}</strong></td>
        <td><strong>${item.full_name}</strong></td>
        <td>
          <input type="number" step="10000" min="0" class="form-control batch-ci-input"
                 data-emp-id="${empId}"
                 value="${amt > 0 ? amt : ''}"
                 placeholder="0"
                 style="font-weight: 700; color: #5B21B6; max-width: 180px;">
        </td>
      </tr>
    `;
  }).join('');
}

window.openCustomColModal = function(presetName = '', presetType = 'add') {
  const nameInput = document.getElementById('custom-col-name');
  const typeSelect = document.getElementById('custom-col-type');
  document.getElementById('custom-col-modal-title').textContent = presetName
    ? `Chỉnh Sửa Cột "${presetName}" — Tháng ${currentMonth}/${currentYear}`
    : `Thêm Cột / Thành Phần Lương — Tháng ${currentMonth}/${currentYear}`;
  if (nameInput) nameInput.value = presetName || '';
  if (typeSelect) typeSelect.value = presetType === 'deduct' ? 'deduct' : 'add';
  renderCustomColTableRows(presetName);
  document.getElementById('custom-col-modal').classList.add('active');
  utils.initIcons();
  setTimeout(() => nameInput?.focus(), 80);
};

window.closeCustomColModal = function() {
  document.getElementById('custom-col-modal').classList.remove('active');
};

window.selectCustomColPreset = function(name, type) {
  const nameInput = document.getElementById('custom-col-name');
  const typeSelect = document.getElementById('custom-col-type');
  if (nameInput) nameInput.value = name;
  if (typeSelect) typeSelect.value = type === 'deduct' ? 'deduct' : 'add';
  renderCustomColTableRows(name);
};

window.onCustomColNameChange = function() {
  const name = document.getElementById('custom-col-name')?.value || '';
  renderCustomColTableRows(name);
};

window.saveBatchCustomColumn = async function() {
  const name = (document.getElementById('custom-col-name')?.value || '').trim();
  const type = document.getElementById('custom-col-type')?.value === 'deduct' ? 'deduct' : 'add';
  if (!name) {
    utils.showToast('Vui lòng nhập tên thành phần (VD: Phát sinh)', 'warning');
    document.getElementById('custom-col-name')?.focus();
    return;
  }

  const inputs = document.querySelectorAll('.batch-ci-input');
  const entries = [];
  inputs.forEach(inp => {
    const empId = parseInt(inp.getAttribute('data-emp-id'), 10);
    const amount = Math.max(0, Math.round(parseFloat(inp.value || '0') || 0));
    if (empId > 0) {
      entries.push({ employee_id: empId, amount, remove_if_zero: true });
    }
  });

  if (entries.length === 0) {
    utils.showToast('Chưa có giáo viên nào trong bảng lương tháng này', 'warning');
    return;
  }

  // Nếu tất cả đều nhập 0, giữ lại thành phần (0đ) cho người đầu tiên để cột vẫn hiển thị nếu người dùng muốn tạo cột sẵn
  const hasAnyPositive = entries.some(e => e.amount > 0);
  if (!hasAnyPositive && entries.length > 0) {
    entries[0].remove_if_zero = false;
  }

  utils.showToast(`Đang lưu cột "${name}"...`, 'info');
  const res = await api.post('payroll.php?action=batch_custom_item', {
    month: currentMonth,
    year: currentYear,
    name,
    type,
    entries
  });

  if (res.status === 'success') {
    utils.showToast(res.message || `Đã lưu cột "${name}" thành công!`, 'success');
    closeCustomColModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu cột thành phần', 'error');
  }
};

// =========================================================================
// 8. NHẬP NHANH 1 Ô THÀNH PHẦN TÙY CHỈNH (1-CHẠM)
// =========================================================================
window.openQuickCustomItemModal = function(empId, colName, colType, currentAmt, empName) {
  document.getElementById('quick-ci-emp-id').value = empId;
  document.getElementById('quick-ci-name').value = colName;
  document.getElementById('quick-ci-title').textContent = `Chỉnh Sửa "${colName}"`;
  document.getElementById('quick-ci-emp-name').textContent = empName;
  document.getElementById('quick-ci-col-label').textContent = `Cột: ${colName} • Kỳ Tháng ${currentMonth}/${currentYear}`;
  document.getElementById('quick-ci-type').value = colType === 'deduct' ? 'deduct' : 'add';
  document.getElementById('quick-ci-amount').value = currentAmt > 0 ? currentAmt : '';
  document.getElementById('quick-custom-item-modal').classList.add('active');
  setTimeout(() => {
    document.getElementById('quick-ci-amount')?.focus();
    document.getElementById('quick-ci-amount')?.select();
  }, 80);
};

window.closeQuickCustomItemModal = function() {
  document.getElementById('quick-custom-item-modal').classList.remove('active');
};

window.saveQuickCustomItem = async function() {
  const empId = parseInt(document.getElementById('quick-ci-emp-id').value, 10);
  const name = document.getElementById('quick-ci-name').value;
  const type = document.getElementById('quick-ci-type').value === 'deduct' ? 'deduct' : 'add';
  const amount = Math.max(0, Math.round(parseFloat(document.getElementById('quick-ci-amount').value || '0') || 0));

  utils.showToast(`Đang lưu "${name}"...`, 'info');
  const res = await api.post('payroll.php?action=upsert_custom_item', {
    employee_id: empId,
    month: currentMonth,
    year: currentYear,
    name,
    type,
    amount,
    remove_if_zero: true
  });

  if (res.status === 'success') {
    utils.showToast(`Đã cập nhật "${name}" thành công!`, 'success');
    closeQuickCustomItemModal();
    await loadPayroll();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu thành phần', 'error');
  }
};
