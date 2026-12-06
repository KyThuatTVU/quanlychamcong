/**
 * TIỆN ÍCH CHUNG (UTILS)
 */

const utils = {
  // Định dạng tiền tệ VNĐ: 7500000 -> "7.500.000 ₫"
  formatCurrency(amount) {
    if (isNaN(amount) || amount === null) return '0 ₫';
    return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' ₫';
  },

  // Định dạng ngày: "2026-10-20" -> "20/10/2026"
  formatDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  },

  // Toast thông báo góc phải màn hình
  showToast(message, type = 'success') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        ${type === 'success' 
          ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>'
          : '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>'}
      </svg>
      <span>${message}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  },

  // Lấy chi nhánh hiện tại đang được chọn (lưu trong localStorage)
  getCurrentBranchId() {
    return parseInt(localStorage.getItem('happykids_branch_id') || '1');
  },

  setCurrentBranchId(id) {
    localStorage.setItem('happykids_branch_id', id);
  },

  // Khởi tạo Lucide icons nếu thư viện đã nạp
  initIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  },

  // Khởi tạo tính năng Thu gọn / Mở rộng Sidebar (lưu vào localStorage)
  initSidebarToggle() {
    const savedState = localStorage.getItem('happykids_sidebar_collapsed');
    if (savedState === '1') {
      document.body.classList.add('sidebar-collapsed');
    }

    const toggleBtns = document.querySelectorAll('.btn-toggle-sidebar, #btn-sidebar-collapse, #btn-toggle-sidebar');
    toggleBtns.forEach(btn => {
      // Tránh gán trùng lặp
      if (btn.dataset.toggleBound) return;
      btn.dataset.toggleBound = 'true';

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        document.body.classList.toggle('sidebar-collapsed');
        const isCollapsed = document.body.classList.contains('sidebar-collapsed');
        localStorage.setItem('happykids_sidebar_collapsed', isCollapsed ? '1' : '0');
        this.updateSidebarToggleUI();
      });
    });

    this.updateSidebarToggleUI();
  },

  updateSidebarToggleUI() {
    const isCollapsed = document.body.classList.contains('sidebar-collapsed');
    const toggleBtns = document.querySelectorAll('.btn-toggle-sidebar, #btn-toggle-sidebar');
    toggleBtns.forEach(btn => {
      const textSpan = btn.querySelector('.btn-toggle-text');
      if (textSpan) {
        textSpan.textContent = isCollapsed ? 'Mở Menu' : 'Thu gọn Menu';
      }
      btn.setAttribute('title', isCollapsed ? 'Mở rộng thanh Menu' : 'Thu gọn thanh Menu để xem toàn màn hình');
    });
    this.initIcons();
  },

  // Thống kê lịch của 1 tháng (số ngày, số Chủ Nhật, số Thứ 7, số ngày công chuẩn theo từng chế độ)
  getMonthCalendarInfo(month, year) {
    const now = new Date();
    const m = parseInt(month, 10) || (now.getMonth() + 1);
    const y = parseInt(year, 10) || now.getFullYear();
    const daysInMonth = new Date(y, m, 0).getDate();
    let sundays = 0;
    let saturdays = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = new Date(y, m - 1, d).getDay(); // 0=CN, 6=T7
      if (dow === 0) sundays++;
      else if (dow === 6) saturdays++;
    }
    return {
      month: m,
      year: y,
      daysInMonth,
      sundays,
      saturdays,
      offSunDays: daysInMonth - sundays,
      offSatSunDays: daysInMonth - sundays - saturdays,
      halfSatDays: daysInMonth - sundays - (saturdays * 0.5)
    };
  },

  // Suy luận chế độ ngày công chuẩn từ hồ sơ nhân viên (tương thích ngược dữ liệu cũ)
  inferStdDaysMode(emp) {
    if (!emp || typeof emp !== 'object') return 'AUTO_OFF_SUN';
    const valid = ['AUTO_OFF_SUN', 'AUTO_OFF_SAT_SUN', 'AUTO_HALF_SAT', 'FIXED'];
    if (emp.std_days_mode && valid.includes(emp.std_days_mode)) {
      return emp.std_days_mode;
    }
    const schedule = String(emp.work_schedule || '').toLowerCase();
    const notes = String(emp.notes || emp.emp_notes || '').toLowerCase();
    const saved = parseFloat(emp.standard_work_days || emp.emp_std_days || 0);
    if (
      schedule.includes('thứ 6') ||
      schedule.includes('t6') ||
      notes.includes('thứ 2 đến thứ 6') ||
      (saved >= 20 && saved <= 23)
    ) {
      return 'AUTO_OFF_SAT_SUN';
    }
    if (saved > 0 && (saved < 20 || saved > 28)) {
      return 'FIXED';
    }
    return 'AUTO_OFF_SUN';
  },

  // Tính ngày công chuẩn cho nhân viên theo tháng/năm (Cách A: ngày lễ vẫn giữ nguyên ngày chuẩn)
  calcStandardWorkDays(empOrMode, month, year, fallbackDays = 26) {
    const now = new Date();
    const m = parseInt(month, 10) || (now.getMonth() + 1);
    const y = parseInt(year, 10) || now.getFullYear();

    let mode = 'AUTO_OFF_SUN';
    let fixedVal = parseFloat(fallbackDays) || 26;
    if (typeof empOrMode === 'string') {
      mode = empOrMode || 'AUTO_OFF_SUN';
    } else if (empOrMode && typeof empOrMode === 'object') {
      mode = this.inferStdDaysMode(empOrMode);
      const empSaved = parseFloat(empOrMode.standard_work_days || empOrMode.emp_std_days || 0);
      if (empSaved > 0) fixedVal = empSaved;
    }

    if (mode === 'FIXED') {
      return fixedVal > 0 ? fixedVal : 26;
    }

    const info = this.getMonthCalendarInfo(m, y);
    if (mode === 'AUTO_OFF_SAT_SUN') return info.offSatSunDays;
    if (mode === 'AUTO_HALF_SAT') return info.halfSatDays;
    return info.offSunDays;
  },

  getStdDaysModeLabel(mode) {
    switch (mode) {
      case 'AUTO_OFF_SAT_SUN': return 'Tự động (Nghỉ T7 & CN)';
      case 'AUTO_HALF_SAT': return 'Tự động (Nghỉ CN & nửa T7)';
      case 'FIXED': return 'Cố định theo HĐ';
      case 'AUTO_OFF_SUN':
      default:
        return 'Tự động (Nghỉ CN)';
    }
  },

  // Lấy tên gọi cuối cùng chuẩn hóa NFC (VD: "TRẦN THỊ NHƯ Ý" -> "ý")
  getVietnameseGivenName(fullName) {
    if (!fullName) return '';
    const parts = String(fullName).normalize('NFC').trim().toLowerCase().split(/\s+/);
    return parts.length ? parts[parts.length - 1] : '';
  },

  // Kiểm tra nhân sự thuộc nhóm khấu trừ Tiền áo (chỉ tháng 11: Ý & Thư)
  isUniformEmployeeNov(emp, month) {
    if (parseInt(month, 10) !== 11 || !emp) return false;
    const full = String(emp.full_name || '').normalize('NFC').toLowerCase();
    const given = this.getVietnameseGivenName(full);
    return given === 'ý' || given === 'thư' || full.includes('như ý') || full.includes('anh thư');
  },

  // Kiểm tra nhân sự thuộc nhóm Dạy thế nhân 2 ngày đó (chỉ tháng 11: Linh)
  isSubstituteEmployeeNov(emp, month) {
    if (parseInt(month, 10) !== 11 || !emp) return false;
    const full = String(emp.full_name || '').normalize('NFC').toLowerCase();
    const given = this.getVietnameseGivenName(full);
    return given === 'linh' || full.includes('thùy linh') || full.includes('thuỳ linh');
  }
};

// Tự động kích hoạt tính năng thu gọn / mở rộng menu trên toàn bộ website
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => utils.initSidebarToggle());
} else {
  utils.initSidebarToggle();
}
