/**
 * AUTHENTICATION: ĐĂNG NHẬP (MẬT KHẨU & GOOGLE), PHÂN QUYỀN, CSRF & KIỂM TRA PHIÊN
 */

const auth = {
  currentUser: null,

  // Kiểm tra phiên đăng nhập hiện tại
  async checkSession() {
    const goLogin = () => {
      const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (!p.endsWith('/login') && !p.endsWith('/login.html')) {
        window.location.href = (typeof appRouteUrl === 'function') ? appRouteUrl('login') : 'login';
      }
    };
    try {
      const res = await api.get('me.php');
      if (res.data && res.data.csrf_token) {
        api.setCsrfToken(res.data.csrf_token);
      }
      if (res.status !== 'success' || !res.data) {
        goLogin();
        return null;
      }

      this.currentUser = res.data;
      this.renderUserInfo(res.data);
      this.applyRolePermissions(res.data);
      return res.data;
    } catch (err) {
      goLogin();
      return null;
    }
  },

  getUser() {
    return this.currentUser;
  },

  // Áp dụng giới hạn quyền & phạm vi chi nhánh trên giao diện (đồng bộ với RBAC ở Backend)
  applyRolePermissions(user) {
    const isStaff = (user.role === 'STAFF' || user.role === 'VIEWER');

    // Khóa bộ chọn chi nhánh theo quyền tài khoản nếu bị ràng buộc 1 chi nhánh
    let lockedBranch = null;
    if (user.role === 'ADMIN_CANGLONG') lockedBranch = user.branch_id ? Number(user.branch_id) : 1;
    else if (user.role === 'ADMIN_TANNHUT') lockedBranch = user.branch_id ? Number(user.branch_id) : 2;
    else if (user.role !== 'SUPER_ADMIN' && user.branch_id) lockedBranch = Number(user.branch_id);

    if (lockedBranch) {
      if (typeof utils !== 'undefined' && utils.setCurrentBranchId) {
        utils.setCurrentBranchId(lockedBranch);
      }
      const branchSelect = document.getElementById('sidebar-branch-select');
      if (branchSelect) {
        branchSelect.value = String(lockedBranch);
        Array.from(branchSelect.options).forEach(opt => {
          if (Number(opt.value) !== lockedBranch) {
            opt.disabled = true;
            opt.hidden = true;
          }
        });
      }
    }

    if (isStaff) {
      // 1. Ẩn mục Cấu hình trên thanh điều hướng menu sidebar
      document.querySelectorAll('a[href*="cau-hinh"]').forEach(el => {
        el.style.display = 'none';
        const prevSection = el.previousElementSibling;
        if (prevSection && prevSection.classList.contains('nav-section-title') && prevSection.textContent.includes('Hệ thống')) {
          prevSection.style.display = 'none';
        }
      });

      // 2. Nếu đang cố tình mở trực tiếp trang cau-hinh -> Chặn và đẩy về trang chủ
      const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (p.endsWith('/cau-hinh') || p.endsWith('/cau-hinh.html')) {
        alert('Tài khoản của bạn chỉ có quyền sử dụng các nghiệp vụ (Chấm công, Nhân sự, Tính lương, Phiếu lương, Tổng quan). Không được phép truy cập mục Cấu hình và Quản trị tài khoản.');
        window.location.href = (typeof appRouteUrl === 'function') ? appRouteUrl('') : './';
      }
    }
  },

  renderUserInfo(user) {
    const avatarEl = document.querySelector('.user-avatar');
    const nameEl = document.querySelector('.user-name');
    const roleEl = document.querySelector('.user-role');

    if (avatarEl && user.avatar) avatarEl.src = user.avatar;
    if (nameEl) nameEl.textContent = user.name || user.username || user.email;
    if (roleEl) {
      let roleText = 'Quản trị viên';
      if (user.role === 'SUPER_ADMIN') roleText = 'Quản trị viên';
      else if (user.role === 'ADMIN_CANGLONG') roleText = 'Quản lý Càng Long';
      else if (user.role === 'ADMIN_TANNHUT') roleText = 'Quản lý Tân Nhựt';
      else if (user.role === 'STAFF') roleText = 'Nhân viên nghiệp vụ';
      else if (user.role === 'VIEWER') roleText = 'Người xem';
      roleEl.textContent = roleText;
    }
  },

  // Đăng nhập bằng Tên đăng nhập / Email và Mật khẩu
  async loginPassword(login, password) {
    const res = await api.post('auth_google.php?action=login_password', {
      login,
      password
    });
    if (res.status === 'success' && res.data && res.data.csrf_token) {
      api.setCsrfToken(res.data.csrf_token);
    }
    return res;
  },

  // Đăng nhập bằng Google ID Token (gọi từ Google Identity Services)
  async handleGoogleCallback(response) {
    if (!response || !response.credential) {
      utils.showToast('Không nhận được mã xác thực Google', 'error');
      return;
    }

    utils.showToast('Đang xác thực Google...', 'info');
    const res = await api.post('auth_google.php', {
      credential: response.credential
    });

    if (res.status === 'success') {
      if (res.data && res.data.csrf_token) {
        api.setCsrfToken(res.data.csrf_token);
      }
      utils.showToast('Đăng nhập Google thành công!', 'success');
      setTimeout(() => {
        window.location.href = (typeof appRouteUrl === 'function') ? appRouteUrl('') : './';
      }, 500);
    } else {
      const msg = res.message || 'Đăng nhập thất bại';
      utils.showToast(msg, 'error');
      const errorAlert = document.getElementById('login-error-alert');
      const errorText = document.getElementById('login-error-text');
      if (errorAlert && errorText) {
        errorText.textContent = msg;
        errorAlert.style.display = 'flex';
        utils.initIcons();
      }
    }
  },

  // Đăng xuất qua POST + CSRF (chống CSRF logout qua GET)
  async logout() {
    await api.post('auth_google.php?action=logout', {});
    window.location.href = (typeof appRouteUrl === 'function') ? appRouteUrl('login') : 'login';
  },

  // Lấy Client ID Google từ backend
  async getGoogleClientId() {
    return await api.get('auth_google.php?action=get_client_id');
  },

  // Lưu Client ID Google vào backend
  async saveGoogleClientId(clientId) {
    return await api.post('auth_google.php?action=save_client_id', {
      client_id: clientId
    });
  },

  // Lấy danh sách tài khoản (chỉ admin)
  async getUsers() {
    return await api.get('auth_google.php?action=get_users');
  },

  // Thêm tài khoản mới
  async addUser(userData) {
    return await api.post('auth_google.php?action=add_user', userData);
  },

  // Xóa tài khoản
  async deleteUser(userId) {
    return await api.post('auth_google.php?action=delete_user', { id: userId });
  }
};
