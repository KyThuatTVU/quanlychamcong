/**
 * API WRAPPER: KẾT NỐI AN TOÀN VỚI BACKEND PHP REST API & MYSQL
 * - Tự động gửi Cookie phiên (same-origin) & header X-CSRF-Token cho POST/PUT/DELETE.
 * - Tự động lấy mới & retry 1 lần khi gặp HTTP 419 (CSRF Token hết hạn).
 * - Xử lý thống nhất HTTP 401 (hết phiên) và HTTP 429 (Rate Limit).
 */

const APP_BASE = typeof window.__APP_BASE__ === 'string'
  ? window.__APP_BASE__
  : (window.location.pathname.includes('/frontend/pages/')
      ? window.location.pathname.split('/frontend/pages/')[0]
      : '');
const API_BASE = `${APP_BASE}/backend/api`;

function appRouteUrl(route = '') {
  const clean = String(route || '').replace(/^\/+/, '');
  return clean ? `${APP_BASE}/${clean}` : `${APP_BASE}/`;
}

function isOnLoginPage() {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p.endsWith('/login') || p.endsWith('/login.html');
}

const api = {
  _csrfToken: '',

  setCsrfToken(token) {
    if (typeof token === 'string' && token.trim() !== '') {
      this._csrfToken = token.trim();
    }
  },

  _captureCsrfFromResponse(response, json) {
    const hdr = response && response.headers ? response.headers.get('X-CSRF-Token') : '';
    if (hdr) this.setCsrfToken(hdr);
    if (json && json.data && typeof json.data.csrf_token === 'string') {
      this.setCsrfToken(json.data.csrf_token);
    }
  },

  async ensureCsrfToken(forceRefresh = false) {
    if (this._csrfToken && !forceRefresh) {
      return this._csrfToken;
    }
    try {
      const url = new URL(`${API_BASE}/me.php`, window.location.origin);
      url.searchParams.set('action', 'csrf');
      const res = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' }
      });
      const json = await res.json().catch(() => null);
      this._captureCsrfFromResponse(res, json);
    } catch (e) {
      console.error('[Security] Không thể nạp CSRF Token:', e);
    }
    return this._csrfToken;
  },

  async _request(method, endpoint, { params = null, body = null, _retriedCsrf = false } = {}) {
    const url = new URL(`${API_BASE}/${endpoint}`, window.location.origin);
    if (params && typeof params === 'object') {
      Object.keys(params).forEach(key => {
        if (params[key] !== undefined && params[key] !== null) {
          url.searchParams.append(key, params[key]);
        }
      });
    }

    const isMutating = method === 'POST' || method === 'PUT' || method === 'DELETE';
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };

    if (isMutating) {
      const token = await this.ensureCsrfToken(false);
      if (token) {
        headers['X-CSRF-Token'] = token;
      }
    }

    const fetchOpts = {
      method,
      credentials: 'same-origin',
      headers
    };
    if (body !== null && (method === 'POST' || method === 'PUT')) {
      fetchOpts.body = JSON.stringify(body);
    }

    try {
      const response = await fetch(url.toString(), fetchOpts);
      const json = await response.json().catch(() => ({
        status: 'error',
        message: `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`
      }));

      this._captureCsrfFromResponse(response, json);

      // Tự động làm mới CSRF token và thử lại 1 lần nếu nhận HTTP 419
      if (response.status === 419 && isMutating && !_retriedCsrf) {
        await this.ensureCsrfToken(true);
        return this._request(method, endpoint, { params, body, _retriedCsrf: true });
      }

      // Chuyển về trang đăng nhập nếu phiên hết hạn ở các API nghiệp vụ
      const isAuthEndpoint = endpoint.startsWith('me.php') || endpoint.startsWith('auth_google.php');
      if (response.status === 401 && !isAuthEndpoint && !isOnLoginPage()) {
        window.location.href = appRouteUrl('login');
      }

      return json;
    } catch (error) {
      console.error(`[Database API Error] ${method} ${endpoint}:`, error);
      return {
        status: 'error',
        message: 'Không thể kết nối đến máy chủ PHP/MySQL. Vui lòng kiểm tra Apache & MySQL trong XAMPP.'
      };
    }
  },

  async get(endpoint, params = {}) {
    return this._request('GET', endpoint, { params });
  },

  async post(endpoint, body = {}) {
    return this._request('POST', endpoint, { body });
  },

  async put(endpoint, body = {}) {
    return this._request('PUT', endpoint, { body });
  },

  async delete(endpoint, params = {}) {
    return this._request('DELETE', endpoint, { params });
  },

  // Tải tệp/ảnh (multipart/form-data) kèm CSRF Token và tự động retry nếu 419
  async upload(endpoint, formData, _retriedCsrf = false) {
    const url = new URL(`${API_BASE}/${endpoint}`, window.location.origin);
    const headers = { 'Accept': 'application/json' };
    const token = await this.ensureCsrfToken(false);
    if (token) headers['X-CSRF-Token'] = token;

    try {
      const response = await fetch(url.toString(), {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: formData
      });
      const json = await response.json().catch(() => ({
        status: 'error',
        message: `Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`
      }));
      this._captureCsrfFromResponse(response, json);

      if (response.status === 419 && !_retriedCsrf) {
        await this.ensureCsrfToken(true);
        return this.upload(endpoint, formData, true);
      }
      if (response.status === 401 && !isOnLoginPage()) {
        window.location.href = appRouteUrl('login');
      }
      return json;
    } catch (error) {
      console.error(`[Database API Error] UPLOAD ${endpoint}:`, error);
      return {
        status: 'error',
        message: 'Không thể tải ảnh lên máy chủ. Vui lòng thử lại.'
      };
    }
  }
};
