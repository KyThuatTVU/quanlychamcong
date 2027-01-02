/**
 * LOGIC TRANG QUẢN LÝ HỒ SƠ GIÁO VIÊN
 */

let currentBranchId = 1;
let currentSalaryTypeFilter = '';
let currentViewMode = localStorage.getItem('happykids_emp_view') || 'grid';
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
  return document.getElementById(type === 'HOURLY' ? 'emp-form-probation-end-date' : 'emp-form-fixed-probation-end-date')
      || document.getElementById('emp-form-probation-end-quick')
      || document.getElementById('emp-form-probation-end-tab4');
}

function syncAllStartDateInputs(val) {
  const v = val || '';
  ['emp-form-start-date', 'emp-form-start-date-quick'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.value !== v) el.value = v;
  });
}

function syncBothProbEndDateInputs(val) {
  const v = val || '';
  [
    'emp-form-probation-end-date',
    'emp-form-fixed-probation-end-date',
    'emp-form-probation-end-quick',
    'emp-form-probation-end-tab4'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.value !== v) el.value = v;
  });
  updateProbationTimelinePill();
}

function updateProbationTimelinePill() {
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  const probEnd = document.getElementById('emp-form-probation-end-quick')?.value
    || getActiveProbEndDateInput()?.value
    || (startDate ? addOneMonthStr(startDate) : '');
  const pill = document.getElementById('emp-probation-timeline-pill');
  const resetBtn = document.getElementById('btn-reset-prob-end');
  const hintEl = document.getElementById('emp-prob-end-auto-hint');

  const expectedAutoEnd = startDate ? addOneMonthStr(startDate) : '';
  const isCustom = Boolean(startDate && probEnd && expectedAutoEnd && probEnd !== expectedAutoEnd);

  if (resetBtn) {
    resetBtn.style.display = isCustom ? 'inline-block' : 'none';
  }
  if (hintEl) {
    hintEl.textContent = isCustom
      ? `Đang dùng ngày chỉnh tay (mặc định +1 tháng là ${utils.formatDate(expectedAutoEnd)})`
      : 'Tự động = Ngày vào làm + 1 tháng (VD: 25/12 → 25/01)';
  }
  if (!pill) return;

  if (!startDate && !probEnd) {
    pill.style.background = '#F4F8F6';
    pill.style.borderColor = '#CBE0D8';
    pill.style.color = '#566B65';
    pill.innerHTML = 'Chưa chọn ngày vào làm';
    return;
  }

  if (startDate && probEnd) {
    const offStart = addOneDayStr(probEnd);
    pill.style.background = '#ECF8F4';
    pill.style.borderColor = '#9BD4C3';
    pill.style.color = '#0B4D40';
    pill.innerHTML = `
      <div>
        <strong>Thử việc:</strong> ${utils.formatDate(startDate)} &rarr; <strong>${utils.formatDate(probEnd)}</strong><br>
        <span style="font-size:11px; color:#15803D;">Chính thức từ ngày ${utils.formatDate(offStart)}</span>
      </div>
    `;
  } else if (probEnd) {
    const offStart = addOneDayStr(probEnd);
    pill.style.background = '#FFFBEB';
    pill.style.borderColor = '#F4D58D';
    pill.style.color = '#92400E';
    pill.innerHTML = `Hết thử việc: <strong>${utils.formatDate(probEnd)}</strong> (CT từ ${utils.formatDate(offStart)})`;
  }
}

window.resetAutoProbationEndDate = function() {
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  probEndDateManuallyEdited = false;
  syncBothProbEndDateInputs(startDate ? addOneMonthStr(startDate) : '');
  updateEmpProbationPreview();
};

window.onEmpStartDateChange = function(sourceEl) {
  const startDate = sourceEl ? (sourceEl.value || '') : (document.getElementById('emp-form-start-date')?.value || document.getElementById('emp-form-start-date-quick')?.value || '');
  syncAllStartDateInputs(startDate);
  if (!startDate) {
    if (!probEndDateManuallyEdited) {
      syncBothProbEndDateInputs('');
    }
  } else if (!probEndDateManuallyEdited) {
    // Luôn tự động suy ra ngày kết thúc thử việc = Ngày vào làm + 1 tháng (VD: 25/12 -> 25/01)
    syncBothProbEndDateInputs(addOneMonthStr(startDate));
  }
  updateProbationTimelinePill();
  updateEmpProbationPreview();
  if (typeof updateHrCompletionBadge === 'function') updateHrCompletionBadge();
};

window.onEmpProbationEndDateManualChange = function(sourceType) {
  const map = {
    HOURLY: 'emp-form-probation-end-date',
    FIXED: 'emp-form-fixed-probation-end-date',
    QUICK: 'emp-form-probation-end-quick',
    TAB4: 'emp-form-probation-end-tab4'
  };
  const srcEl = document.getElementById(map[sourceType] || 'emp-form-fixed-probation-end-date');
  const val = srcEl?.value || '';
  const startDate = document.getElementById('emp-form-start-date')?.value || '';
  const autoEnd = startDate ? addOneMonthStr(startDate) : '';
  probEndDateManuallyEdited = Boolean(val && (!autoEnd || val !== autoEnd));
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

  // Chuyển chế độ hiển thị Lưới / Bảng (mặc định Lưới)
  document.getElementById('view-mode-grid')?.addEventListener('click', () => setEmployeeViewMode('grid'));
  document.getElementById('view-mode-table')?.addEventListener('click', () => setEmployeeViewMode('table'));
  applyEmployeeViewMode();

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

  // Binding gợi ý tiền tệ trực quan cho các ô nhập tiền
  utils.bindCurrencyHint('emp-form-base-salary', 'preview-base-salary', '/ tháng');
  utils.bindCurrencyHint('emp-form-travel-rate', 'preview-travel-rate');
  utils.bindCurrencyHint('emp-form-efficiency-bonus', 'preview-eff-bonus');
  utils.bindCurrencyHint('emp-form-ot-rate', 'preview-ot-rate', '/ ca');
  utils.bindCurrencyHint('emp-form-hourly-rate', 'preview-hourly-rate', '/ ca');
  utils.bindCurrencyHint('emp-form-hourly-travel-rate', 'preview-hourly-travel');

  // Nút tự động nhảy mã tiếp theo (GV / NV) không trùng từ CSDL
  document.getElementById('btn-regen-emp-code')?.addEventListener('click', () => {
    empCodeManuallyEdited = false;
    fetchNextEmployeeCode(true, currentCodePrefix);
  });

  // Đánh dấu nếu người dùng gõ tay mã tùy chỉnh & đồng bộ thẻ hồ sơ bên trái
  document.getElementById('emp-form-code')?.addEventListener('input', () => {
    empCodeManuallyEdited = true;
    updateHrDossierSidebar();
  });
  document.getElementById('emp-form-name')?.addEventListener('input', updateHrDossierSidebar);
  document.getElementById('emp-form-status')?.addEventListener('change', updateHrDossierSidebar);

  // Tự động nhận diện nhóm GV / NV theo Vị trí công việc & Bộ phận khi thêm mới
  document.getElementById('emp-form-position')?.addEventListener('input', () => {
    autoSyncPrefixFromJobFields();
    updateHrDossierSidebar();
  });
  document.getElementById('hr-department')?.addEventListener('change', () => {
    autoSyncPrefixFromJobFields();
    updateHrDossierSidebar();
  });

  // Nút Sắp xếp & chuẩn hóa lại mã số nhân sự
  document.getElementById('btn-reorder-emp-codes')?.addEventListener('click', openReorderCodesModal);
  document.getElementById('btn-confirm-reorder-codes')?.addEventListener('click', confirmReorderCodes);

  // Nút xác nhận trong modal xử lý nghỉ việc / xóa
  document.getElementById('btn-confirm-resign')?.addEventListener('click', confirmResignEmployee);
  document.getElementById('btn-confirm-permanent-delete')?.addEventListener('click', confirmPermanentDeleteEmployee);

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());

  await loadEmployees();
});

let currentCodePrefix = 'GV';
let empCodeManuallyEdited = false;

function inferPrefixFromText(position = '', department = '') {
  const txt = `${position} ${department}`.toLowerCase();
  const nvKeywords = [
    'nhân viên', 'quản lý', 'kế toán', 'hành chính', 'nhân sự',
    'tư vấn', 'tuyển sinh', 'chăm sóc', 'cskh', 'văn phòng',
    'giám đốc', 'kỹ thuật', 'bảo vệ', 'tạp vụ', 'lễ tân'
  ];
  for (const kw of nvKeywords) {
    if (txt.includes(kw)) return 'NV';
  }
  return 'GV';
}

function updatePrefixSwitchUI(prefix) {
  currentCodePrefix = prefix === 'NV' ? 'NV' : 'GV';
  document.querySelectorAll('#emp-code-prefix-switch .hr-prefix-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.prefix === currentCodePrefix);
  });
}

window.selectEmpCodePrefix = function(prefix, showToast = false) {
  const normalized = prefix === 'NV' ? 'NV' : 'GV';
  updatePrefixSwitchUI(normalized);
  empCodeManuallyEdited = false;
  fetchNextEmployeeCode(showToast, normalized);
};

function autoSyncPrefixFromJobFields() {
  // Chỉ tự nhảy mã khi đang thêm mới và người dùng chưa tự sửa tay mã số
  if (document.getElementById('emp-form-id')?.value) return;
  if (empCodeManuallyEdited) return;
  const pos = document.getElementById('emp-form-position')?.value || '';
  const dept = document.getElementById('hr-department')?.value || '';
  if (!pos.trim() && !dept.trim()) return;
  const inferred = inferPrefixFromText(pos, dept);
  if (inferred !== currentCodePrefix) {
    updatePrefixSwitchUI(inferred);
    fetchNextEmployeeCode(false, inferred);
  }
}

// Gọi Backend đối chiếu CSDL và tự động nhảy mã tiếp theo (GV / NV) chưa trùng
async function fetchNextEmployeeCode(showToast = false, prefixOverride = null) {
  const codeInput = document.getElementById('emp-form-code');
  const hintEl = document.getElementById('emp-code-auto-hint');
  const accUserInput = document.getElementById('emp-acc-username');
  const regenBtn = document.getElementById('btn-regen-emp-code');
  const usePrefix = prefixOverride || currentCodePrefix || 'GV';

  if (hintEl) hintEl.textContent = `Đang tự nhảy mã ${usePrefix} từ CSDL...`;
  if (regenBtn) regenBtn.disabled = true;

  try {
    const res = await api.get('employees.php', {
      action: 'next_code',
      branch_id: currentBranchId,
      prefix: usePrefix
    });
    if (res.status === 'success' && res.data?.next_code) {
      const nextCode = res.data.next_code;
      const lastCode = res.data.last_code;
      const altText = usePrefix === 'GV'
        ? (res.data.next_nv ? ` · NV kế tiếp: ${res.data.next_nv}` : '')
        : (res.data.next_gv ? ` · GV kế tiếp: ${res.data.next_gv}` : '');
      if (codeInput) codeInput.value = nextCode;
      updateHrDossierSidebar();
      if (accUserInput && !document.getElementById('emp-form-id')?.value) {
        accUserInput.value = nextCode.toLowerCase();
      }
      if (hintEl) {
        hintEl.textContent = lastCode
          ? `Tự nhảy nối tiếp ${lastCode} → ${nextCode}${altText}`
          : `Mã ${usePrefix} đầu tiên của cơ sở${altText}`;
      }
      if (showToast) {
        utils.showToast(`Đã tự nhảy mã mới: ${nextCode}`, 'success');
      }
    } else {
      if (hintEl) hintEl.textContent = 'Không thể tự nhảy mã, vui lòng nhập tay';
    }
  } catch (err) {
    console.error('Lỗi fetchNextEmployeeCode:', err);
    if (hintEl) hintEl.textContent = 'Không thể tự nhảy mã, vui lòng nhập tay';
  } finally {
    if (regenBtn) regenBtn.disabled = false;
  }
}

// =========================================================================
// SẮP XẾP & CHUẨN HÓA LẠI MÃ NHÂN SỰ (XEM TRƯỚC -> XÁC NHẬN)
// =========================================================================
async function openReorderCodesModal() {
  const modal = document.getElementById('reorder-codes-modal');
  const body = document.getElementById('reorder-codes-body');
  const confirmBtn = document.getElementById('btn-confirm-reorder-codes');
  if (!modal || !body) return;

  modal.classList.add('active');
  if (confirmBtn) confirmBtn.style.display = 'none';
  body.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--hk-muted);">Đang kiểm tra dữ liệu mã số của cơ sở...</div>';
  utils.initIcons();

  try {
    const res = await api.get('employees.php', {
      action: 'preview_reorder_codes',
      branch_id: currentBranchId
    });
    if (res.status !== 'success' || !res.data) {
      throw new Error(res.message || 'Không thể kiểm tra danh sách mã');
    }

    const d = res.data;
    const summaryHtml = (d.branches || []).map(b => `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:10px 14px; background:#F7FAF9; border:1px solid #D3EAE2; border-radius:10px; margin-bottom:12px;">
        <div>
          <strong style="color:#0B4239;">${utils.escapeHtml(b.branch_name)}</strong>
          <span style="font-size:12px; color:#5A6E68; margin-left:6px;">(${b.total_employees} hồ sơ)</span>
        </div>
        <div style="font-size:12px; color:#0B5E4E; font-weight:700;">
          Mã mới tiếp theo: <span style="background:#E6F5F0; padding:2px 7px; border-radius:6px;">${utils.escapeHtml(b.next_gv)}</span>
          <span style="background:#EEF2FF; color:#3730A3; padding:2px 7px; border-radius:6px; margin-left:4px;">${utils.escapeHtml(b.next_nv)}</span>
        </div>
      </div>
    `).join('');

    if (!d.changes || d.changes.length === 0) {
      body.innerHTML = `
        ${summaryHtml}
        <div class="hk-callout hk-callout--brand" style="margin-bottom:0;">
          <div>
            <strong>Tất cả mã nhân sự đã chuẩn và liên tục!</strong><br>
            Không phát hiện mã trùng lặp, sai định dạng hay nhảy cóc. Khi thêm mới nhân sự, hệ thống sẽ tự động nhảy sang mã kế tiếp ở trên.
          </div>
        </div>
      `;
      return;
    }

    const rowsHtml = d.changes.map((c, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>
          <strong>${utils.escapeHtml(c.full_name)}</strong>
          ${c.position ? `<div style="font-size:11.5px; color:#6E7E78;">${utils.escapeHtml(c.position)}</div>` : ''}
        </td>
        <td><span style="font-weight:700; color:#B91C1C; background:#FEE2E2; padding:2px 8px; border-radius:6px;">${utils.escapeHtml(c.old_code)}</span></td>
        <td style="text-align:center; color:#6E7E78;">&rarr;</td>
        <td><span style="font-weight:800; color:#0B5E4E; background:#E6F5F0; padding:2px 8px; border-radius:6px;">${utils.escapeHtml(c.new_code)}</span></td>
        <td style="font-size:12px; color:#5A6E68;">${utils.escapeHtml(c.reason)}</td>
      </tr>
    `).join('');

    body.innerHTML = `
      ${summaryHtml}
      <div style="font-size:12.5px; color:#3E524C; margin-bottom:10px;">
        Phát hiện <strong>${d.changed_count} hồ sơ</strong> cần sắp xếp lại mã số (các hồ sơ hợp lệ cũ từ đầu giữ nguyên mã):
      </div>
      <div class="table-responsive" style="max-height: 320px; overflow-y: auto; border: 1px solid #EAE4D8; border-radius: 10px;">
        <table class="data-table" style="margin:0;">
          <thead>
            <tr>
              <th style="width:44px; text-align:center;">STT</th>
              <th>Họ và tên</th>
              <th>Mã cũ</th>
              <th style="width:30px;"></th>
              <th>Mã mới</th>
              <th>Lý do</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    if (confirmBtn) confirmBtn.style.display = 'inline-flex';
    utils.initIcons();
  } catch (err) {
    body.innerHTML = `<div class="hk-callout" style="background:#FFF5F5; border-color:#FECACA; color:#991B1B;">${utils.escapeHtml(err.message || 'Lỗi tải dữ liệu xem trước')}</div>`;
  }
}

window.closeReorderCodesModal = function() {
  document.getElementById('reorder-codes-modal')?.classList.remove('active');
};

async function confirmReorderCodes() {
  const btn = document.getElementById('btn-confirm-reorder-codes');
  if (!btn) return;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = 'Đang sắp xếp...';

  try {
    const res = await api.post('employees.php?action=reorder_codes', {
      branch_id: currentBranchId
    });
    if (res.status === 'success') {
      utils.showToast(res.message || 'Đã sắp xếp lại mã nhân sự thành công', 'success');
      closeReorderCodesModal();
      await loadEmployees();
    } else {
      utils.showToast(res.message || 'Không thể sắp xếp mã nhân sự', 'error');
    }
  } catch (err) {
    utils.showToast(err.message || 'Lỗi khi sắp xếp mã nhân sự', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
    utils.initIcons();
  }
}

window.setQuickValue = function(inputId, val) {
  const el = document.getElementById(inputId);
  if (el) {
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
};

window.setQuickSalary = function(inputId, val) {
  const el = document.getElementById(inputId);
  if (el) {
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    calcEmpDailyRateLive();
  }
};

window.pickSalaryTypeUI = function(type) {
  const sel = document.getElementById('emp-form-salary-type');
  if (sel) sel.value = type;
  document.getElementById('btn-sal-type-fixed')?.classList.toggle('active', type === 'FIXED');
  document.getElementById('btn-sal-type-hourly')?.classList.toggle('active', type === 'HOURLY');
  toggleSalaryFields(type);
};

function setFilter(type) {
  currentSalaryTypeFilter = type;
  document.querySelectorAll('.tab-pill').forEach(btn => btn.classList.remove('active'));
  if (!type) document.getElementById('filter-all')?.classList.add('active');
  if (type === 'FIXED') document.getElementById('filter-fixed')?.classList.add('active');
  if (type === 'HOURLY') document.getElementById('filter-hourly')?.classList.add('active');
  filterAndRender();
}

function setEmployeeViewMode(mode) {
  currentViewMode = mode === 'table' ? 'table' : 'grid';
  localStorage.setItem('happykids_emp_view', currentViewMode);
  applyEmployeeViewMode();
}

function applyEmployeeViewMode() {
  const gridEl = document.getElementById('employee-grid');
  const tableWrap = document.getElementById('employee-table-wrap');
  const btnGrid = document.getElementById('view-mode-grid');
  const btnTable = document.getElementById('view-mode-table');
  const isGrid = currentViewMode !== 'table';

  if (gridEl) gridEl.style.display = isGrid ? 'grid' : 'none';
  if (tableWrap) tableWrap.style.display = isGrid ? 'none' : 'block';
  btnGrid?.classList.toggle('active', isGrid);
  btnTable?.classList.toggle('active', !isGrid);
}

async function loadEmployees() {
  const branchName = currentBranchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  document.getElementById('page-branch-title').textContent = `Hồ Sơ Giáo Viên — ${branchName}`;

  const tbody = document.getElementById('employee-tbody');
  const gridEl = document.getElementById('employee-grid');
  if (gridEl) {
    gridEl.innerHTML = `<div class="hk-empty-state" style="grid-column: 1 / -1;"><div class="hk-empty-state__title">Đang nạp danh sách hồ sơ...</div></div>`;
  }
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="hk-empty-state"><div class="hk-empty-state__title">Đang nạp danh sách hồ sơ...</div></div></td></tr>`;
  }

  const res = await api.get('employees.php', { branch_id: currentBranchId });
  if (res.status === 'success' && res.data) {
    allEmployees = res.data;
    const activeEmps = allEmployees.filter(e => e.status !== 'RESIGNED');
    const kpiTotal = document.getElementById('emp-kpi-total');
    const kpiActive = document.getElementById('emp-kpi-active');
    const kpiFixed = document.getElementById('emp-kpi-fixed');
    const kpiHourly = document.getElementById('emp-kpi-hourly');
    if (kpiTotal) kpiTotal.textContent = allEmployees.length;
    if (kpiActive) kpiActive.textContent = activeEmps.length;
    if (kpiFixed) kpiFixed.textContent = activeEmps.filter(e => e.salary_type === 'FIXED').length;
    if (kpiHourly) kpiHourly.textContent = activeEmps.filter(e => e.salary_type === 'HOURLY').length;
    filterAndRender(document.getElementById('input-search')?.value.toLowerCase().trim() || '');
  } else {
    const safeErr = utils.escapeHtml(res.message);
    if (gridEl) {
      gridEl.innerHTML = `<div class="hk-empty-state" style="grid-column: 1 / -1;"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi: ${safeErr}</div></div>`;
    }
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="hk-empty-state"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi: ${safeErr}</div></div></td></tr>`;
    }
  }
}

function renderEmployeeGrid(list) {
  const gridEl = document.getElementById('employee-grid');
  if (!gridEl) return;

  if (list.length === 0) {
    gridEl.innerHTML = `<div class="hk-empty-state" style="grid-column: 1 / -1;"><div class="hk-empty-state__title">Không tìm thấy giáo viên nào phù hợp</div></div>`;
    return;
  }

  const nowRef = new Date();
  const curM = nowRef.getMonth() + 1;
  const curY = nowRef.getFullYear();

  gridEl.innerHTML = list.map((emp) => {
    const isFixed = emp.salary_type === 'FIXED';
    const isDual = isFixed && emp.has_hourly_work == 1;
    const bBaseSal = !isFixed ? parseFloat(emp.boarding_base_salary || 0) : 0;
    const bFlatRate = !isFixed ? parseFloat(emp.boarding_allowance || 0) : 0;
    const hasExtShifts = !isFixed && (emp.has_extended_shifts == 1 || bBaseSal > 0 || bFlatRate > 0);

    const stdMode = utils.inferStdDaysMode(emp);
    const stdDays = isFixed ? utils.calcStandardWorkDays(emp, curM, curY, 26) : 0;
    const baseSal = isFixed ? parseFloat(emp.base_salary || 0) : 0;
    const dailyRate = (isFixed && stdDays > 0) ? Math.round(baseSal / stdDays) : 0;

    const safeName = utils.escapeHtml(emp.full_name);
    const safeCode = utils.escapeHtml(emp.employee_code);
    const safePos = utils.escapeHtml(emp.position || (isFixed ? 'Giáo viên cố định' : 'Giáo viên theo giờ'));
    const safePhone = utils.escapeHtml(emp.phone || '');
    const safeEmpId = Number(emp.id) || 0;
    const avatarCls = isDual ? 'emp-card__avatar--dual' : (!isFixed ? 'emp-card__avatar--hourly' : '');

    const typePill = isDual
      ? `<span class="emp-type-pill emp-type-pill--dual">Cứng + Giờ</span>`
      : (isFixed
          ? `<span class="emp-type-pill emp-type-pill--fixed">Lương cứng</span>`
          : `<span class="emp-type-pill emp-type-pill--hourly">Lương theo giờ</span>`);

    // Khối lương chính
    const mainSalaryAmount = isFixed ? utils.formatCurrency(emp.base_salary) : utils.formatCurrency(emp.hourly_rate);
    const mainSalaryUnit = isFixed ? '/ tháng' : '/ ca';
    let rightMetric = '';
    if (isFixed && dailyRate > 0) {
      rightMetric = `${utils.formatCurrency(dailyRate)}/ngày`;
    } else if (!isFixed && bBaseSal > 0) {
      const bStdDays = utils.calcStandardWorkDays(emp, curM, curY, 26);
      const bDaily = bStdDays > 0 ? Math.round(bBaseSal / bStdDays) : 0;
      rightMetric = `BT ${Math.round(bDaily / 1000)}k/ngày`;
    } else if (!isFixed && bFlatRate > 0) {
      rightMetric = `BT ${Math.round(bFlatRate / 1000)}k/buổi`;
    }

    // Các chip bổ trợ tinh gọn (Thử việc / Chính thức / Cứng+Giờ / Bán trú)
    const subChips = [];
    if (isDual) {
      subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--dual">+ Giờ: ${utils.formatCurrency(parseFloat(emp.hourly_rate || 150000))}/ca</span>`);
    }
    if (!isFixed) {
      const mRate = parseFloat(emp.morning_rate || 0);
      const eRate = parseFloat(emp.evening_rate || 0);
      if (mRate > 0 && eRate > 0 && Math.abs(mRate - eRate) > 1) {
        subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--dual">Sáng ${Math.round(mRate / 1000)}k · Tối ${Math.round(eRate / 1000)}k</span>`);
      }
      if (bBaseSal > 0) {
        subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--bt">BT chuẩn: ${utils.formatCurrency(bBaseSal)}/th</span>`);
      } else if (bFlatRate > 0) {
        subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--bt">Bán trú: ${utils.formatCurrency(bFlatRate)}/buổi</span>`);
      }
    }

    const effProbEnd = emp.probation_end_date || (emp.start_date ? addOneMonthStr(emp.start_date) : '');
    if (isFixed && parseFloat(emp.probation_salary || 0) > 0) {
      subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--prob">TV: ${utils.formatCurrency(emp.probation_salary)}${effProbEnd ? ' → ' + utils.escapeHtml(utils.formatDate(effProbEnd)) : ''}</span>`);
      subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--off">CT: ${utils.formatCurrency(emp.official_salary || emp.base_salary)}</span>`);
    } else if (!isFixed && (parseFloat(emp.probation_hourly_rate || 0) > 0 || parseFloat(emp.official_boarding_rate || 0) > 0)) {
      const pHR = parseFloat(emp.probation_hourly_rate || emp.hourly_rate || 0);
      const oHR = parseFloat(emp.official_hourly_rate || emp.hourly_rate || 0);
      const pBR = parseFloat(emp.probation_boarding_rate || 0);
      const oBR = parseFloat(emp.official_boarding_rate || 0);
      if (pHR !== oHR || pBR !== oBR) {
        subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--prob">TV: ${utils.formatCurrency(pHR)}/ca</span>`);
        subChips.push(`<span class="emp-card__note-chip emp-card__note-chip--off">CT: ${utils.formatCurrency(oHR)}/ca</span>`);
      }
    }

    // Spec 2x2 tinh gọn
    const stdModeLabel = stdMode === 'FIXED'
      ? 'Cố định'
      : (stdMode === 'AUTO_OFF_SAT_SUN' ? 'Nghỉ T7 & CN' : (stdMode === 'AUTO_HALF_SAT' ? 'Nửa T7' : 'Nghỉ CN'));
    const spec1Label = isFixed ? `Ngày chuẩn (T${curM})` : 'Chế độ ca';
    const spec1Val = isFixed
      ? `${stdDays} ngày · ${stdModeLabel}`
      : (hasExtShifts ? 'Mở rộng Sáng/Chiều/Tối' : 'Tiêu chuẩn (90p/ca)');

    const travelVal = parseFloat(emp.travel_allowance || 0) > 0
      ? `<span class="emp-spec__value emp-spec__value--good">${utils.formatCurrency(emp.travel_allowance)}</span>`
      : `<span class="emp-spec__value emp-spec__value--muted">—</span>`;

    const lunchVal = isFixed
      ? (emp.has_lunch_allowance == 1
          ? `<span class="emp-spec__value emp-spec__value--good">Có · 25.000 ₫/ngày</span>`
          : `<span class="emp-spec__value emp-spec__value--muted">Không hưởng</span>`)
      : `<span class="emp-spec__value emp-spec__value--muted">Theo ca</span>`;

    const phoneVal = safePhone
      ? `<span class="emp-spec__value">${safePhone}</span>`
      : `<span class="emp-spec__value emp-spec__value--muted">Chưa cập nhật</span>`;

    // Footer status + account tags
    let statusTag = '';
    if (emp.status === 'RESIGNED') {
      const rDate = emp.resigned_date ? utils.escapeHtml(utils.formatDate(emp.resigned_date)) : '';
      statusTag = `<span class="emp-meta-pill emp-meta-pill--resign">Đã nghỉ${rDate ? ' · ' + rDate : ''}</span>`;
    } else if (emp.status === 'LEAVE') {
      statusTag = `<span class="emp-meta-pill emp-meta-pill--leave">Tạm nghỉ</span>`;
    } else if (emp.start_date) {
      statusTag = `<span class="emp-meta-pill emp-meta-pill--active">Vào ${utils.escapeHtml(utils.formatDate(emp.start_date))}</span>`;
    }

    const safeUsername = utils.escapeHtml(emp.user_username || '');
    const accountTag = emp.has_account == 1
      ? `<span class="emp-meta-pill emp-meta-pill--account" title="Tài khoản: ${safeUsername}"><i data-lucide="shield-check"></i>${safeUsername}</span>`
      : `<span class="emp-meta-pill emp-meta-pill--noacc">Chưa có TK</span>`;

    const hasBankQr = Boolean(emp.bank_qr_image);
    const hasBankAcc = Boolean(emp.bank_name || emp.bank_account);
    const bankLabel = [emp.bank_name, emp.bank_account].filter(Boolean).join(' · ');
    const qrTag = hasBankQr
      ? `<button type="button" class="emp-meta-pill emp-meta-pill--active" style="border:1px solid #BFE5D8; cursor:pointer;" onclick="openEditModal(${safeEmpId}, 5, true)" title="Đã có ảnh QR${bankLabel ? ' (' + utils.escapeHtml(bankLabel) + ')' : ''} — Bấm để xem/đổi"><i data-lucide="qr-code"></i>${emp.bank_name ? utils.escapeHtml(emp.bank_name) + ' · QR' : 'Đã có QR'}</button>`
      : (hasBankAcc
          ? `<button type="button" class="emp-meta-pill emp-meta-pill--account" style="cursor:pointer;" onclick="openEditModal(${safeEmpId}, 5, true)" title="${utils.escapeHtml(bankLabel)} — Bấm để tải thêm ảnh QR"><i data-lucide="landmark"></i>${utils.escapeHtml(emp.bank_name || 'STK')}</button>`
          : `<button type="button" class="emp-meta-pill emp-meta-pill--noacc" style="border-style:dashed; cursor:pointer;" onclick="openEditModal(${safeEmpId}, 5, true)" title="Tải ảnh mã QR & STK ngân hàng vào hồ sơ"><i data-lucide="qr-code"></i>+ Tải QR</button>`);

    const empDocs = parseHrDocuments(emp.hr_documents);
    const docCount = Object.keys(empDocs).length;
    const hasPortrait = Boolean(empDocs.portrait && empDocs.portrait.file);
    const portraitUrl = hasPortrait ? getHrDocViewUrl(safeEmpId, 'portrait') : '';
    const avatarInner = hasPortrait
      ? `<img src="${portraitUrl}" alt="${safeName}" class="emp-card__avatar-img" onerror="this.style.display='none'; this.parentElement.textContent='${utils.escapeHtml(utils.getInitials(emp.full_name))}'">`
      : utils.escapeHtml(utils.getInitials(emp.full_name));

    const docsTag = `<button type="button" class="emp-meta-pill ${docCount > 0 ? 'emp-meta-pill--active' : 'emp-meta-pill--noacc'}" style="cursor:pointer; border:1px solid ${docCount > 0 ? '#BFE5D8' : '#E7E2D7'};" onclick="openEditModal(${safeEmpId}, 7)" title="Quản lý 8 loại giấy tờ & văn bằng đính kèm"><i data-lucide="folder-open"></i>HS ${docCount}/8</button>`;

    const deptText = emp.department ? ` · ${utils.escapeHtml(emp.department)}` : '';

    return `
      <article class="emp-card ${emp.status === 'RESIGNED' ? 'emp-card--resigned' : ''}">
        <div class="emp-card__head">
          <div class="emp-card__identity">
            <div class="emp-card__avatar ${avatarCls}" style="${hasPortrait ? 'padding:0; overflow:hidden;' : ''}">${avatarInner}</div>
            <div class="emp-card__title-wrap">
              <div class="emp-card__name" title="${safeName}">${safeName}</div>
              <div class="emp-card__sub">
                <span class="emp-code-tag">${safeCode}</span>
                <span>${safePos}${deptText}</span>
              </div>
            </div>
          </div>
          <div class="emp-card__badges">
            ${typePill}
            ${hasExtShifts ? '<span class="emp-ext-pill">Mở rộng ca</span>' : ''}
          </div>
        </div>

        <div class="emp-card__salary">
          <div class="emp-card__salary-row">
            <div class="emp-card__salary-main">${mainSalaryAmount} <span class="emp-card__salary-unit">${mainSalaryUnit}</span></div>
            ${rightMetric ? `<div class="emp-card__salary-sub">${rightMetric}</div>` : ''}
          </div>
          ${subChips.length > 0 ? `<div class="emp-card__sub-pills">${subChips.join('')}</div>` : ''}
        </div>

        <div class="emp-card__specs">
          <div class="emp-spec">
            <span class="emp-spec__label">${spec1Label}</span>
            <span class="emp-spec__value" title="${utils.escapeHtml(spec1Val)}">${utils.escapeHtml(spec1Val)}</span>
          </div>
          <div class="emp-spec">
            <span class="emp-spec__label">Điện thoại</span>
            ${phoneVal}
          </div>
          <div class="emp-spec">
            <span class="emp-spec__label">Phụ cấp đi lại</span>
            ${travelVal}
          </div>
          <div class="emp-spec">
            <span class="emp-spec__label">Phụ cấp cơm</span>
            ${lunchVal}
          </div>
        </div>

        <div class="emp-card__foot">
          <div class="emp-card__meta-tags">
            ${statusTag}
            ${docsTag}
            ${qrTag}
            ${accountTag}
          </div>
          <div class="emp-card__actions">
            <button type="button" class="btn btn-hk-outline btn-sm" onclick="openEditModal(${safeEmpId})" title="Chỉnh sửa hồ sơ">
              <i data-lucide="edit-2"></i> Sửa
            </button>
            <button type="button" class="btn btn-soft-danger btn-sm" onclick="deleteEmployee(${safeEmpId})" title="Xử lý nghỉ việc / Xóa" style="padding: 0 9px;">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </div>
      </article>
    `;
  }).join('');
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

  renderEmployeeGrid(list);

  const tbody = document.getElementById('employee-tbody');
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="hk-empty-state"><div class="hk-empty-state__title">Không tìm thấy giáo viên nào phù hợp</div></div></td></tr>`;
    utils.initIcons();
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
      ? `<strong style="color: var(--color-primary); white-space: nowrap;">${utils.formatCurrency(dailyRate)}</strong>` 
      : `<span style="color: #9CA3AF;">—</span>`;

    const travelDisplay = emp.travel_allowance > 0 
      ? `<span style="font-weight: 600; color: #047857; white-space: nowrap;">${utils.formatCurrency(emp.travel_allowance)}</span>` 
      : `<span style="color: #9CA3AF;">—</span>`;

    const lunchDisplay = isFixed 
      ? (emp.has_lunch_allowance == 1 
          ? `<span class="badge badge-success" title="Được hưởng 25.000đ/ngày đi làm">Có (25k)</span>` 
          : `<span style="font-size: 12px; color: #94A19C;">Không</span>`)
      : `<span style="color: #9CA3AF;">—</span>`;

    const safeUsername = utils.escapeHtml(emp.user_username || '');
    const safeUserRole = utils.escapeHtml(emp.user_role || '');
    const accountBadge = emp.has_account == 1
      ? `<div style="margin-top: 3px;"><span class="badge" style="background: #EFF6FF; color: #1D4ED8; border: 1px solid #BFDBFE; font-size: 11px; padding: 2px 6px;" title="Tài khoản đăng nhập: ${safeUsername} (${safeUserRole})"><i data-lucide="shield-check" style="width: 11px; height: 11px; display: inline-block; vertical-align: middle; margin-right: 3px;"></i>${safeUsername}</span></div>`
      : `<div style="margin-top: 3px;"><span class="badge" style="background: #F1F5F9; color: #64748B; border: 1px solid #CBD5E1; font-size: 11px; padding: 2px 6px;" title="Chưa cấp tài khoản đăng nhập"><i data-lucide="shield-alert" style="width: 11px; height: 11px; display: inline-block; vertical-align: middle; margin-right: 3px;"></i>Chưa có TK</span></div>`;

    let statusBadge = '';
    if (emp.status === 'RESIGNED') {
      const rDateText = emp.resigned_date ? utils.formatDate(emp.resigned_date) : '';
      statusBadge = `<div style="margin-top: 3px;">
        <span class="badge" style="background: #FEE2E2; color: #B91C1C; border: 1px solid #FECDD3; font-size: 11px; padding: 2px 6px; font-weight: 700;" title="Đã nghỉ việc từ ngày ${utils.escapeHtml(rDateText || 'chưa ghi nhận')}">
          ⛔ Đã nghỉ${rDateText ? ': ' + utils.escapeHtml(rDateText) : ''}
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
        <span style="font-size: 11px; color: #059669; font-weight: 500;" title="Ngày vào làm: ${utils.escapeHtml(utils.formatDate(emp.start_date))}">
          ✓ Vào làm: ${utils.escapeHtml(utils.formatDate(emp.start_date))}
        </span>
      </div>`;
    }

    const safeName = utils.escapeHtml(emp.full_name);
    const safeCode = utils.escapeHtml(emp.employee_code);
    const safePos  = utils.escapeHtml(emp.position || '');
    const safePhone = utils.escapeHtml(emp.phone || '');
    const safeEmpId = Number(emp.id) || 0;

    return `
      <tr style="${emp.status === 'RESIGNED' ? 'background: var(--hk-danger-bg); opacity: 0.85;' : ''}">
        <td class="hk-col-mobile-hide" style="text-align: center; color: var(--hk-muted); font-size: 12.5px;">${index + 1}</td>
        <td class="emp-td-head">
          <div class="hk-table__person">
            <div class="hk-avatar">${utils.escapeHtml(utils.getInitials(emp.full_name))}</div>
            <div class="hk-table__person-meta">
              <span class="hk-table__person-name">${safeName}</span>
              <span class="hk-table__person-sub">${safeCode}${safePos ? ' · ' + safePos : ''}${safePhone ? ' · ' + safePhone : ''}</span>
              <div style="display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px;">
                ${statusBadge}
                ${accountBadge}
              </div>
            </div>
          </div>
        </td>
        <td class="hk-col-mobile-hide">${safePos || '-'}</td>
        <td data-label="Hình thức">${typeBadge}</td>
        <td data-label="Mức lương">${salaryDisplay}</td>
        <td data-label="Ngày chuẩn" style="text-align: center;">${stdDaysDisplay}</td>
        <td class="hk-col-mobile-hide" data-label="Lương/ngày">${dailyDisplay}</td>
        <td class="hk-col-mobile-hide" data-label="Đi lại">${travelDisplay}</td>
        <td class="hk-col-mobile-hide" style="text-align: center;" data-label="Cơm">${lunchDisplay}</td>
        <td class="emp-td-actions" style="text-align: right; white-space: nowrap;">
          <button class="btn btn-hk-outline btn-sm" onclick="openEditModal(${safeEmpId})" title="Chỉnh sửa hồ sơ">
            <i data-lucide="edit-2"></i> <span class="hide-mobile">Sửa</span>
          </button>
          <button class="btn btn-soft-danger btn-sm" onclick="deleteEmployee(${safeEmpId})" title="Xử lý nghỉ việc / Xóa">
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

  document.getElementById('btn-sal-type-fixed')?.classList.toggle('active', type === 'FIXED');
  document.getElementById('btn-sal-type-hourly')?.classList.toggle('active', type === 'HOURLY');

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

let empModalPendingQrFile = null;
let empModalQrProcessPromise = null;
let empModalRemoveQr = false;
let currentHrTab = 1;
let empModalCurrentDocs = {};
let empModalPendingDocs = {};

const HR_DOC_SLOTS = [
  { key: 'portrait',     title: '1. Ảnh chân dung nhân sự',       accept: 'image/png,image/jpeg,image/webp', acceptText: 'Hình ảnh (JPG, PNG, WEBP)', isImageOnly: true },
  { key: 'cccd_front',   title: '2. Bản chụp CCCD mặt trước',     accept: 'image/png,image/jpeg,image/webp,application/pdf', acceptText: 'Hình ảnh hoặc PDF' },
  { key: 'cccd_back',    title: '3. Bản chụp CCCD mặt sau',       accept: 'image/png,image/jpeg,image/webp,application/pdf', acceptText: 'Hình ảnh hoặc PDF' },
  { key: 'degree',       title: '4. Bằng tốt nghiệp cao nhất',    accept: 'application/pdf,image/png,image/jpeg,image/webp', acceptText: 'PDF hoặc Hình ảnh' },
  { key: 'certificates', title: '5. Chứng chỉ chuyên môn',        accept: 'application/pdf,image/png,image/jpeg,image/webp', acceptText: 'PDF hoặc Hình ảnh' },
  { key: 'resume',       title: '6. Sơ yếu lý lịch',              accept: 'application/pdf,image/png,image/jpeg,image/webp', acceptText: 'PDF (hoặc bản chụp rõ nét)' },
  { key: 'health_cert',  title: '7. Giấy khám sức khỏe',          accept: 'application/pdf,image/png,image/jpeg,image/webp', acceptText: 'PDF (nếu được yêu cầu)' },
  { key: 'other_docs',   title: '8. Các giấy tờ bổ sung',         accept: 'application/pdf,image/png,image/jpeg,image/webp', acceptText: 'PDF hoặc Hình ảnh' }
];

function parseHrProfile(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function parseHrDocuments(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function getHrDocViewUrl(empId, docKey) {
  const base = (typeof API_BASE === 'string') ? API_BASE : '../../backend/api';
  return `${base}/employees.php?action=view_hr_doc&id=${Number(empId)}&doc_type=${encodeURIComponent(docKey)}&_t=${Date.now()}`;
}

window.switchHrTab = function(tabNum) {
  const n = Math.max(1, Math.min(7, Number(tabNum) || 1));
  currentHrTab = n;
  document.querySelectorAll('#hr-modal-tabs .hr-tab-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.hrTab) === n);
  });
  document.querySelectorAll('#employee-form .hr-tab-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === `hr-pane-${n}`);
  });
  const prevBtn = document.getElementById('btn-hr-prev-tab');
  const nextBtn = document.getElementById('btn-hr-next-tab');
  const stepEl = document.getElementById('hr-step-indicator');
  if (prevBtn) prevBtn.disabled = (n <= 1);
  if (nextBtn) nextBtn.disabled = (n >= 7);
  if (stepEl) stepEl.textContent = `Mục ${n} / 7`;
  const body = document.getElementById('hr-modal-body');
  if (body) body.scrollTop = 0;
  updateHrCompletionBadge();
};

window.stepHrTab = function(delta) {
  switchHrTab(currentHrTab + delta);
};

function setElVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val ?? '';
}

function getElVal(id) {
  const el = document.getElementById(id);
  return el ? String(el.value ?? '').trim() : '';
}

function fillHrProfileFields(emp) {
  const p = parseHrProfile(emp?.hr_profile);
  const defaultLoc = currentBranchId === 2 ? 'Cơ sở Tân Nhựt' : 'Cơ sở Càng Long';

  // Nhóm 1: Thông tin cá nhân
  setElVal('hr-birth-date', emp?.birth_date || p.birth_date || '');
  setElVal('hr-gender', emp?.gender || p.gender || '');
  setElVal('hr-cccd-number', emp?.cccd_number || p.cccd_number || '');
  setElVal('hr-cccd-issue-date', p.cccd_issue_date || '');
  setElVal('hr-cccd-issue-place', p.cccd_issue_place || '');
  setElVal('hr-ethnicity', p.ethnicity || '');
  setElVal('hr-nationality', p.nationality || 'Việt Nam');
  setElVal('hr-permanent-address', p.permanent_address || '');
  setElVal('hr-current-address', p.current_address || '');
  setElVal('hr-personal-email', emp?.personal_email || p.personal_email || '');

  // Nhóm 2: Gia đình & liên hệ khẩn cấp
  setElVal('hr-marital-status', p.marital_status || '');
  setElVal('hr-emg-name', p.emergency_contact_name || '');
  setElVal('hr-emg-relation', p.emergency_contact_relation || '');
  setElVal('hr-emg-phone', p.emergency_contact_phone || '');
  setElVal('hr-emg-address', p.emergency_contact_address || '');

  // Nhóm 3: Học vấn & chuyên môn
  setElVal('hr-edu-level', p.education_level || '');
  setElVal('hr-major', p.major || '');
  setElVal('hr-school-name', p.school_name || '');
  setElVal('hr-grad-year', p.graduation_year || '');
  setElVal('hr-prof-qual', p.professional_qualification || '');
  setElVal('hr-cert-pedagogy', p.cert_pedagogy || '');
  setElVal('hr-cert-special-ed', p.cert_special_ed || '');
  setElVal('hr-cert-first-aid', p.cert_first_aid || '');
  setElVal('hr-other-certs', p.other_certificates || '');
  setElVal('hr-lang-it', p.language_it_skills || '');

  // Nhóm 4: Thông tin công việc
  setElVal('hr-department', emp?.department || p.department || '');
  setElVal('hr-work-location', p.work_location || defaultLoc);
  setElVal('hr-work-arrangement', p.work_arrangement || '');
  setElVal('hr-contract-type', p.contract_type || '');
  setElVal('hr-direct-manager', p.direct_manager || '');
  setElVal('hr-shift-availability', p.shift_availability || '');
  setElVal('hr-work-experience', p.work_experience || '');
  setElVal('hr-previous-roles', p.previous_roles || '');

  // Nhóm 5 (thuế & thỏa thuận)
  setElVal('hr-payment-method', p.salary_payment_method || 'Chuyển khoản ngân hàng');
  setElVal('hr-tax-code', p.tax_code || '');
  setElVal('hr-agreed-salary', p.agreed_salary_note || '');
  setElVal('hr-dependents-info', p.dependents_info || '');

  // Nhóm 6: Bảo hiểm & chế độ lao động
  setElVal('hr-has-si', p.has_social_insurance || '');
  setElVal('hr-si-code', p.social_insurance_code || '');
  setElVal('hr-hi-status', p.health_insurance_status || '');
  setElVal('hr-medical-facility', p.initial_medical_facility || '');
  setElVal('hr-has-labor-contract', p.has_labor_contract_history || '');
  setElVal('hr-prev-si-duration', p.previous_si_duration || '');

  // Nhóm 7: Giấy tờ đính kèm
  empModalCurrentDocs = parseHrDocuments(emp?.hr_documents);
  empModalPendingDocs = {};
  renderHrDocumentGrid(emp?.id || 0);
  updateHrCompletionBadge();
}

function collectHrProfilePayload() {
  return {
    birth_date: getElVal('hr-birth-date') || null,
    gender: getElVal('hr-gender'),
    cccd_number: getElVal('hr-cccd-number'),
    personal_email: getElVal('hr-personal-email'),
    department: getElVal('hr-department'),
    hr_profile: {
      // Nhóm 1
      cccd_issue_date: getElVal('hr-cccd-issue-date'),
      cccd_issue_place: getElVal('hr-cccd-issue-place'),
      ethnicity: getElVal('hr-ethnicity'),
      nationality: getElVal('hr-nationality') || 'Việt Nam',
      permanent_address: getElVal('hr-permanent-address'),
      current_address: getElVal('hr-current-address'),
      // Nhóm 2
      marital_status: getElVal('hr-marital-status'),
      emergency_contact_name: getElVal('hr-emg-name'),
      emergency_contact_relation: getElVal('hr-emg-relation'),
      emergency_contact_phone: getElVal('hr-emg-phone'),
      emergency_contact_address: getElVal('hr-emg-address'),
      // Nhóm 3
      education_level: getElVal('hr-edu-level'),
      major: getElVal('hr-major'),
      school_name: getElVal('hr-school-name'),
      graduation_year: getElVal('hr-grad-year'),
      professional_qualification: getElVal('hr-prof-qual'),
      cert_pedagogy: getElVal('hr-cert-pedagogy'),
      cert_special_ed: getElVal('hr-cert-special-ed'),
      cert_first_aid: getElVal('hr-cert-first-aid'),
      other_certificates: getElVal('hr-other-certs'),
      language_it_skills: getElVal('hr-lang-it'),
      // Nhóm 4
      department: getElVal('hr-department'),
      work_location: getElVal('hr-work-location'),
      work_arrangement: getElVal('hr-work-arrangement'),
      contract_type: getElVal('hr-contract-type'),
      direct_manager: getElVal('hr-direct-manager'),
      shift_availability: getElVal('hr-shift-availability'),
      work_experience: getElVal('hr-work-experience'),
      previous_roles: getElVal('hr-previous-roles'),
      // Nhóm 5
      salary_payment_method: getElVal('hr-payment-method') || 'Chuyển khoản ngân hàng',
      tax_code: getElVal('hr-tax-code'),
      agreed_salary_note: getElVal('hr-agreed-salary'),
      dependents_info: getElVal('hr-dependents-info'),
      // Nhóm 6
      has_social_insurance: getElVal('hr-has-si'),
      social_insurance_code: getElVal('hr-si-code'),
      health_insurance_status: getElVal('hr-hi-status'),
      initial_medical_facility: getElVal('hr-medical-facility'),
      has_labor_contract_history: getElVal('hr-has-labor-contract'),
      previous_si_duration: getElVal('hr-prev-si-duration')
    }
  };
}

let hrAsidePortraitPreviewUrl = null;

function updateHrDossierSidebar() {
  const empId = Number(document.getElementById('emp-form-id')?.value || 0);
  const fullName = getElVal('emp-form-name') || 'Nhân sự mới';
  const code = getElVal('emp-form-code') || (currentCodePrefix + '---');
  const pos = getElVal('emp-form-position');
  const dept = getElVal('hr-department');
  const status = getElVal('emp-form-status') || 'ACTIVE';

  const nameEl = document.getElementById('hr-aside-name');
  const codeEl = document.getElementById('hr-aside-code');
  const posEl = document.getElementById('hr-aside-position');
  const statusEl = document.getElementById('hr-aside-status');
  const avatarEl = document.getElementById('hr-aside-avatar');

  if (nameEl) nameEl.textContent = fullName;
  if (codeEl) codeEl.textContent = code.toUpperCase();
  if (posEl) {
    posEl.textContent = [pos, dept].filter(Boolean).join(' · ') || 'Chưa cập nhật vị trí công việc';
  }
  if (statusEl) {
    statusEl.classList.remove('is-leave', 'is-resigned');
    if (status === 'RESIGNED') {
      statusEl.textContent = 'Đã nghỉ việc';
      statusEl.classList.add('is-resigned');
    } else if (status === 'LEAVE') {
      statusEl.textContent = 'Tạm nghỉ phép';
      statusEl.classList.add('is-leave');
    } else {
      statusEl.textContent = 'Đang làm việc';
    }
  }

  if (avatarEl) {
    const words = fullName.split(/\s+/).filter(Boolean);
    const initials = words.length >= 2
      ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
      : fullName.substring(0, 2).toUpperCase();

    if (hrAsidePortraitPreviewUrl) {
      URL.revokeObjectURL(hrAsidePortraitPreviewUrl);
      hrAsidePortraitPreviewUrl = null;
    }

    const pendingPortrait = empModalPendingDocs['portrait'];
    const savedPortrait = empModalCurrentDocs['portrait'];
    if (pendingPortrait && String(pendingPortrait.type || '').startsWith('image/')) {
      hrAsidePortraitPreviewUrl = URL.createObjectURL(pendingPortrait);
      avatarEl.innerHTML = `<img src="${hrAsidePortraitPreviewUrl}" alt="Ảnh chân dung">`;
    } else if (savedPortrait && empId > 0) {
      const url = getHrDocViewUrl(empId, 'portrait') + '&t=' + encodeURIComponent(savedPortrait.uploaded_at || '1');
      avatarEl.innerHTML = `<img src="${url}" alt="Ảnh chân dung" onerror="this.remove(); this.parentElement.textContent='${utils.escapeHtml(initials)}'">`;
    } else {
      avatarEl.textContent = initials || 'NV';
    }
  }
}

function updateHrCompletionBadge() {
  const badge = document.getElementById('hr-completion-badge');
  const barFill = document.getElementById('hr-completion-bar-fill');
  const docBadge = document.getElementById('hr-tab-doc-badge');

  const checkIds = [
    'emp-form-name', 'hr-birth-date', 'hr-gender', 'hr-cccd-number', 'emp-form-phone', 'hr-personal-email',
    'hr-permanent-address', 'hr-emg-name', 'hr-emg-phone', 'hr-edu-level', 'hr-major', 'hr-school-name',
    'emp-form-position', 'hr-department', 'emp-form-start-date', 'hr-work-arrangement',
    'emp-form-bank-name', 'emp-form-bank-account', 'hr-has-si', 'hr-has-labor-contract'
  ];
  let filled = 0;
  checkIds.forEach(id => {
    if (getElVal(id) !== '') filled++;
  });
  const docTotal = Object.keys(empModalCurrentDocs).length + Object.keys(empModalPendingDocs).filter(k => !empModalCurrentDocs[k]).length;
  const score = Math.round(((filled + Math.min(4, docTotal)) / (checkIds.length + 4)) * 100);

  if (badge) badge.textContent = `${score}%`;
  if (barFill) barFill.style.width = `${score}%`;
  if (docBadge) docBadge.textContent = `${Math.min(8, docTotal)}/8`;

  // Cập nhật chấm xanh tiến độ cho từng mục 1..6 trên thanh điều hướng dọc
  const sectionChecks = {
    1: ['hr-birth-date', 'hr-gender', 'hr-cccd-number', 'hr-personal-email', 'hr-permanent-address'],
    2: ['hr-emg-name', 'hr-emg-phone', 'hr-marital-status'],
    3: ['hr-edu-level', 'hr-major', 'hr-school-name', 'hr-prof-qual'],
    4: ['emp-form-position', 'hr-department', 'emp-form-start-date'],
    5: ['emp-form-bank-name', 'emp-form-bank-account', 'emp-form-base-salary', 'emp-form-hourly-rate'],
    6: ['hr-has-si', 'hr-si-code', 'hr-hi-status', 'hr-has-labor-contract']
  };
  Object.entries(sectionChecks).forEach(([tabNum, ids]) => {
    const dot = document.getElementById(`hr-tab-dot-${tabNum}`);
    if (!dot) return;
    const anyFilled = ids.some(id => {
      const v = getElVal(id);
      return v !== '' && v !== '0';
    });
    dot.classList.toggle('is-filled', anyFilled);
  });

  updateHrDossierSidebar();
}

function renderHrDocumentGrid(empId) {
  const grid = document.getElementById('hr-doc-grid');
  if (!grid) return;

  grid.innerHTML = HR_DOC_SLOTS.map(slot => {
    const saved = empModalCurrentDocs[slot.key] || null;
    const pending = empModalPendingDocs[slot.key] || null;
    const hasFile = Boolean(saved || pending);
    const isImageSaved = saved && String(saved.mime || '').startsWith('image/');
    const viewUrl = (saved && empId > 0) ? getHrDocViewUrl(empId, slot.key) : '';

    let previewHtml = `<div class="hr-doc-file-meta" style="color:#8C9A95;">Chưa tải tệp lên</div>`;
    if (pending) {
      previewHtml = `
        <div class="hr-doc-file-meta">
          <strong style="color:var(--hk-brand-800);">Chờ lưu:</strong> ${utils.escapeHtml(pending.name)} (${Math.round(pending.size / 1024)} KB)
        </div>`;
    } else if (saved) {
      const sizeKb = saved.size ? `${Math.round(saved.size / 1024)} KB` : '';
      previewHtml = `
        ${isImageSaved && viewUrl ? `<a href="${viewUrl}" target="_blank" rel="noopener"><img src="${viewUrl}" alt="${utils.escapeHtml(slot.title)}" class="hr-doc-thumb"></a>` : ''}
        <div class="hr-doc-file-meta">
          <div style="font-weight:700; color:#112A24;">${utils.escapeHtml(saved.original_name || saved.file)}</div>
          <div style="font-size:11px; color:#6B7D77;">${sizeKb}${saved.uploaded_at ? ' · ' + utils.escapeHtml(saved.uploaded_at) : ''}</div>
        </div>`;
    }

    return `
      <div class="hr-doc-card ${hasFile ? 'has-file' : ''}">
        <div class="hr-doc-card__head">
          <div>
            <div class="hr-doc-card__title">${slot.title}</div>
            <div class="hr-doc-card__accept">${slot.acceptText}</div>
          </div>
          <span class="hr-doc-card__status">${pending ? 'Chờ lưu' : (saved ? 'Đã nộp' : 'Chưa có')}</span>
        </div>
        <div class="hr-doc-card__preview">${previewHtml}</div>
        <div class="hr-doc-card__actions">
          <input type="file" id="hr-doc-inp-${slot.key}" accept="${slot.accept}" style="display:none;" onchange="onHrDocFilePicked('${slot.key}', this)">
          <button type="button" class="btn btn-hk-outline btn-sm" onclick="document.getElementById('hr-doc-inp-${slot.key}').click()">
            <i data-lucide="upload"></i> ${hasFile ? 'Thay tệp' : 'Tải lên'}
          </button>
          ${viewUrl ? `<a href="${viewUrl}" target="_blank" rel="noopener" class="btn btn-hk-outline btn-sm"><i data-lucide="eye"></i> Xem</a>` : ''}
          ${hasFile ? `<button type="button" class="btn btn-soft-danger btn-sm" onclick="deleteHrDocSlot('${slot.key}')"><i data-lucide="trash-2"></i></button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  utils.initIcons();
}

window.onHrDocFilePicked = async function(docKey, inputEl) {
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (!file) return;

  const slot = HR_DOC_SLOTS.find(s => s.key === docKey);
  if (!slot) return;

  if (file.size > 5 * 1024 * 1024) {
    utils.showToast('Tệp vượt quá giới hạn 5MB. Vui lòng chọn tệp nhỏ hơn.', 'error');
    inputEl.value = '';
    return;
  }

  const empId = parseInt(document.getElementById('emp-form-id')?.value || '0', 10);
  if (empId > 0) {
    // Đang sửa hồ sơ đã tồn tại -> tải lên ngay vào backend/storage/hr_docs
    utils.showToast(`Đang tải lên ${slot.title}...`, 'info');
    const fd = new FormData();
    fd.append('doc_file', file, file.name);
    const res = await api.upload(`employees.php?action=upload_hr_doc&id=${empId}&doc_type=${encodeURIComponent(docKey)}`, fd);
    if (res.status === 'success' && res.data?.hr_documents) {
      empModalCurrentDocs = res.data.hr_documents;
      delete empModalPendingDocs[docKey];
      // Đồng bộ lại trong allEmployees để thẻ lưới cập nhật ngay
      const emp = allEmployees.find(e => Number(e.id) === empId);
      if (emp) emp.hr_documents = JSON.stringify(empModalCurrentDocs);
      renderHrDocumentGrid(empId);
      updateHrCompletionBadge();
      filterAndRender(document.getElementById('input-search')?.value.toLowerCase().trim() || '');
      utils.showToast(res.message || 'Đã tải tệp lên thành công', 'success');
    } else {
      utils.showToast(res.message || 'Tải tệp thất bại', 'error');
    }
  } else {
    // Đang thêm nhân sự mới -> giữ tạm và tự tải lên ngay khi bấm Lưu Hồ Sơ
    empModalPendingDocs[docKey] = file;
    renderHrDocumentGrid(0);
    updateHrCompletionBadge();
    utils.showToast(`Đã chọn ${slot.title} — sẽ tự tải lên khi bạn bấm Lưu Hồ Sơ.`, 'info');
  }
  inputEl.value = '';
};

window.deleteHrDocSlot = async function(docKey) {
  const empId = parseInt(document.getElementById('emp-form-id')?.value || '0', 10);
  if (empModalPendingDocs[docKey]) {
    delete empModalPendingDocs[docKey];
    renderHrDocumentGrid(empId);
    updateHrCompletionBadge();
    return;
  }
  if (empId <= 0 || !empModalCurrentDocs[docKey]) return;
  if (!confirm('Xóa tệp đính kèm này khỏi hồ sơ nhân sự?')) return;

  const res = await api.post(`employees.php?action=delete_hr_doc&id=${empId}&doc_type=${encodeURIComponent(docKey)}`, {
    id: empId,
    doc_type: docKey
  });
  if (res.status === 'success') {
    empModalCurrentDocs = res.data?.hr_documents || {};
    const emp = allEmployees.find(e => Number(e.id) === empId);
    if (emp) emp.hr_documents = JSON.stringify(empModalCurrentDocs);
    renderHrDocumentGrid(empId);
    updateHrCompletionBadge();
    filterAndRender(document.getElementById('input-search')?.value.toLowerCase().trim() || '');
    utils.showToast('Đã xóa tệp đính kèm', 'success');
  } else {
    utils.showToast(res.message || 'Không thể xóa tệp', 'error');
  }
};

window.onEmpModalQrSelected = function(inputEl) {
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (!file) return;
  applyEmpModalQrFile(file);
};

function applyEmpModalQrFile(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
    utils.showToast('Chỉ hỗ trợ ảnh định dạng PNG, JPG, WEBP hoặc GIF', 'error');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    utils.showToast('Ảnh mã QR vượt quá 2MB. Vui lòng chọn ảnh nhẹ hơn.', 'error');
    return;
  }
  empModalPendingQrFile = file;
  empModalRemoveQr = false;
  const preview = document.getElementById('emp-form-qr-preview');
  const hint = document.getElementById('emp-form-qr-hint');
  const rmBtn = document.getElementById('btn-emp-remove-qr');
  if (hint) hint.textContent = `Đã chọn ảnh QR: ${file.name || 'từ clipboard'} (${Math.round(file.size / 1024)} KB) — sẽ tải lên khi bấm Lưu.`;
  if (rmBtn) rmBtn.style.display = 'inline-flex';
  if (preview) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      preview.src = ev.target.result;
      preview.style.display = 'block';
    };
    reader.readAsDataURL(file);
  }
  // Tự động cắt gọn mã QR thành khung vuông sắc nét + đọc Ngân hàng & Số tài khoản
  if (window.VietQrDecoder) {
    empModalQrProcessPromise = window.VietQrDecoder.autoFillFromFile(file, {
      bankEl: document.getElementById('emp-form-bank-name'),
      accountEl: document.getElementById('emp-form-bank-account'),
      ownerEl: document.getElementById('emp-form-bank-owner'),
      statusEl: hint,
      previewEl: preview,
      onCroppedFile: (croppedFile) => {
        empModalPendingQrFile = croppedFile;
      }
    }).catch(() => null);
  }
}

window.markEmpModalRemoveQr = function() {
  empModalPendingQrFile = null;
  empModalRemoveQr = true;
  const inp = document.getElementById('emp-form-qr-file');
  const preview = document.getElementById('emp-form-qr-preview');
  const hint = document.getElementById('emp-form-qr-hint');
  const rmBtn = document.getElementById('btn-emp-remove-qr');
  if (inp) inp.value = '';
  if (preview) { preview.src = ''; preview.style.display = 'none'; }
  if (hint) hint.textContent = 'Ảnh QR hiện tại sẽ được xóa khi bạn bấm Lưu.';
  if (rmBtn) rmBtn.style.display = 'none';
};

document.addEventListener('paste', (e) => {
  const modal = document.getElementById('employee-modal');
  if (!modal || !modal.classList.contains('active')) return;
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) {
        e.preventDefault();
        applyEmpModalQrFile(blob);
        utils.showToast('Đã dán ảnh mã QR ngân hàng vào hồ sơ!', 'info');
        break;
      }
    }
  }
});

function resetEmpModalQrUI(existingPath = '', empId = null) {
  empModalPendingQrFile = null;
  empModalRemoveQr = false;
  const inp = document.getElementById('emp-form-qr-file');
  const preview = document.getElementById('emp-form-qr-preview');
  const hint = document.getElementById('emp-form-qr-hint');
  const rmBtn = document.getElementById('btn-emp-remove-qr');
  if (inp) inp.value = '';
  if (existingPath) {
    const fileKey = String(existingPath).split('/').pop() || 'qr';
    let src = existingPath;
    if (!/^https?:\/\//i.test(existingPath) && !existingPath.startsWith('data:')) {
      if (empId) {
        src = `${API_BASE}/employees.php?action=get_bank_qr&id=${encodeURIComponent(empId)}&v=${encodeURIComponent(fileKey)}`;
      } else {
        const appBase = (typeof window.__APP_BASE__ === 'string' && window.__APP_BASE__)
          ? window.__APP_BASE__
          : (typeof APP_BASE === 'string' ? APP_BASE : '');
        src = `${appBase}/frontend/${existingPath.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '')}`;
      }
    }
    if (preview) {
      preview.onerror = () => {
        preview.style.display = 'none';
        if (hint) hint.textContent = 'Không tìm thấy file ảnh QR trên máy chủ — bấm "Tải ảnh mã QR lên" (hệ thống sẽ tự điền NH & STK).';
      };
      preview.src = src;
      preview.style.display = 'block';
    }
    if (hint) hint.textContent = 'Đang có ảnh mã QR ngân hàng — bấm Chọn ảnh hoặc Ctrl+V để thay thế.';
    if (rmBtn) rmBtn.style.display = 'inline-flex';
  } else {
    if (preview) { preview.src = ''; preview.style.display = 'none'; }
    if (hint) hint.textContent = 'Hỗ trợ ảnh chụp mã QR ngân hàng (PNG/JPG ≤ 2MB) — có thể bấm Ctrl+V để dán trực tiếp khi mở form này.';
    if (rmBtn) rmBtn.style.display = 'none';
  }
}

function openAddModal() {
  document.getElementById('emp-modal-title').textContent = 'Thêm Hồ Sơ Giáo Viên Mới';
  document.getElementById('emp-form-id').value = '';
  document.getElementById('emp-form-code').value = '';
  document.getElementById('emp-form-name').value = '';
  document.getElementById('emp-form-position').value = '';
  document.getElementById('emp-form-phone').value = '';
  if (document.getElementById('emp-form-bank-name')) document.getElementById('emp-form-bank-name').value = '';
  if (document.getElementById('emp-form-bank-account')) document.getElementById('emp-form-bank-account').value = '';
  if (document.getElementById('emp-form-bank-owner')) document.getElementById('emp-form-bank-owner').value = '';
  resetEmpModalQrUI('');
  fillHrProfileFields(null);
  switchHrTab(1);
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
  probEndDateManuallyEdited = false;
  window._origEditSalarySnap = null;
  syncAllStartDateInputs('');
  syncBothProbEndDateInputs('');
  if (document.getElementById('emp-form-resigned-date')) document.getElementById('emp-form-resigned-date').value = '';
  toggleResignedDateField();

  toggleAccountFields(true);

  calcEmpDailyRateLive();
  toggleSalaryFields('FIXED');
  // Thu gọn các accordion nâng cao khi thêm mới để form gọn nhẹ
  document.getElementById('acc-fixed-probation')?.removeAttribute('open');
  document.getElementById('acc-fixed-extra')?.removeAttribute('open');
  document.getElementById('acc-hourly-probation')?.removeAttribute('open');
  ['emp-form-base-salary', 'emp-form-travel-rate', 'emp-form-efficiency-bonus', 'emp-form-ot-rate', 'emp-form-hourly-rate', 'emp-form-hourly-travel-rate'].forEach(id => {
    document.getElementById(id)?.dispatchEvent(new Event('input'));
  });
  document.getElementById('employee-modal').classList.add('active');
  utils.initIcons();

  // Hiện bộ chọn GV/NV + nút tự nhảy mã và tự động gọi CSDL để lấy mã kế tiếp chưa trùng
  empCodeManuallyEdited = false;
  updatePrefixSwitchUI('GV');
  const prefixSwitch = document.getElementById('emp-code-prefix-switch');
  if (prefixSwitch) prefixSwitch.style.display = 'inline-flex';
  const regenBtn = document.getElementById('btn-regen-emp-code');
  if (regenBtn) regenBtn.style.display = 'inline-flex';
  fetchNextEmployeeCode(false, 'GV').then(() => {
    setTimeout(() => document.getElementById('emp-form-name')?.focus(), 80);
  });
}

window.openEditModal = function(id, startTab = 1, focusBankSection = false) {
  const emp = allEmployees.find(e => e.id == id);
  if (!emp) return;

  document.getElementById('emp-modal-title').textContent = `Hồ Sơ Nhân Sự: ${emp.full_name} (${emp.employee_code})`;
  document.getElementById('emp-form-id').value = emp.id;
  document.getElementById('emp-form-code').value = emp.employee_code;
  document.getElementById('emp-form-name').value = emp.full_name;
  document.getElementById('emp-form-position').value = emp.position || '';
  document.getElementById('emp-form-phone').value = emp.phone || '';
  if (document.getElementById('emp-form-bank-name')) document.getElementById('emp-form-bank-name').value = emp.bank_name || '';
  if (document.getElementById('emp-form-bank-account')) document.getElementById('emp-form-bank-account').value = emp.bank_account || '';
  if (document.getElementById('emp-form-bank-owner')) document.getElementById('emp-form-bank-owner').value = emp.bank_owner || '';
  resetEmpModalQrUI(emp.bank_qr_image || '', emp.id);
  fillHrProfileFields(emp);
  window._origEditSalarySnap = {
    base: parseFloat(emp.base_salary || 0),
    offBase: parseFloat(emp.official_salary || 0),
    hourly: parseFloat(emp.hourly_rate || 0),
    offHourly: parseFloat(emp.official_hourly_rate || 0)
  };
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

  // Đồng bộ ngày vào làm & ngày kết thúc thử việc (tự động +1 tháng nếu có ngày vào làm mà chưa lưu ngày hết TV)
  syncAllStartDateInputs(emp.start_date || '');
  const expectedAutoEnd = emp.start_date ? addOneMonthStr(emp.start_date) : '';
  const initialProbEnd = emp.probation_end_date || expectedAutoEnd || '';
  probEndDateManuallyEdited = Boolean(emp.probation_end_date && expectedAutoEnd && emp.probation_end_date !== expectedAutoEnd);
  syncBothProbEndDateInputs(initialProbEnd);

  calcEmpDailyRateLive();

  document.getElementById('emp-form-time-frame').value = emp.time_frame || '';
  document.getElementById('emp-form-std-hours').value = emp.standard_hours || '8.0';
  document.getElementById('emp-form-time-in').value = emp.default_time_in ? emp.default_time_in.substring(0, 5) : '';
  document.getElementById('emp-form-time-out').value = emp.default_time_out ? emp.default_time_out.substring(0, 5) : '';
  if (document.getElementById('emp-form-notes')) document.getElementById('emp-form-notes').value = emp.notes || '';

  if (document.getElementById('emp-form-status')) document.getElementById('emp-form-status').value = emp.status || 'ACTIVE';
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
  // Tự mở accordion nếu nhân viên đang có dữ liệu thử việc / phụ cấp thêm
  const hasFixedProb = parseFloat(emp.probation_salary || 0) > 0;
  const hasFixedExtra = parseFloat(emp.boarding_allowance || 0) > 0 || emp.has_hourly_work == 1;
  const hasHourlyProb = parseFloat(emp.probation_hourly_rate || 0) > 0 || parseFloat(emp.probation_boarding_rate || 0) > 0;
  const accFP = document.getElementById('acc-fixed-probation');
  const accFE = document.getElementById('acc-fixed-extra');
  const accHP = document.getElementById('acc-hourly-probation');
  if (accFP) accFP.open = hasFixedProb;
  if (accFE) accFE.open = hasFixedExtra;
  if (accHP) accHP.open = hasHourlyProb;

  ['emp-form-base-salary', 'emp-form-travel-rate', 'emp-form-efficiency-bonus', 'emp-form-ot-rate', 'emp-form-hourly-rate', 'emp-form-hourly-travel-rate'].forEach(inpId => {
    document.getElementById(inpId)?.dispatchEvent(new Event('input'));
  });

  document.getElementById('employee-modal').classList.add('active');
  utils.initIcons();

  // Hiện/đồng bộ tiền tố theo mã hiện có, ẩn nút tự nhảy mã khi đang chỉnh sửa hồ sơ cũ
  empCodeManuallyEdited = true;
  updatePrefixSwitchUI((emp.employee_code || '').toUpperCase().startsWith('NV') ? 'NV' : 'GV');
  const prefixSwitch = document.getElementById('emp-code-prefix-switch');
  if (prefixSwitch) prefixSwitch.style.display = 'none';
  const regenBtn = document.getElementById('btn-regen-emp-code');
  const hintEl = document.getElementById('emp-code-auto-hint');
  if (regenBtn) regenBtn.style.display = 'none';
  if (hintEl) hintEl.textContent = 'Mã định danh hồ sơ hiện tại';

  const targetTab = (typeof startTab === 'boolean') ? (startTab ? 5 : 1) : (Number(startTab) || 1);
  switchHrTab(targetTab);

  if (focusBankSection || startTab === true) {
    setTimeout(() => {
      document.getElementById('emp-bank-qr-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }
};

window.closeEmployeeModal = function() {
  document.getElementById('employee-modal').classList.remove('active');
};

async function saveEmployee() {
  const id = document.getElementById('emp-form-id').value;
  let code = document.getElementById('emp-form-code').value.trim().toUpperCase();
  const name = document.getElementById('emp-form-name').value.trim();

  if (!name) {
    utils.showToast('Vui lòng điền Họ và Tên giáo viên', 'error');
    document.getElementById('emp-form-name')?.focus();
    return;
  }

  // Nếu đang thêm mới mà ô Mã nhân sự trống -> tự nhảy mã từ CSDL trước khi lưu
  if (!id && !code) {
    await fetchNextEmployeeCode(false, currentCodePrefix);
    code = document.getElementById('emp-form-code').value.trim().toUpperCase();
  }
  if (id && !code) {
    utils.showToast('Vui lòng điền Mã Nhân Sự', 'error');
    return;
  }

  const salaryType = document.getElementById('emp-form-salary-type').value;

  const hrExt = collectHrProfilePayload();

  const payload = {
    branch_id: currentBranchId,
    employee_code: code,
    code_prefix: currentCodePrefix,
    full_name: name,
    birth_date: hrExt.birth_date,
    gender: hrExt.gender,
    cccd_number: hrExt.cccd_number,
    position: document.getElementById('emp-form-position').value.trim(),
    department: hrExt.department,
    phone: document.getElementById('emp-form-phone').value.trim(),
    personal_email: hrExt.personal_email,
    bank_name: document.getElementById('emp-form-bank-name')?.value.trim() || '',
    bank_account: document.getElementById('emp-form-bank-account')?.value.trim() || '',
    bank_owner: document.getElementById('emp-form-bank-owner')?.value.trim() || '',
    salary_type: salaryType,
    time_frame: document.getElementById('emp-form-time-frame').value.trim(),
    standard_hours: parseFloat(document.getElementById('emp-form-std-hours').value) || 8.0,
    default_time_in: normalizeTime24(document.getElementById('emp-form-time-in').value) || null,
    default_time_out: normalizeTime24(document.getElementById('emp-form-time-out').value) || null,
    status: document.getElementById('emp-form-status')?.value || 'ACTIVE',
    start_date: document.getElementById('emp-form-start-date')?.value || null,
    resigned_date: (document.getElementById('emp-form-status')?.value === 'RESIGNED') ? (document.getElementById('emp-form-resigned-date')?.value || null) : null,
    notes: document.getElementById('emp-form-notes') ? document.getElementById('emp-form-notes').value.trim() : '',
    hr_profile: hrExt.hr_profile
  };

  const origSnap = window._origEditSalarySnap;
  if (salaryType === 'HOURLY') {
    payload.hourly_rate = parseFloat(document.getElementById('emp-form-hourly-rate')?.value) || 120000;
    const hasExt = Boolean(document.getElementById('emp-form-has-extended-shifts')?.checked);
    payload.has_extended_shifts = hasExt ? 1 : 0;
    payload.boarding_base_salary = hasExt ? (parseFloat(document.getElementById('emp-form-boarding-base-salary')?.value) || 0) : 0;
    payload.boarding_allowance = parseFloat(document.getElementById('emp-form-hourly-board-rate')?.value) || 0;
    payload.morning_rate = hasExt ? (parseFloat(document.getElementById('emp-form-morning-rate')?.value) || 0) : 0;
    payload.evening_rate = hasExt ? (parseFloat(document.getElementById('emp-form-evening-rate')?.value) || 0) : 0;
    payload.probation_hourly_rate = parseFloat(document.getElementById('emp-form-probation-hourly-rate')?.value) || 0;
    const rawOffHourly = parseFloat(document.getElementById('emp-form-official-hourly-rate')?.value) || 0;
    const hourlyChangedInMain = origSnap && Math.abs(payload.hourly_rate - origSnap.hourly) > 0.01;
    const offHourlyUntouched = origSnap && Math.abs(rawOffHourly - origSnap.offHourly) < 0.01;
    const offHourlySynced = origSnap && (origSnap.offHourly <= 0 || Math.abs(origSnap.offHourly - origSnap.hourly) < 0.01);
    payload.official_hourly_rate = (rawOffHourly <= 0 || (hourlyChangedInMain && offHourlyUntouched && (offHourlySynced || payload.probation_hourly_rate <= 0)))
      ? payload.hourly_rate
      : rawOffHourly;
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
    const rawOffSal = parseFloat(document.getElementById('emp-form-official-salary')?.value) || 0;
    const baseChangedInMain = origSnap && Math.abs(payload.base_salary - origSnap.base) > 0.01;
    const offSalUntouched = origSnap && Math.abs(rawOffSal - origSnap.offBase) < 0.01;
    const offSalSynced = origSnap && (origSnap.offBase <= 0 || Math.abs(origSnap.offBase - origSnap.base) < 0.01);
    payload.official_salary = (rawOffSal <= 0 || (baseChangedInMain && offSalUntouched && (offSalSynced || payload.probation_salary <= 0)))
      ? (payload.base_salary || 0)
      : rawOffSal;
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
    const savedEmpId = id ? parseInt(id, 10) : (res.data?.id ? parseInt(res.data.id, 10) : 0);
    if (savedEmpId > 0 && empModalRemoveQr) {
      await api.put(`employees.php?action=update_bank_info&id=${savedEmpId}`, {
        bank_name: payload.bank_name,
        bank_account: payload.bank_account,
        bank_owner: payload.bank_owner,
        remove_qr_image: true
      });
    }
    let qrUploadFailedMsg = '';
    if (empModalQrProcessPromise) {
      try { await empModalQrProcessPromise; } catch (_) {}
      empModalQrProcessPromise = null;
    }
    if (savedEmpId > 0 && empModalPendingQrFile) {
      const fd = new FormData();
      fd.append('qr_image', empModalPendingQrFile, empModalPendingQrFile.name || 'qr_bank.png');
      const upRes = await api.upload(`employees.php?action=upload_bank_qr&id=${savedEmpId}`, fd);
      if (upRes.status !== 'success') {
        qrUploadFailedMsg = upRes.message || 'Đã lưu hồ sơ nhưng tải ảnh QR lên máy chủ thất bại';
      }
    }
    // Tải lên toàn bộ giấy tờ đính kèm (Nhóm 7) đang chờ nếu vừa tạo mới nhân sự
    if (savedEmpId > 0 && Object.keys(empModalPendingDocs).length > 0) {
      for (const [docKey, fileObj] of Object.entries(empModalPendingDocs)) {
        const fd = new FormData();
        fd.append('doc_file', fileObj, fileObj.name || `${docKey}.pdf`);
        await api.upload(`employees.php?action=upload_hr_doc&id=${savedEmpId}&doc_type=${encodeURIComponent(docKey)}`, fd);
      }
    }
    empModalPendingQrFile = null;
    empModalRemoveQr = false;
    empModalPendingDocs = {};

    if (qrUploadFailedMsg) {
      utils.showToast(qrUploadFailedMsg, 'error');
      await loadEmployees();
      return;
    }

    utils.showToast(id ? 'Cập nhật thành công!' : 'Thêm giáo viên mới thành công!', 'success');
    closeEmployeeModal();
    await loadEmployees();
  } else {
    utils.showToast(res.message || 'Lỗi khi lưu dữ liệu', 'error');
  }
}

window.deleteEmployee = function(id) {
  const emp = allEmployees.find(e => e.id == id);
  const name = emp ? `${emp.full_name} (${emp.employee_code})` : 'giáo viên này';
  const defaultDate = emp?.resigned_date || new Date().toISOString().split('T')[0];

  const idInput = document.getElementById('del-emp-id');
  const nameEl = document.getElementById('del-emp-name');
  const dateInput = document.getElementById('del-emp-resigned-date');
  if (idInput) idInput.value = id;
  if (nameEl) nameEl.textContent = name;
  if (dateInput) dateInput.value = defaultDate;

  document.getElementById('delete-employee-modal')?.classList.add('active');
  utils.initIcons();
};

window.closeDeleteEmployeeModal = function() {
  document.getElementById('delete-employee-modal')?.classList.remove('active');
};

async function confirmResignEmployee() {
  const id = document.getElementById('del-emp-id')?.value;
  const rDate = (document.getElementById('del-emp-resigned-date')?.value || '').trim();
  if (!id || !rDate) {
    utils.showToast('Vui lòng chọn ngày nghỉ việc', 'warning');
    return;
  }
  const res = await api.delete('employees.php', { id, resigned_date: rDate });
  if (res.status === 'success') {
    utils.showToast(`Đã chuyển trạng thái nghỉ việc (${utils.formatDate(rDate)})`, 'success');
    closeDeleteEmployeeModal();
    await loadEmployees();
  } else {
    utils.showToast(res.message || 'Lỗi khi cập nhật trạng thái', 'error');
  }
}

async function confirmPermanentDeleteEmployee() {
  const id = document.getElementById('del-emp-id')?.value;
  const name = document.getElementById('del-emp-name')?.textContent || 'giáo viên này';
  if (!id) return;
  if (!confirm(`CẢNH BÁO: Bạn có chắc muốn XÓA VĨNH VIỄN "${name}"? Toàn bộ dữ liệu liên quan sẽ bị xóa sạch.`)) return;

  const res = await api.delete('employees.php', { id, permanent: 1 });
  if (res.status === 'success') {
    utils.showToast('Đã xóa vĩnh viễn giáo viên khỏi hệ thống', 'success');
    closeDeleteEmployeeModal();
    await loadEmployees();
  } else {
    utils.showToast(res.message || 'Lỗi khi xóa', 'error');
  }
}
