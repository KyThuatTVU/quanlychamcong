/**
 * HappyKids-CK — Xuất ảnh Phiếu Lương (PNG 2× Retina) để gửi Zalo
 * Thuần HTML5 Canvas: không thư viện ngoài, không CDN, chạy offline.
 * Đọc trực tiếp giá trị đang hiển thị trên phiếu (kể cả các ô vừa sửa tay).
 */
(function () {
  'use strict';

  const FONT = "'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif";
  const W = 860;            // chiều rộng logic (CSS px)
  const SCALE = 2;          // Retina
  const PAD = 36;
  const C = {
    brand: '#0B4239',
    brand2: '#0B5E4E',
    text: '#1F2A27',
    muted: '#6B7C76',
    line: '#D9E3DF',
    soft: '#F3F6F5',
    danger: '#BE123C',
    gold: '#B45309'
  };

  let slipBlob = null;
  let slipObjectUrl = null;
  let slipFilename = 'PhieuLuong.png';

  /* ----------------------------- Helpers ----------------------------- */
  const $ = (id) => document.getElementById(id);
  const txt = (id, fb = '') => {
    const el = $(id);
    const v = el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '';
    return v || fb;
  };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  function isVisible(el) {
    if (!el) return false;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    return getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
  }

  function imgReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0);
  }

  /** Lấy các dòng text từ 1 ô bảng: thay input bằng giá trị, bỏ nút/phần no-print, tách dòng theo khối div */
  function cellLines(td) {
    if (!td) return [];
    // Đánh dấu phần tử đang ẩn trên màn hình (trừ phần chỉ-in) để loại khỏi ảnh
    const marked = [];
    td.querySelectorAll('*').forEach(el => {
      if (el.classList.contains('print-only-inline')) return;
      if (getComputedStyle(el).display === 'none') {
        el.setAttribute('data-snap-hide', '1');
        marked.push(el);
      }
    });
    const clone = td.cloneNode(true);
    marked.forEach(el => el.removeAttribute('data-snap-hide'));
    // Đồng bộ giá trị input thật -> clone (cloneNode không mang theo giá trị người dùng vừa gõ)
    const srcInputs = td.querySelectorAll('input, select, textarea');
    const dstInputs = clone.querySelectorAll('input, select, textarea');
    dstInputs.forEach((inp, i) => {
      const src = srcInputs[i];
      let val = '';
      if (src) {
        if (src.tagName === 'SELECT') val = src.options[src.selectedIndex]?.text || '';
        else if (src.type === 'checkbox' || src.type === 'radio') val = '';
        else if (src.type === 'file') val = '';
        else val = src.value;
      }
      inp.replaceWith(document.createTextNode(val ? ` ${val} ` : ''));
    });
    clone.querySelectorAll('[data-snap-hide]').forEach(n => n.remove());
    clone.querySelectorAll('.no-print, button, script, style, i[data-lucide], svg').forEach(n => n.remove());
    clone.querySelectorAll('div, p, br, li, tr').forEach(n => n.after(document.createTextNode('\n')));
    return (clone.textContent || '')
      .split('\n')
      .map(clean)
      .filter(Boolean);
  }

  function isZeroValue(lines) {
    if (!lines.length) return true;
    const j = lines.join(' ').replace(/\s/g, '').toLowerCase();
    return ['0', '0đ', '0₫', '—', '-', '--', '0vnđ'].includes(j);
  }

  /** Thu thập các dòng khoản mục đang hiển thị trên phiếu */
  function collectSlipRows() {
    const rows = [];
    const trs = document.querySelectorAll('#print-area .excel-table > tbody > tr');
    trs.forEach(tr => {
      if (!isVisible(tr)) return;
      if (tr.classList.contains('no-print') || tr.classList.contains('row-review')) return;
      if (tr.querySelector('.slip-custom-chip')) return;
      const tds = tr.querySelectorAll(':scope > td');
      if (tds.length < 2) return;

      const labelLines = cellLines(tds[0]);
      const valueLines = cellLines(tds[1]);
      const isTotal = tr.classList.contains('row-total-income');
      const isNet = tr.classList.contains('row-net-salary');
      const isDeduct = tr.id === 'row-deductions' || tr.classList.contains('slip-custom-deduct');

      if (!isTotal && !isNet && isZeroValue(valueLines)) return;
      if (!labelLines.length && !valueLines.length) return;

      rows.push({
        label: labelLines[0] || '',
        sub: labelLines.slice(1).join(' · '),
        values: valueLines,
        kind: isNet ? 'net' : (isTotal ? 'total' : (isDeduct ? 'deduct' : 'normal'))
      });
    });
    return rows;
  }

  function wrap(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW || !cur) {
        cur = test;
      } else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawContain(ctx, img, x, y, w, h) {
    const r = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * r;
    const dh = img.naturalHeight * r;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /* --------------------------- Thu thập dữ liệu --------------------------- */
  function collectData(includeBank) {
    const qrImg = document.querySelector('#qr-image-box img');
    const account = txt('qr-disp-account', '--');
    const bank = txt('qr-disp-bank', '');
    const hasBank = includeBank && ((account && account !== '--') || imgReady(qrImg));
    const showSign = $('chk-show-signature') ? $('chk-show-signature').checked : true;
    const reviewEl = $('inp-director-review');

    return {
      logo: document.querySelector('.slip-org-logo img'),
      orgName: 'Trung tâm Phát triển Kĩ năng sống và Giáo dục ngoài giờ chính khóa HappyKidsCK',
      branch: txt('disp-branch-header', 'Cơ sở Càng Long'),
      address: '419 ấp Thái Bình, xã Càng Long, Vĩnh Long',
      title: txt('disp-slip-title', 'PHIẾU LƯƠNG CÁ NHÂN'),
      period: txt('disp-period-full', ''),
      periodCode: txt('disp-month-code', ''),
      name: txt('disp-full-name', '--'),
      code: txt('disp-emp-code', '--'),
      position: txt('disp-position', '--'),
      branchShort: txt('disp-branch-short', ''),
      rows: collectSlipRows(),
      review: clean(reviewEl ? reviewEl.value : ''),
      hasBank,
      bank: bank && bank !== 'Chưa cập nhật' ? bank : '',
      account: account !== '--' ? account : '',
      owner: txt('qr-disp-owner', '--') !== '--' ? txt('qr-disp-owner') : '',
      content: txt('qr-disp-content', '--') !== '--' ? txt('qr-disp-content') : '',
      netForBank: txt('disp-net-salary', ''),
      qrImg: imgReady(qrImg) ? qrImg : null,
      signDate: txt('disp-sign-date', ''),
      signImg: showSign && imgReady($('img-director-signature')) && isVisible($('sign-img-wrapper')) ? $('img-director-signature') : null,
      empSignName: txt('disp-sign-emp-name', txt('disp-full-name', ''))
    };
  }

  /* ------------------------------ Vẽ phiếu ------------------------------ */
  function paint(ctx, d) {
    const innerW = W - PAD * 2;
    let y = PAD;

    // Nền
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, 100000);

    // 1. Letterhead
    const logoSize = 78;
    if (imgReady(d.logo)) drawContain(ctx, d.logo, PAD, y, logoSize, logoSize);
    const hx = PAD + logoSize + 16;
    const hw = W - PAD - hx;
    ctx.textBaseline = 'top';
    ctx.fillStyle = C.brand;
    ctx.font = `700 16px ${FONT}`;
    let hy = y + 4;
    wrap(ctx, d.orgName.toUpperCase(), hw).forEach(l => { ctx.fillText(l, hx, hy); hy += 21; });
    ctx.fillStyle = C.muted;
    ctx.font = `500 12.5px ${FONT}`;
    hy += 2;
    ctx.fillText(`Tên giao dịch: HappyKidsCK  ·  Cơ sở hoạt động: ${d.branch}`, hx, hy); hy += 18;
    ctx.fillText(`Địa chỉ: ${d.address}`, hx, hy); hy += 18;
    y = Math.max(y + logoSize, hy) + 12;

    ctx.fillStyle = C.brand;
    ctx.fillRect(PAD, y, innerW, 2.5);
    ctx.fillRect(PAD, y + 5, innerW, 0.8);
    y += 24;

    // 2. Tiêu đề
    ctx.textAlign = 'center';
    ctx.fillStyle = C.brand;
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText(d.title.toUpperCase(), W / 2, y); y += 34;
    ctx.fillStyle = C.muted;
    ctx.font = `500 13.5px ${FONT}`;
    ctx.fillText(`Kỳ lương: ${d.period}${d.periodCode ? `  (Mã kỳ: ${d.periodCode})` : ''}`, W / 2, y); y += 30;
    ctx.textAlign = 'left';

    // 3. Thông tin nhân sự 2×2
    const rowH = 36;
    const colW = innerW / 2;
    const lblW = 118;
    const info = [
      ['Họ và tên', d.name, 'Mã nhân sự', d.code],
      ['Chức vụ', d.position, 'Cơ sở làm việc', d.branchShort || d.branch]
    ];
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    info.forEach((r, i) => {
      const ry = y + i * rowH;
      for (let c = 0; c < 2; c++) {
        const cx = PAD + c * colW;
        ctx.fillStyle = C.soft;
        ctx.fillRect(cx, ry, lblW, rowH);
        ctx.strokeRect(cx, ry, colW, rowH);
        ctx.beginPath(); ctx.moveTo(cx + lblW, ry); ctx.lineTo(cx + lblW, ry + rowH); ctx.stroke();
        ctx.fillStyle = C.muted;
        ctx.font = `600 12.5px ${FONT}`;
        ctx.fillText(r[c * 2], cx + 10, ry + 11);
        ctx.fillStyle = C.text;
        ctx.font = (i === 0 && c === 0) ? `800 14px ${FONT}` : `600 13.5px ${FONT}`;
        const val = wrap(ctx, r[c * 2 + 1], colW - lblW - 18)[0];
        ctx.fillText(val, cx + lblW + 10, ry + 10);
      }
    });
    y += rowH * 2 + 20;

    // 4. Bảng khoản mục
    const labelColW = 300;
    const valX = PAD + innerW - 14;
    const valMaxW = innerW - labelColW - 28;

    ctx.fillStyle = C.brand;
    roundRect(ctx, PAD, y, innerW, 36, 8);
    ctx.fill();
    ctx.fillRect(PAD, y + 18, innerW, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText('KHOẢN MỤC', PAD + 14, y + 11);
    ctx.textAlign = 'right';
    ctx.fillText('CHI TIẾT / SỐ TIỀN (VNĐ)', valX, y + 11);
    ctx.textAlign = 'left';
    y += 36;

    d.rows.forEach((r, idx) => {
      // đo chiều cao dòng
      const isNet = r.kind === 'net';
      const isTotal = r.kind === 'total';
      const valFont = isNet ? `800 19px ${FONT}` : (isTotal ? `800 15px ${FONT}` : `600 13.5px ${FONT}`);
      const subFont = `500 12px ${FONT}`;
      ctx.font = valFont;
      const valLines = [];
      r.values.forEach((v, vi) => {
        ctx.font = vi === 0 ? valFont : subFont;
        wrap(ctx, v, valMaxW).forEach(l => valLines.push({ t: l, main: vi === 0 }));
      });
      ctx.font = `600 13.5px ${FONT}`;
      const labLines = wrap(ctx, r.label, labelColW - 24);
      ctx.font = subFont;
      const subLines = r.sub ? wrap(ctx, r.sub, labelColW - 24) : [];
      const lineH = isNet ? 26 : 19;
      const leftH = labLines.length * 19 + subLines.length * 16;
      const rightH = valLines.reduce((s, l) => s + (l.main ? lineH : 17), 0);
      const h = Math.max(leftH, rightH) + 20;

      // nền
      if (isNet) ctx.fillStyle = '#E3F2EC';
      else if (isTotal) ctx.fillStyle = C.soft;
      else ctx.fillStyle = idx % 2 ? '#FCFDFD' : '#FFFFFF';
      ctx.fillRect(PAD, y, innerW, h);
      ctx.strokeStyle = C.line;
      ctx.beginPath(); ctx.moveTo(PAD, y + h); ctx.lineTo(PAD + innerW, y + h); ctx.stroke();
      if (isNet) {
        ctx.fillStyle = C.brand2;
        ctx.fillRect(PAD, y, 4, h);
      }

      // nhãn
      let ly = y + 10;
      ctx.fillStyle = isNet ? C.brand : (isTotal ? C.brand : C.text);
      ctx.font = (isNet || isTotal) ? `800 14px ${FONT}` : `600 13.5px ${FONT}`;
      labLines.forEach(l => { ctx.fillText(l, PAD + 14, ly); ly += 19; });
      ctx.fillStyle = C.muted;
      ctx.font = subFont;
      subLines.forEach(l => { ctx.fillText(l, PAD + 14, ly); ly += 16; });

      // giá trị
      let vy = y + 10;
      ctx.textAlign = 'right';
      valLines.forEach(l => {
        if (l.main) {
          ctx.font = valFont;
          ctx.fillStyle = isNet ? C.brand : (r.kind === 'deduct' ? C.danger : C.text);
          ctx.fillText(l.t, valX, vy);
          vy += lineH;
        } else {
          ctx.font = subFont;
          ctx.fillStyle = C.muted;
          ctx.fillText(l.t, valX, vy);
          vy += 17;
        }
      });
      ctx.textAlign = 'left';
      y += h;
    });
    // viền ngoài bảng
    y += 16;

    // 5. Nhận xét
    if (d.review) {
      ctx.font = `500 13px ${FONT}`;
      const rl = wrap(ctx, d.review, innerW - 32);
      const rh = 34 + rl.length * 19;
      ctx.fillStyle = '#FFFBEB';
      roundRect(ctx, PAD, y, innerW, rh, 10); ctx.fill();
      ctx.strokeStyle = '#FDE68A'; ctx.stroke();
      ctx.fillStyle = C.gold;
      ctx.font = `700 12.5px ${FONT}`;
      ctx.fillText('NHẬN XÉT', PAD + 16, y + 11);
      ctx.fillStyle = C.text;
      ctx.font = `500 13px ${FONT}`;
      let ry = y + 30;
      rl.forEach(l => { ctx.fillText(l, PAD + 16, ry); ry += 19; });
      y += rh + 16;
    }

    // 6. Chuyển khoản
    if (d.hasBank) {
      const qrS = d.qrImg ? 150 : 0;
      const bh = Math.max(qrS + 24, 150);
      ctx.fillStyle = '#F7FAF9';
      roundRect(ctx, PAD, y, innerW, bh, 12); ctx.fill();
      ctx.strokeStyle = C.line; ctx.stroke();
      ctx.fillStyle = C.brand;
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText('THÔNG TIN CHUYỂN KHOẢN', PAD + 18, y + 14);
      const items = [
        ['Số tiền', d.netForBank],
        ['Ngân hàng', d.bank || '—'],
        ['Số tài khoản', d.account || '—'],
        ['Chủ tài khoản', d.owner || '—'],
        ['Nội dung', d.content || '—']
      ];
      let iy = y + 40;
      const textW = innerW - qrS - 60;
      items.forEach(([k, v], i) => {
        ctx.fillStyle = C.muted;
        ctx.font = `500 12.5px ${FONT}`;
        ctx.fillText(k, PAD + 18, iy);
        ctx.fillStyle = i === 0 ? C.brand : C.text;
        ctx.font = i === 0 ? `800 14px ${FONT}` : (i === 2 ? `700 14px ${FONT}` : `600 13px ${FONT}`);
        ctx.fillText(wrap(ctx, v, textW - 120)[0], PAD + 130, iy - 1);
        iy += 21;
      });
      if (d.qrImg) {
        const qx = PAD + innerW - qrS - 14;
        const qy = y + 12;
        ctx.fillStyle = '#FFFFFF';
        roundRect(ctx, qx - 4, qy - 4, qrS + 8, qrS + 8, 8); ctx.fill();
        try { drawContain(ctx, d.qrImg, qx, qy, qrS, qrS); } catch (_) { /* ảnh lỗi -> bỏ qua */ }
      }
      y += bh + 20;
    }

    // 7. Chữ ký
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = `italic 500 12.5px ${FONT}`;
    ctx.fillText(d.signDate, PAD + innerW, y); y += 24;
    const sw = innerW / 3;
    const signs = [
      ['QUẢN LÝ NHÂN SỰ', '(Ký, ghi rõ họ tên)', 'Nguyễn Huỳnh Kỹ Thuật', d.signImg],
      ['NGƯỜI NHẬN LƯƠNG', '(Ký, ghi rõ họ tên)', d.empSignName, null],
      ['GIÁM ĐỐC TRUNG TÂM', '(Ký, đóng dấu, ghi rõ họ tên)', 'Nguyễn Thị Kiều', null]
    ];
    ctx.textAlign = 'center';
    signs.forEach(([t, s, n, img], i) => {
      const cx = PAD + sw * i + sw / 2;
      ctx.fillStyle = C.brand;
      ctx.font = `800 13px ${FONT}`;
      ctx.fillText(t, cx, y);
      ctx.fillStyle = C.muted;
      ctx.font = `italic 500 11.5px ${FONT}`;
      ctx.fillText(s, cx, y + 19);
      if (img) {
        try { drawContain(ctx, img, cx - 70, y + 38, 140, 56); } catch (_) {}
      }
      ctx.fillStyle = C.text;
      ctx.font = `700 13.5px ${FONT}`;
      ctx.fillText(n, cx, y + 104);
    });
    y += 132;

    // 8. Chân trang
    ctx.strokeStyle = C.line;
    ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(PAD + innerW, y); ctx.stroke();
    y += 10;
    ctx.fillStyle = C.muted;
    ctx.font = `500 11.5px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('HappyKidsCK · 419 ấp Thái Bình, xã Càng Long, Vĩnh Long', PAD, y);
    ctx.textAlign = 'right';
    ctx.fillText(`Cơ sở hoạt động: ${d.branch}`, PAD + innerW, y);
    ctx.textAlign = 'left';
    y += 18 + PAD - 10;

    return y;
  }

  function buildPayslipSnapshotCanvas(includeBank, overrides = {}) {
    const d = Object.assign(collectData(includeBank), overrides);
    // Lượt 1: đo chiều cao
    const probe = document.createElement('canvas');
    probe.width = 10; probe.height = 10;
    const height = Math.ceil(paint(probe.getContext('2d'), d));
    // Lượt 2: vẽ thật
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = height * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    paint(ctx, d);
    return canvas;
  }

  /** Ảnh khác domain (VD: VietQR online) sẽ làm "bẩn" canvas -> tải lại bản CORS, lỗi thì bỏ qua */
  function resolveSafeImage(img) {
    return new Promise(resolve => {
      if (!imgReady(img)) return resolve(null);
      let sameOrigin = false;
      try {
        const u = new URL(img.currentSrc || img.src, location.href);
        sameOrigin = u.protocol === 'data:' || u.protocol === 'blob:' || u.origin === location.origin;
      } catch (_) {}
      if (sameOrigin) return resolve(img);
      const fresh = new Image();
      fresh.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 5000);
      fresh.onload = () => { clearTimeout(timer); resolve(fresh.naturalWidth > 0 ? fresh : null); };
      fresh.onerror = () => { clearTimeout(timer); resolve(null); };
      fresh.src = img.currentSrc || img.src;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise(resolve => {
      try { canvas.toBlob(resolve, 'image/png', 1.0); } catch (_) { resolve(null); }
    });
  }

  /* ------------------------------ Modal & hành động ------------------------------ */
  async function regenerate(autoCopy) {
    const statusEl = $('slip-snapshot-status');
    const imgEl = $('slip-snapshot-img');
    const shareBtn = $('btn-slip-snapshot-share');
    const includeBank = $('chk-slip-snapshot-bank') ? $('chk-slip-snapshot-bank').checked : true;
    if (statusEl) statusEl.textContent = 'Đang tạo ảnh phiếu lương...';

    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const qrImg = includeBank ? await resolveSafeImage(document.querySelector('#qr-image-box img')) : null;
      let blob = await canvasToBlob(buildPayslipSnapshotCanvas(includeBank, { qrImg }));
      if (!blob && qrImg) {
        // QR không xuất được (CORS) -> tạo lại ảnh không kèm QR
        blob = await canvasToBlob(buildPayslipSnapshotCanvas(includeBank, { qrImg: null }));
      }
      if (!blob) throw new Error('Không thể xuất ảnh PNG');

      slipBlob = blob;
      const code = txt('disp-emp-code', 'NV').replace(/[^A-Za-z0-9]/g, '') || 'NV';
      const m = (typeof currentMonth !== 'undefined') ? currentMonth : (new Date().getMonth() + 1);
      const yv = (typeof currentYear !== 'undefined') ? currentYear : new Date().getFullYear();
      slipFilename = `PhieuLuong_${code}_T${m}-${yv}.png`;

      if (slipObjectUrl) URL.revokeObjectURL(slipObjectUrl);
      slipObjectUrl = URL.createObjectURL(blob);
      if (imgEl) imgEl.src = slipObjectUrl;

      if (shareBtn) {
        let can = false;
        try {
          const f = new File([blob], slipFilename, { type: 'image/png' });
          can = Boolean(navigator.canShare && navigator.canShare({ files: [f] }));
        } catch (_) {}
        shareBtn.style.display = can ? 'inline-flex' : 'none';
      }
      if (statusEl) statusEl.textContent = 'Ảnh đã sẵn sàng gửi Zalo';
      if (autoCopy) await copyImage(true);
    } catch (err) {
      if (statusEl) statusEl.textContent = 'Không thể tạo ảnh';
      utils.showToast('Lỗi tạo ảnh phiếu lương', 'error');
    }
  }

  async function copyImage(silent) {
    if (!slipBlob) return;
    const statusEl = $('slip-snapshot-status');
    if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': slipBlob })]);
        if (statusEl) statusEl.textContent = '✓ Đã sao chép ảnh! Dán ngay vào Zalo';
        utils.showToast('Đã sao chép ảnh phiếu lương! Mở Zalo và bấm Dán để gửi.', 'success');
        return;
      } catch (_) { /* fallback bên dưới */ }
    }
    if (!silent) {
      const shareBtn = $('btn-slip-snapshot-share');
      if (shareBtn && shareBtn.style.display !== 'none') { await shareImage(); return; }
      if (statusEl) statusEl.textContent = 'Chạm giữ vào ảnh để Sao chép hoặc bấm Tải ảnh PNG';
      utils.showToast('Trình duyệt chưa hỗ trợ chép ảnh trực tiếp — chạm giữ ảnh chọn Sao chép hoặc bấm Tải ảnh PNG.', 'info');
    } else if (statusEl) {
      statusEl.textContent = 'Bấm Sao chép ảnh, Chia sẻ Zalo hoặc chạm giữ ảnh';
    }
  }

  async function shareImage() {
    if (!slipBlob) return;
    try {
      const file = new File([slipBlob], slipFilename, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Phiếu lương ${txt('disp-full-name')}`,
          text: `Phiếu lương ${txt('disp-period-full')} — ${txt('disp-full-name')} — HappyKids-CK`,
          files: [file]
        });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    downloadImage();
  }

  function downloadImage() {
    if (!slipBlob) return;
    const a = document.createElement('a');
    a.href = slipObjectUrl || URL.createObjectURL(slipBlob);
    a.download = slipFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    utils.showToast(`Đã tải ảnh ${slipFilename}`, 'success');
  }

  async function openModal() {
    if (typeof currentEmpId !== 'undefined' && !currentEmpId) {
      utils.showToast('Vui lòng chọn giáo viên trước', 'warning');
      return;
    }
    const modal = $('slip-snapshot-modal');
    if (!modal) return;
    modal.classList.add('active');
    if (window.lucide) lucide.createIcons();
    await regenerate(false);
  }

  window.closeSlipSnapshotModal = function () {
    $('slip-snapshot-modal')?.classList.remove('active');
  };

  /** Hiển thị huy hiệu "Đã khóa sổ" trên phiếu lương */
  window.renderSlipLockIndicator = function (lock) {
    const el = $('slip-lock-indicator');
    if (!el) return;
    const locked = !!(lock && lock.is_locked);
    el.style.display = locked ? 'inline-flex' : 'none';
    if (locked) {
      el.textContent = `🔒 Đã khóa sổ${lock.locked_by ? ' · ' + lock.locked_by : ''}`;
    }
    const saveBtn = $('btn-save-slip');
    if (saveBtn) {
      saveBtn.title = locked
        ? 'Kỳ lương đã khóa sổ — mở khóa ở trang Bảng Lương để lưu chỉnh sửa'
        : 'Lưu phiếu lương (Ctrl + S)';
      saveBtn.style.opacity = locked ? '0.6' : '';
    }
  };

  window.buildPayslipSnapshotCanvas = buildPayslipSnapshotCanvas;

  document.addEventListener('DOMContentLoaded', () => {
    $('btn-slip-zalo-image')?.addEventListener('click', openModal);
    $('btn-slip-snapshot-copy')?.addEventListener('click', () => copyImage(false));
    $('btn-slip-snapshot-share')?.addEventListener('click', shareImage);
    $('btn-slip-snapshot-download')?.addEventListener('click', downloadImage);
    $('chk-slip-snapshot-bank')?.addEventListener('change', () => regenerate(false));
    $('slip-snapshot-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'slip-snapshot-modal') window.closeSlipSnapshotModal();
    });
  });
})();
