/**
 * TIỆN ÍCH CHUNG (UTILS) — HAPPYKIDS HRM (WARM BOTANICAL TEAL & CREAM)
 */

// Chuyên đề 7.3: Tự động tắt console debug trên domain production (giữ nguyên trên localhost)
(function silenceConsoleOnProduction() {
  try {
    const host = String(window.location?.hostname || '').toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local') || host === '.test';
    if (!isLocal && typeof window.console === 'object') {
      const noop = function() {};
      ['log', 'debug', 'info', 'warn', 'table', 'trace'].forEach(fn => {
        try { window.console[fn] = noop; } catch (_) {}
      });
    }
  } catch (_) {}
})();

const utils = {
  // Mã hóa ký tự HTML chống Stored/Reflected XSS (Chuyên đề 4.2)
  escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  // Lọc URL chống javascript:/vbscript:/file:/data:text/html (Chuyên đề 4.2)
  sanitizeUrl(url, allowDataImage = false) {
    if (!url || typeof url !== 'string') return '';
    const cleaned = url.replace(/[\u0000-\u001F\u007F-\u009F\s]+/g, '').trim();
    if (!cleaned) return '';
    if (cleaned.startsWith('/') || cleaned.startsWith('./') || cleaned.startsWith('../') || cleaned.startsWith('#')) {
      return url.trim();
    }
    const lower = cleaned.toLowerCase();
    if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:') || lower.startsWith('tel:')) {
      return url.trim();
    }
    if (allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(cleaned)) {
      return url.trim();
    }
    return '';
  },

  // Lọc HTML bằng DOMParser chống DOM XSS (Chuyên đề 4.2)
  sanitizeRichHtml(rawHtml) {
    if (!rawHtml || typeof rawHtml !== 'string') return '';
    try {
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      const blockedTags = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'APPLET', 'SVG', 'MATH', 'BASE', 'FORM', 'META', 'LINK', 'STYLE']);
      const walk = (node) => {
        const children = Array.from(node.childNodes || []);
        for (const child of children) {
          if (child.nodeType === 1) {
            if (blockedTags.has(child.tagName.toUpperCase())) {
              child.remove();
              continue;
            }
            for (const attr of Array.from(child.attributes || [])) {
              const name = attr.name.toLowerCase();
              const val = attr.value || '';
              if (name.startsWith('on') || name === 'srcdoc') {
                child.removeAttribute(attr.name);
                continue;
              }
              if (name === 'href' || name === 'src') {
                const safe = this.sanitizeUrl(val, name === 'src');
                if (!safe) child.removeAttribute(attr.name);
                else child.setAttribute(attr.name, safe);
              }
              if (name === 'style' && /(expression\s*\(|javascript:|@import|url\s*\()/i.test(val)) {
                child.removeAttribute(attr.name);
              }
            }
            if (child.tagName.toUpperCase() === 'A' && child.getAttribute('target') === '_blank') {
              child.setAttribute('rel', 'noopener noreferrer');
            }
            walk(child);
          }
        }
      };
      walk(doc.body);
      return doc.body.innerHTML;
    } catch (_) {
      return this.escapeHtml(rawHtml);
    }
  },

  // Định dạng tiền tệ VNĐ: 7500000 -> "7.500.000 ₫"
  formatCurrency(amount) {
    if (isNaN(amount) || amount === null || amount === '') return '0 ₫';
    return new Intl.NumberFormat('vi-VN').format(Math.round(Number(amount))) + ' ₫';
  },

  // Định dạng ngày: "2026-10-20" -> "20/10/2026"
  formatDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  },

  // Lấy chữ cái đầu làm Avatar fallback (VD: "Nguyễn Thị Khánh Vy" -> "KV")
  getInitials(fullName) {
    if (!fullName) return 'GV';
    const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  },

  // Toast thông báo thông minh (Desktop: dưới-phải | Mobile: trên ngay dưới Topbar)
  showToast(message, type = 'success') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const icons = {
      success: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
      error: '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>',
      warning: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>',
      info: '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line>'
    };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${icons[type] || icons.info}
      </svg>
      <span>${this.escapeHtml(message)}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.22s ease';
      setTimeout(() => toast.remove(), 240);
    }, 3200);
  },

  // Lấy chi nhánh hiện tại đang được chọn (lưu trong localStorage)
  getCurrentBranchId() {
    return parseInt(localStorage.getItem('happykids_branch_id') || '1', 10);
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

  // Đóng mở sidebar (Desktop: collapse | Tablet/Mobile <= 991.98px: off-canvas drawer + backdrop)
  closeMobileSidebar() {
    const sidebar = document.querySelector('.app-sidebar');
    const backdrop = document.querySelector('.sidebar-backdrop');
    if (sidebar) sidebar.classList.remove('show');
    if (backdrop) backdrop.classList.remove('show');
  },

  openMobileSidebar() {
    const sidebar = document.querySelector('.app-sidebar');
    const backdrop = document.querySelector('.sidebar-backdrop');
    if (sidebar) sidebar.classList.add('show');
    if (backdrop) backdrop.classList.add('show');
  },

  // Khởi tạo tính năng Thu gọn / Mở rộng Sidebar + Drawer Mobile + Bottom Navigation Bar
  initSidebarToggle() {
    const sidebar = document.querySelector('.app-sidebar');
    if (!sidebar) return;

    // 1. Tạo lớp phủ tối xanh (backdrop) khi mở sidebar trên mobile/tablet
    let backdrop = document.querySelector('.sidebar-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop no-print';
      document.body.appendChild(backdrop);
      backdrop.addEventListener('click', () => this.closeMobileSidebar());
    }

    // 2. Phục hồi trạng thái collapse trên desktop (>= 992px)
    const savedState = localStorage.getItem('happykids_sidebar_collapsed');
    if (savedState === '1' && window.innerWidth >= 992) {
      document.body.classList.add('sidebar-collapsed');
    }

    // 3. Gán sự kiện nút toggle
    const toggleBtns = document.querySelectorAll('.btn-toggle-sidebar, #btn-sidebar-collapse, #btn-toggle-sidebar');
    toggleBtns.forEach(btn => {
      if (btn.dataset.toggleBound) return;
      btn.dataset.toggleBound = 'true';

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();

        if (window.innerWidth <= 991.98) {
          if (sidebar.classList.contains('show')) {
            this.closeMobileSidebar();
          } else {
            this.openMobileSidebar();
          }
        } else {
          document.body.classList.toggle('sidebar-collapsed');
          const isCollapsed = document.body.classList.contains('sidebar-collapsed');
          localStorage.setItem('happykids_sidebar_collapsed', isCollapsed ? '1' : '0');
          this.updateSidebarToggleUI();
        }
      });
    });

    // Đóng drawer khi chọn link trên mobile
    sidebar.querySelectorAll('.nav-item').forEach(link => {
      if (!link.dataset.drawerBound) {
        link.dataset.drawerBound = 'true';
        link.addEventListener('click', () => {
          if (window.innerWidth <= 991.98) this.closeMobileSidebar();
        });
      }
    });

    // Đóng drawer khi nhấn ESC
    if (!document.body.dataset.escDrawerBound) {
      document.body.dataset.escDrawerBound = 'true';
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.closeMobileSidebar();
      });
    }

    this.updateSidebarToggleUI();
    this.initMobileBottomNav();
  },

  // Tự động gắn thanh điều hướng đáy (Bottom Navigation Bar - 5 mục chính) cho thiết bị di động
  initMobileBottomNav() {
    if (document.querySelector('.mobile-nav')) return;
    if (!document.querySelector('.app-sidebar')) return;

    const appBase = typeof window.__APP_BASE__ === 'string' ? window.__APP_BASE__ : '';
    const normPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    const relSeg = appBase && normPath.startsWith(appBase.toLowerCase())
      ? normPath.slice(appBase.length).replace(/^\/+/, '')
      : (normPath.split('/').pop() || '');
    const currentSlug = relSeg.replace(/\.html$/, '') || 'dashboard';

    const items = [
      { slug: 'dashboard', href: './', icon: 'layout-dashboard', label: 'Tổng quan' },
      { slug: 'cham-cong', href: 'cham-cong', icon: 'calendar-check', label: 'Chấm công' },
      { slug: 'nhan-su', href: 'nhan-su', icon: 'users', label: 'Nhân sự' },
      { slug: 'tinh-luong', href: 'tinh-luong', icon: 'calculator', label: 'Tính lương' },
      { slug: 'phieu-luong', href: 'phieu-luong', icon: 'receipt', label: 'Phiếu lương' }
    ];

    const nav = document.createElement('nav');
    nav.className = 'mobile-nav no-print';
    nav.setAttribute('aria-label', 'Điều hướng di động');
    nav.innerHTML = items.map(it => {
      const isActive = (currentSlug === it.slug) || (it.slug === 'dashboard' && (currentSlug === '' || currentSlug === 'index'));
      return `
        <a href="${it.href}" class="mobile-nav__item ${isActive ? 'active' : ''}">
          <i data-lucide="${it.icon}"></i>
          <span>${it.label}</span>
        </a>
      `;
    }).join('');

    document.body.appendChild(nav);
    this.initIcons();
  },

  updateSidebarToggleUI() {
    const isCollapsed = document.body.classList.contains('sidebar-collapsed');
    const toggleBtns = document.querySelectorAll('.btn-toggle-sidebar, #btn-toggle-sidebar');
    toggleBtns.forEach(btn => {
      const textSpan = btn.querySelector('.btn-toggle-text');
      if (textSpan) {
        textSpan.textContent = isCollapsed ? 'Mở Menu' : 'Thu gọn';
      }
      btn.setAttribute('title', isCollapsed ? 'Mở rộng thanh Menu' : 'Thu gọn thanh Menu');
    });
    this.initIcons();
  },

  // Hiển thị gợi ý số tiền định dạng VNĐ cho các ô nhập liệu số
  bindCurrencyHint(inputId, hintId, suffix = '') {
    const inp = document.getElementById(inputId);
    const hint = document.getElementById(hintId);
    if (!inp || !hint) return;
    const render = () => {
      const val = parseFloat(String(inp.value || '').replace(/[^0-9.-]/g, ''));
      if (!isNaN(val) && val > 0) {
        hint.textContent = this.formatCurrency(val) + (suffix ? ' ' + suffix : '');
        hint.style.display = 'inline-block';
      } else {
        hint.textContent = '';
        hint.style.display = 'none';
      }
    };
    inp.addEventListener('input', render);
    render();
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
      const dow = new Date(y, m - 1, d).getDay();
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

  // Lấy tên gọi cuối cùng chuẩn hóa NFC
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

// Tự động kích hoạt tính năng thu gọn / mở rộng menu & thanh điều hướng di động trên toàn bộ website
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => utils.initSidebarToggle());
} else {
  utils.initSidebarToggle();
}
