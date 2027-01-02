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
    brand: '#1B365D',
    brand2: '#243B53',
    text: '#111827',
    muted: '#475569',
    line: '#94A3B8',
    lineSoft: '#CBD5E1',
    soft: '#F4F6F9',
    headBg: '#EEF2F6',
    danger: '#9F1239',
    gold: '#92400E'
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
    clone.querySelectorAll('.slip-row-hint, .no-print, button, script, style, i[data-lucide], i.fas, i.far, svg').forEach(n => n.remove());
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

  /** Thu thập các dòng khoản mục đang hiển thị trên phiếu (kèm phân nhóm 1-2-3 dễ đọc) */
  function collectSlipRows() {
    const raw = [];
    const trs = document.querySelectorAll('#print-area .excel-table > tbody > tr');
    trs.forEach(tr => {
      if (!isVisible(tr)) return;
      if (tr.classList.contains('no-print') || tr.classList.contains('row-review') || tr.classList.contains('print-hide-zero')) return;
      if (tr.querySelector('.slip-custom-chip')) return;

      if (tr.classList.contains('slip-section-row')) {
        const title = clean(tr.textContent);
        if (title) raw.push({ label: title, sub: '', values: [], kind: 'section' });
        return;
      }

      const tds = tr.querySelectorAll(':scope > td');
      if (tds.length < 2) return;

      let labelLines = cellLines(tds[0]);
      let valueLines = cellLines(tds[1]);
      let rowSub = '';
      let showSub = false;
      const isTotal = tr.classList.contains('row-total-income');
      const isNet = tr.classList.contains('row-net-salary');
      const isDeduct = tr.id === 'row-deductions' || tr.classList.contains('slip-custom-deduct');
      const isWideDetail = tr.id === 'row-probation-official' || tr.id === 'row-slot-breakdown';

      // Định dạng rõ công thức dòng Bán trú: số ngày × đơn giá (kèm Lương BT ÷ Ngày chuẩn nếu có)
      if (tr.id === 'row-boarding') {
        let formula = '';
        if (typeof window.getBoardingDetailText === 'function') {
          formula = clean(window.getBoardingDetailText());
        }
        if (!formula) {
          const fmtN = (x) => Math.round(Number(x) || 0).toLocaleString('vi-VN');
          const parseN = (v) => parseFloat(String(v || '0').replace(',', '.')) || 0;
          const parseVnd = (v) => parseInt(String(v || '0').replace(/[^0-9]/g, ''), 10) || 0;
          const slipD = typeof window.getCurrentSlipData === 'function' ? window.getCurrentSlipData() : null;
          let bDays = parseN($('inp-boarding-days')?.value) || parseN(slipD?.total_boarding_days);
          const bBase = parseN($('inp-boarding-base-salary')?.value) || parseN(slipD?.boarding_base_salary);
          const bStd = parseN($('inp-boarding-std-days')?.value) || parseN(slipD?.boarding_std_days);
          const bRateInp = parseN($('inp-boarding-rate')?.value) || parseN(slipD?.effective_boarding_rate || slipD?.boarding_rate);
          const bPay = parseVnd($('inp-boarding')?.value);
          let unitRate = (bBase > 0 && bStd > 0) ? Math.round(bBase / bStd) : Math.round(bRateInp);
          if (bDays <= 0 && bPay > 0 && unitRate > 0) {
            const exactDiv = (bBase > 0 && bStd > 0) ? (bBase / bStd) : unitRate;
            const inferred = Math.round((bPay / exactDiv) * 2) / 2;
            if (inferred > 0 && Math.abs(Math.round(inferred * exactDiv) - bPay) <= 1500) {
              bDays = inferred;
            }
          }
          if (bDays > 0 && unitRate <= 0 && bPay > 0) {
            unitRate = Math.round(bPay / bDays);
          }
          if (bDays > 0) {
            const bDaysStr = bDays.toFixed(1).replace(/\.0$/, '');
            const bStdStr = (Math.round(bStd * 10) / 10).toString();
            if (bBase > 0 && bStd > 0) {
              formula = `${bDaysStr} ngày × ${fmtN(unitRate)} đ/ng (${fmtN(bBase)} ÷ ${bStdStr} ng)`;
            } else if (unitRate > 0) {
              formula = `${bDaysStr} ngày × ${fmtN(unitRate)} đ/ng`;
            } else {
              formula = `${bDaysStr} ngày`;
            }
          } else {
            formula = clean($('disp-boarding-detail-print')?.textContent || '').replace(/^\(|\)$/g, '').trim();
          }
        }
        labelLines = ['Bán trú'];
        if (formula) {
          rowSub = formula;
          showSub = true;
        }
      }

      // Định dạng sạch 1 dòng / mục cho bảng Chi tiết tính ca sáng & chiều/tối
      if (tr.id === 'row-slot-breakdown') {
        const mSlotsEl = $('inp-diff-m-slots');
        const mRateEl = $('inp-diff-m-rate');
        const eSlotsEl = $('inp-diff-e-slots');
        const eRateEl = $('inp-diff-e-rate');
        if (mSlotsEl && eSlotsEl) {
          const fmtN = (x) => Math.round(Number(x) || 0).toLocaleString('vi-VN');
          const ms = parseFloat(mSlotsEl.value || '0') || 0;
          const mr = parseFloat(mRateEl?.value || '0') || 0;
          const es = parseFloat(eSlotsEl.value || '0') || 0;
          const er = parseFloat(eRateEl?.value || '0') || 0;
          const mp = Math.round(ms * mr);
          const ep = Math.round(es * er);
          const lines = [];
          if (ms > 0) lines.push(`Ca sáng: ${ms} ca × ${fmtN(mr)} đ = ${fmtN(mp)} đ`);
          if (es > 0) lines.push(`Ca chiều/tối: ${es} ca × ${fmtN(er)} đ = ${fmtN(ep)} đ`);
          const totS = Math.round((ms + es) * 100) / 100;
          lines.push(`Tổng ${totS} ca = ${fmtN(mp + ep)} đ`);
          valueLines = lines;
        }
      }

      if (!isTotal && !isNet && isZeroValue(valueLines)) return;
      if (!labelLines.length && !valueLines.length) return;

      raw.push({
        label: labelLines[0] || '',
        sub: showSub ? rowSub : '',
        showSub,
        values: valueLines,
        wideDetail: isWideDetail,
        kind: isNet ? 'net' : (isTotal ? 'total' : (isDeduct ? 'deduct' : 'normal'))
      });
    });

    // Bỏ tiêu đề nhóm nếu không có dòng số liệu nào thuộc nhóm đó
    const rows = [];
    for (let i = 0; i < raw.length; i++) {
      if (raw[i].kind === 'section') {
        const next = raw[i + 1];
        if (!next || next.kind === 'section') continue;
      }
      rows.push(raw[i]);
    }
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
    if (typeof window.syncPrintZeroVisibility === 'function') {
      window.syncPrintZeroVisibility();
    }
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
      heroTotal: txt('hero-total-income', txt('disp-total-income', '0 đ')),
      heroDeduct: txt('hero-deductions', '0 đ'),
      heroNet: txt('hero-net-salary', txt('disp-net-salary', '0 đ')),
      netForBank: txt('disp-net-salary', ''),
      qrImg: imgReady(qrImg) ? qrImg : null,
      signDate: txt('disp-sign-date', ''),
      signImg: showSign && imgReady($('img-director-signature')) && isVisible($('sign-img-wrapper')) ? $('img-director-signature') : null,
      directorSignImg: showSign && imgReady($('img-director-stamp-signature')) && isVisible($('director-sign-img-wrapper')) ? $('img-director-stamp-signature') : null,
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
    y += rowH * 2 + 16;

    // 4. Bảng khoản mục (gọn 1 dòng, tỷ lệ cột 66% / 34% cân đối chuẩn chứng từ nhân sự)
    const labelColW = Math.round(innerW * 0.66);
    const valX = PAD + innerW - 12;
    const valMaxW = innerW - labelColW - 22;
    const tableTopY = y;

    ctx.fillStyle = C.headBg;
    ctx.fillRect(PAD, y, innerW, 31);
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD, y, innerW, 31);
    ctx.fillStyle = C.brand;
    ctx.fillRect(PAD, y + 29, innerW, 2);
    ctx.font = `800 12px ${FONT}`;
    ctx.fillText('KHOẢN MỤC', PAD + 12, y + 8);
    ctx.textAlign = 'right';
    ctx.fillText('SỐ TIỀN / CHI TIẾT (VNĐ)', valX, y + 8);
    ctx.textAlign = 'left';
    y += 31;

    d.rows.forEach((r) => {
      if (r.kind === 'section') {
        const sh = 26;
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(PAD, y, innerW, sh);
        ctx.strokeStyle = C.line;
        ctx.strokeRect(PAD, y, innerW, sh);
        ctx.fillStyle = C.brand;
        ctx.font = `800 11px ${FONT}`;
        ctx.fillText(r.label.toUpperCase(), PAD + 12, y + 7);
        y += sh;
        return;
      }
      // đo chiều cao dòng (gọn 1 dòng; riêng dòng Chi tiết/Chế độ lương mở rộng cột phải để không xuống dòng vụn)
      const isNet = r.kind === 'net';
      const isTotal = r.kind === 'total';
      const rowLabelW = r.wideDetail ? Math.round(innerW * 0.28) : labelColW;
      const rowValMaxW = innerW - rowLabelW - 24;
      const valFont = isNet ? `800 16.5px ${FONT}` : (isTotal ? `800 13.5px ${FONT}` : (r.wideDetail ? `600 12px ${FONT}` : `600 13px ${FONT}`));
      const subFont = `400 11.5px ${FONT}`;
      ctx.font = valFont;
      const valLines = [];
      r.values.forEach((v, vi) => {
        ctx.font = (vi === 0 && !r.wideDetail) ? valFont : (r.wideDetail && vi === r.values.length - 1 ? `700 12px ${FONT}` : subFont);
        wrap(ctx, v, rowValMaxW).forEach(l => valLines.push({ t: l, main: vi === 0 && !r.wideDetail, boldDetail: r.wideDetail && vi === r.values.length - 1 }));
      });
      ctx.font = `500 12.5px ${FONT}`;
      const labLines = wrap(ctx, r.label, rowLabelW - 22);
      ctx.font = `500 11.5px ${FONT}`;
      const subLines = (r.showSub && r.sub) ? wrap(ctx, r.sub, rowLabelW - 22) : [];
      const lineH = isNet ? 22 : 17;
      const leftH = labLines.length * 17 + (subLines.length ? subLines.length * 15 + 3 : 0);
      const rightH = valLines.reduce((s, l) => s + (l.main ? lineH : 16), 0);
      const h = Math.max(leftH, rightH) + 14;

      // nền
      if (isNet) ctx.fillStyle = C.headBg;
      else if (isTotal) ctx.fillStyle = '#F8FAFC';
      else ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(PAD, y, innerW, h);
      ctx.strokeStyle = C.lineSoft;
      ctx.lineWidth = 1;
      ctx.strokeRect(PAD, y, innerW, h);
      // kẻ dọc chia 2 cột
      ctx.beginPath();
      ctx.moveTo(PAD + rowLabelW, y);
      ctx.lineTo(PAD + rowLabelW, y + h);
      ctx.stroke();

      if (isNet) {
        ctx.fillStyle = C.brand;
        ctx.fillRect(PAD, y, innerW, 1.5);
        ctx.fillRect(PAD, y + h - 3.5, innerW, 1.1);
        ctx.fillRect(PAD, y + h - 1.2, innerW, 1.1);
      }

      // nhãn
      let ly = y + 7;
      ctx.fillStyle = isNet ? C.brand : (isTotal ? C.text : '#1E293B');
      ctx.font = (isNet || isTotal) ? `800 13px ${FONT}` : (subLines.length ? `700 12.5px ${FONT}` : `500 12.5px ${FONT}`);
      labLines.forEach(l => { ctx.fillText(l, PAD + 12, ly); ly += 17; });
      if (subLines.length) {
        ly += 2;
        ctx.fillStyle = C.muted;
        ctx.font = `500 11.5px ${FONT}`;
        subLines.forEach(l => { ctx.fillText(l, PAD + 12, ly); ly += 15; });
      }

      // giá trị
      let vy = y + 7;
      ctx.textAlign = 'right';
      valLines.forEach(l => {
        if (l.main) {
          ctx.font = valFont;
          ctx.fillStyle = isNet ? C.brand : (r.kind === 'deduct' ? C.danger : C.text);
          ctx.fillText(l.t, valX, vy);
          vy += lineH;
        } else if (l.boldDetail) {
          ctx.font = `700 12px ${FONT}`;
          ctx.fillStyle = C.brand;
          ctx.fillText(l.t, valX, vy);
          vy += 16;
        } else {
          ctx.font = subFont;
          ctx.fillStyle = r.wideDetail ? '#334155' : C.muted;
          ctx.fillText(l.t, valX, vy);
          vy += 16;
        }
      });
      ctx.textAlign = 'left';
      y += h;
    });
    // viền ngoài đậm bảng lương
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD, tableTopY, innerW, y - tableTopY);
    y += 14;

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

    // 6. Chuyển khoản (gọn gàng chuẩn chứng từ: trái là hàng TK thẳng lối, phải là mã QR vuông 112px)
    if (d.hasBank) {
      const qrS = d.qrImg ? 112 : 0;
      const headH = 28;
      const bodyH = Math.max(qrS + 18, 114);
      const bh = headH + bodyH;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(PAD, y, innerW, bh);
      ctx.fillStyle = C.headBg;
      ctx.fillRect(PAD, y, innerW, headH);
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(PAD, y, innerW, bh);
      ctx.beginPath(); ctx.moveTo(PAD, y + headH); ctx.lineTo(PAD + innerW, y + headH); ctx.stroke();

      ctx.fillStyle = C.brand;
      ctx.font = `800 11.5px ${FONT}`;
      ctx.fillText('THÔNG TIN CHUYỂN KHOẢN', PAD + 12, y + 7);
      const items = [
        ['Số tiền', d.netForBank],
        ['Ngân hàng', d.bank || '—'],
        ['Số tài khoản', d.account || '—'],
        ['Chủ tài khoản', d.owner || '—'],
        ['Nội dung', d.content || '—']
      ];
      let iy = y + headH + 11;
      const textW = innerW - qrS - 44;
      items.forEach(([k, v], i) => {
        ctx.fillStyle = C.muted;
        ctx.font = `500 12px ${FONT}`;
        ctx.fillText(k, PAD + 12, iy);
        ctx.fillStyle = i === 0 ? C.brand : C.text;
        ctx.font = i === 0 ? `800 13.5px ${FONT}` : (i === 2 ? `700 13px ${FONT}` : `600 12.5px ${FONT}`);
        ctx.fillText(wrap(ctx, v, textW - 110)[0], PAD + 122, iy - 1);
        iy += 19.5;
      });
      if (d.qrImg) {
        const qx = PAD + innerW - qrS - 12;
        const qy = y + headH + Math.round((bodyH - qrS) / 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(qx - 3, qy - 3, qrS + 6, qrS + 6);
        ctx.strokeStyle = C.lineSoft;
        ctx.strokeRect(qx - 3, qy - 3, qrS + 6, qrS + 6);
        try { drawContain(ctx, d.qrImg, qx, qy, qrS, qrS); } catch (_) { /* ảnh lỗi -> bỏ qua */ }
      }
      y += bh + 18;
    }

    // 7. Chữ ký
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = `italic 500 12.5px ${FONT}`;
    ctx.fillText(d.signDate, PAD + innerW, y); y += 24;
    const sw = innerW / 3;
    const signs = [
      ['QUẢN LÝ NHÂN SỰ', '(Ký, ghi rõ họ tên)', 'Nguyễn Huỳnh Kỹ Thuật', d.signImg, 140, 56],
      ['NGƯỜI NHẬN LƯƠNG', '(Ký, ghi rõ họ tên)', d.empSignName, null, 0, 0],
      ['GIÁM ĐỐC TRUNG TÂM', '(Ký, đóng dấu, ghi rõ họ tên)', 'Nguyễn Thị Kiều', d.directorSignImg, 190, 92]
    ];
    ctx.textAlign = 'center';
    signs.forEach(([t, s, n, img, iw, ih], i) => {
      const cx = PAD + sw * i + sw / 2;
      ctx.fillStyle = C.brand;
      ctx.font = `800 13px ${FONT}`;
      ctx.fillText(t, cx, y);
      ctx.fillStyle = C.muted;
      ctx.font = `italic 500 11.5px ${FONT}`;
      ctx.fillText(s, cx, y + 19);
      if (img) {
        try {
          const boxY = ih > 60 ? y + 26 : y + 46;
          drawContain(ctx, img, cx - iw / 2, boxY, iw, ih);
        } catch (_) {}
      }
      ctx.fillStyle = C.text;
      ctx.font = `700 13.5px ${FONT}`;
      ctx.fillText(n, cx, y + 124);
    });
    y += 152;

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

  /** Tải ảnh từ Data URL thành HTMLImageElement để vẽ trực tiếp lên Canvas */
  function loadDataUrlImg(dataUrl) {
    return new Promise(resolve => {
      if (!dataUrl) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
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
      let qrImg = includeBank ? await resolveSafeImage(document.querySelector('#qr-image-box img')) : null;
      // Nếu ảnh QR tải lên là ảnh chụp toàn màn hình điện thoại (cao/dài) -> tự cắt gọn vuông đúng khung mã QR để hiển thị to & dễ quét
      if (includeBank && qrImg && window.VietQrDecoder && typeof window.VietQrDecoder.autoCropQrDataUrlFromImg === 'function') {
        const ratio = (qrImg.naturalWidth || 1) / Math.max(1, qrImg.naturalHeight || 1);
        if (ratio < 0.84 || ratio > 1.19) {
          const croppedUrl = await window.VietQrDecoder.autoCropQrDataUrlFromImg(qrImg, 480);
          if (croppedUrl) {
            const croppedImg = await loadDataUrlImg(croppedUrl);
            if (croppedImg) qrImg = croppedImg;
          }
        }
      }
      // Dự phòng: nếu ảnh QR đang là URL ngoài bị chặn CORS -> tự sinh VietQR EMVCo offline để luôn hiện mã QR bên phải
      if (includeBank && !qrImg && window.VietQrDecoder && typeof window.VietQrDecoder.renderVietQrDataUrl === 'function') {
        const info = typeof window.getActiveEmployeeBankInfo === 'function' ? window.getActiveEmployeeBankInfo() : null;
        if (info && info.bankName && info.bankAccount) {
          const netVal = typeof window.parseMoney === 'function'
            ? window.parseMoney(txt('disp-net-salary', '0'))
            : 0;
          const localUrl = window.VietQrDecoder.renderVietQrDataUrl(info.bankName, info.bankAccount, netVal, txt('qr-disp-content', ''), 360);
          qrImg = await loadDataUrlImg(localUrl);
        }
      }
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
