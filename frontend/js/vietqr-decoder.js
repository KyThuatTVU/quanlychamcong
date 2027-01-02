/**
 * HAPPYKIDS HRM — TỰ ĐỘNG ĐỌC MÃ QR NGÂN HÀNG (VIETQR / NAPAS 247 — EMVCo TLV)
 * Khi người dùng tải ảnh QR hoặc dán Ctrl+V từ Zalo:
 *  - Quét mã QR nhiều lớp (BarcodeDetector -> jsQR toàn ảnh -> crop trung tâm -> tăng tương phản)
 *  - Tự giải mã chuẩn EMVCo Tag 38 (NAPAS BIN 6 số + Số tài khoản + Tên chủ TK nếu có)
 *  - Tự điền dropdown Ngân hàng & ô Số tài khoản ngay trên biểu mẫu!
 */
(function () {
  'use strict';

  // Bản đồ NAPAS BIN 6 số -> mã ngắn khớp dropdown (và tên đầy đủ)
  const BIN_MAP = {
    '970436': { code: 'VCB', name: 'Vietcombank (VCB)' },
    '970422': { code: 'MB', name: 'MB Bank (MB)' },
    '970416': { code: 'ACB', name: 'ACB' },
    '970418': { code: 'BIDV', name: 'BIDV' },
    '970405': { code: 'AGRIBANK', name: 'Agribank' },
    '970415': { code: 'ICB', name: 'VietinBank (ICB)' },
    '970407': { code: 'TCB', name: 'Techcombank (TCB)' },
    '970403': { code: 'STB', name: 'Sacombank (STB)' },
    '970432': { code: 'VPB', name: 'VPBank (VPB)' },
    '970423': { code: 'TPB', name: 'TPBank (TPB)' },
    '970441': { code: 'VIB', name: 'VIB' },
    '970437': { code: 'HDB', name: 'HDBank (HDB)' },
    '970448': { code: 'OCB', name: 'OCB' },
    '970443': { code: 'SHB', name: 'SHB' },
    '970426': { code: 'MSB', name: 'MSB' },
    '970449': { code: 'LPB', name: 'LPBank (LPB)' },
    '970431': { code: 'EIB', name: 'Eximbank (EIB)' },
    '970429': { code: 'SCB', name: 'SCB' },
    '546034': { code: 'CAKE', name: 'CAKE by VPBank' },
    '546035': { code: 'UBANK', name: 'Ubank by VPBank' },
    '963388': { code: 'TIMO', name: 'Timo' },
    '970440': { code: 'SEAB', name: 'SeABank' },
    '970428': { code: 'NAB', name: 'Nam A Bank' },
    '970452': { code: 'KLB', name: 'KienlongBank' },
    '970412': { code: 'PVCB', name: 'PVcomBank' },
    '970414': { code: 'OJB', name: 'OceanBank / MBV' },
    '970406': { code: 'DOB', name: 'DongA Bank / Vikki' },
    '970427': { code: 'VAB', name: 'VietABank' },
    '970433': { code: 'VB', name: 'VietBank' },
    '970438': { code: 'BVB', name: 'BaoViet Bank' },
    '970454': { code: 'VCCB', name: 'BVBank (Bản Việt)' },
    '970425': { code: 'ABB', name: 'ABBank' },
    '970419': { code: 'NCB', name: 'NCB' },
    '970409': { code: 'BAB', name: 'BacABank' },
    '970430': { code: 'PGB', name: 'PGBank' },
    '970400': { code: 'SGICB', name: 'SaigonBank' },
    '970446': { code: 'COOPBANK', name: 'Co-opBank' },
    '970408': { code: 'GPB', name: 'GPBank' },
    '970444': { code: 'CBB', name: 'CBBank' },
    '970424': { code: 'SHBVN', name: 'Shinhan Bank' },
    '970457': { code: 'WVN', name: 'Woori Bank' },
    '422589': { code: 'CIMB', name: 'CIMB Bank' },
    '970439': { code: 'PBVN', name: 'Public Bank' },
    '970410': { code: 'SCVN', name: 'Standard Chartered' },
    '458761': { code: 'HSBC', name: 'HSBC' },
    '970458': { code: 'UOB', name: 'UOB' },
    '970442': { code: 'HLBVN', name: 'Hong Leong Bank' },
    '971005': { code: 'VTLMONEY', name: 'Viettel Money' },
    '971011': { code: 'VNPTMONEY', name: 'VNPT Money' },
    '970434': { code: 'IVB', name: 'Indovina Bank' }
  };

  /** Giải mã chuỗi EMVCo TLV thành object { tag: value } */
  function parseTlv(str) {
    const out = {};
    let i = 0;
    const len = str.length;
    while (i + 4 <= len) {
      const tag = str.slice(i, i + 2);
      const valLenStr = str.slice(i + 2, i + 4);
      if (!/^\d{2}$/.test(valLenStr)) break;
      const valLen = parseInt(valLenStr, 10);
      const start = i + 4;
      const end = start + valLen;
      if (end > len) break;
      out[tag] = str.slice(start, end);
      i = end;
    }
    return out;
  }

  /** Trích xuất { bankBin, bankCode, bankLabel, accountNumber, accountName } từ nội dung QR thô */
  function parseVietQrPayload(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    let bankBin = '';
    let accountNumber = '';
    let accountName = '';

    // Chuẩn EMVCo VietQR / NAPAS 247 (bắt đầu bằng 000201...)
    if (text.startsWith('000201') || text.includes('A000000727')) {
      const root = parseTlv(text);
      // Tag 38 là Merchant Account Information của VietQR/NAPAS
      const t38 = root['38'] || root['26'] || root['27'] || '';
      if (t38) {
        const sub38 = parseTlv(t38);
        const beneficiary = sub38['01'] || '';
        if (beneficiary) {
          const benTlv = parseTlv(beneficiary);
          bankBin = String(benTlv['00'] || '').replace(/\D/g, '');
          accountNumber = String(benTlv['01'] || '').trim();
        }
      }
      if (root['59']) {
        const rawOwner = String(root['59']).trim();
        // Loại bỏ giá trị mặc định vô nghĩa như "NA"
        if (rawOwner && rawOwner.toUpperCase() !== 'NA' && rawOwner.length >= 2) {
          accountName = rawOwner;
        }
      }
    }

    // Fallback: một số mã QR ví/ngân hàng cũ nhúng thẳng 9704xx trong payload
    if (!bankBin) {
      const binMatch = text.match(/0006(\d{6})01(\d{2})([A-Za-z0-9]+)/);
      if (binMatch) {
        bankBin = binMatch[1];
        const accLen = parseInt(binMatch[2], 10);
        if (accLen > 0 && binMatch[3].length >= accLen) {
          accountNumber = binMatch[3].slice(0, accLen);
        }
      }
    }

    if (!bankBin && !accountNumber) return null;

    const info = BIN_MAP[bankBin] || null;
    return {
      raw: text,
      bankBin,
      bankCode: info ? info.code : '',
      bankLabel: info ? info.name : (bankBin ? `Ngân hàng BIN ${bankBin}` : ''),
      accountNumber: accountNumber.replace(/\s+/g, ''),
      accountName
    };
  }

  /* ----------------------- Đọc ảnh QR đa lớp ----------------------- */
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  function tryJsQrOnCanvas(canvas, enhanceContrast = false) {
    if (typeof window.jsQR !== 'function') return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (enhanceContrast) {
      const d = imgData.data;
      // Chuyển xám + tăng tương phản nhẹ để đọc tốt ảnh nền pastel/gradient
      for (let i = 0; i < d.length; i += 4) {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = g < 145 ? Math.max(0, (g - 40) * 0.7) : Math.min(255, g + 35);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
    const code = window.jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth'
    });
    if (!code || !code.data) return null;
    let bbox = null;
    if (code.location) {
      const pts = [
        code.location.topLeftCorner,
        code.location.topRightCorner,
        code.location.bottomRightCorner,
        code.location.bottomLeftCorner
      ].filter(Boolean);
      if (pts.length === 4) {
        const xs = pts.map(p => p.x);
        const ys = pts.map(p => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        if (maxX > minX + 10 && maxY > minY + 10) {
          bbox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
        }
      }
    }
    return { data: code.data, bbox };
  }

  function mapBboxToOriginal(bbox, sx, sy, sw, sh, dw, dh) {
    if (!bbox || !dw || !dh) return null;
    const scaleX = sw / dw;
    const scaleY = sh / dh;
    return {
      x: sx + bbox.x * scaleX,
      y: sy + bbox.y * scaleY,
      w: bbox.w * scaleX,
      h: bbox.h * scaleY
    };
  }

  function makeCropCanvas(img, sx, sy, sw, sh, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));
    const c = document.createElement('canvas');
    c.width = dw;
    c.height = dh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    return c;
  }

  /** Tìm chuỗi QR + tọa độ khung vuông chính xác của mã QR trên ảnh gốc */
  async function detectQrInImage(img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    // Pass 1: Native BarcodeDetector nếu trình duyệt hỗ trợ
    if (typeof window.BarcodeDetector === 'function') {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const results = await detector.detect(img);
        if (results && results.length > 0 && results[0].rawValue) {
          const r = results[0];
          let bbox = null;
          if (r.boundingBox && r.boundingBox.width > 10 && r.boundingBox.height > 10) {
            bbox = {
              x: r.boundingBox.x,
              y: r.boundingBox.y,
              w: r.boundingBox.width,
              h: r.boundingBox.height
            };
          } else if (Array.isArray(r.cornerPoints) && r.cornerPoints.length >= 4) {
            const xs = r.cornerPoints.map(p => p.x);
            const ys = r.cornerPoints.map(p => p.y);
            bbox = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
          }
          return { data: r.rawValue, bbox };
        }
      } catch (_) { /* tiếp tục fallback jsQR */ }
    }

    // Pass 2: jsQR toàn ảnh ở độ phân giải tối đa 1200px
    const full = makeCropCanvas(img, 0, 0, iw, ih, 1200);
    let hit = tryJsQrOnCanvas(full, false) || tryJsQrOnCanvas(full, true);
    if (hit) {
      return { data: hit.data, bbox: mapBboxToOriginal(hit.bbox, 0, 0, iw, ih, full.width, full.height) };
    }

    // Pass 3: Các vùng crop thường chứa mã QR trên ảnh chụp màn hình app ngân hàng
    const minSide = Math.min(iw, ih);
    const crops = [
      { sx: (iw - minSide * 0.85) / 2, sy: (ih - minSide * 0.85) / 2, sw: minSide * 0.85, sh: minSide * 0.85 },
      { sx: (iw - minSide * 0.72) / 2, sy: ih * 0.22, sw: minSide * 0.72, sh: minSide * 0.72 },
      { sx: (iw - minSide * 0.72) / 2, sy: Math.max(0, ih * 0.12), sw: minSide * 0.72, sh: minSide * 0.72 },
      { sx: (iw - minSide * 0.65) / 2, sy: Math.max(0, ih * 0.30), sw: minSide * 0.65, sh: minSide * 0.65 }
    ];

    for (const cr of crops) {
      const sx = Math.max(0, Math.round(cr.sx));
      const sy = Math.max(0, Math.round(cr.sy));
      const sw = Math.min(iw - sx, Math.round(cr.sw));
      const sh = Math.min(ih - sy, Math.round(cr.sh));
      if (sw < 60 || sh < 60) continue;
      const c = makeCropCanvas(img, sx, sy, sw, sh, 900);
      hit = tryJsQrOnCanvas(c, false) || tryJsQrOnCanvas(c, true);
      if (hit) {
        return { data: hit.data, bbox: mapBboxToOriginal(hit.bbox, sx, sy, sw, sh, c.width, c.height) };
      }
    }

    // Pass 4: Thu nhỏ toàn ảnh xuống 640px
    const small = makeCropCanvas(img, 0, 0, iw, ih, 640);
    hit = tryJsQrOnCanvas(small, false) || tryJsQrOnCanvas(small, true);
    if (hit) {
      return { data: hit.data, bbox: mapBboxToOriginal(hit.bbox, 0, 0, iw, ih, small.width, small.height) };
    }
    return null;
  }

  /**
   * Cắt gọn đúng khung mã QR thành ảnh vuông sắc nét (kèm viền trắng chuẩn 10% để máy quét cực nhạy).
   * Trả về canvas vuông, hoặc null nếu ảnh vốn đã cắt gọn rồi.
   */
  function cropQrFromImage(img, bbox, outSize = 520) {
    if (!img || !bbox || bbox.w < 20 || bbox.h < 20) return null;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    // Nếu ảnh vốn đã gần vuông và mã QR chiếm >= 72% cạnh ảnh -> không cần cắt thêm
    const aspect = iw / ih;
    if (aspect >= 0.85 && aspect <= 1.18 && (bbox.w / iw) >= 0.70 && (bbox.h / ih) >= 0.70) {
      return null;
    }

    const side = Math.max(bbox.w, bbox.h);
    const pad = side * 0.11; // quiet zone chuẩn QR
    const totalSide = side + pad * 2;
    const cx = bbox.x + bbox.w / 2;
    const cy = bbox.y + bbox.h / 2;
    const desiredX = cx - totalSide / 2;
    const desiredY = cy - totalSide / 2;

    // Vẽ lên canvas vuông nền trắng (xử lý đẹp kể cả khi mã QR sát mép ảnh)
    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outSize, outSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const sx = Math.max(0, desiredX);
    const sy = Math.max(0, desiredY);
    const sx2 = Math.min(iw, desiredX + totalSide);
    const sy2 = Math.min(ih, desiredY + totalSide);
    const sw = sx2 - sx;
    const sh = sy2 - sy;
    if (sw <= 10 || sh <= 10) return null;

    const scale = outSize / totalSide;
    const dx = (sx - desiredX) * scale;
    const dy = (sy - desiredY) * scale;
    const dw = sw * scale;
    const dh = sh * scale;

    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    return canvas;
  }

  function canvasToPngFile(canvas, origName = 'qr_bank.png') {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) return resolve(null);
        const base = String(origName || 'qr_bank').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'qr_bank';
        try {
          resolve(new File([blob], `${base}_qr.png`, { type: 'image/png' }));
        } catch (_) {
          blob.name = `${base}_qr.png`;
          resolve(blob);
        }
      }, 'image/png', 1.0);
    });
  }

  /** Tự cắt gọn ảnh QR đang hiển thị trên DOM (dùng cho ảnh chụp màn hình cũ đã tải lên từ trước) */
  async function autoCropQrDataUrlFromImg(imgEl, outSize = 480) {
    if (!imgEl || !imgEl.complete || !imgEl.naturalWidth) return null;
    try {
      const hit = await detectQrInImage(imgEl);
      if (!hit || !hit.bbox) return null;
      const cropped = cropQrFromImage(imgEl, hit.bbox, outSize);
      if (!cropped) return null;
      return cropped.toDataURL('image/png');
    } catch (_) {
      return null;
    }
  }

  async function decodeImageFile(file) {
    const img = await loadImageFromFile(file);
    const hit = await detectQrInImage(img);
    if (!hit) return null;

    const parsed = parseVietQrPayload(hit.data) || {
      raw: hit.data,
      bankBin: '',
      bankCode: '',
      bankLabel: '',
      accountNumber: '',
      accountName: ''
    };

    const croppedCanvas = hit.bbox ? cropQrFromImage(img, hit.bbox, 400) : null;
    if (croppedCanvas) {
      const croppedFile = await canvasToPngFile(croppedCanvas, file.name);
      if (croppedFile) {
        parsed.croppedFile = croppedFile;
        parsed.croppedDataUrl = croppedCanvas.toDataURL('image/png');
      }
    }
    return parsed;
  }

  /** Đảm bảo select có sẵn mã ngân hàng vừa đọc được rồi gán giá trị */
  function selectBankOption(selectEl, code, label) {
    if (!selectEl || !code) return false;
    const exists = Array.from(selectEl.options).some(opt => opt.value.toUpperCase() === code.toUpperCase());
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = label || code;
      selectEl.appendChild(opt);
    }
    const matched = Array.from(selectEl.options).find(opt => opt.value.toUpperCase() === code.toUpperCase());
    if (matched) {
      selectEl.value = matched.value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  /**
   * Hàm tiện ích 1 dòng cho cả Hồ Sơ Giáo Viên & Phiếu Lương:
   * - Tự CẮT GỌN đúng hình vuông mã QR từ ảnh chụp màn hình điện thoại (cho to, sắc nét, dễ quét)
   * - Tự điền Ngân hàng, Số TK (và Chủ TK nếu có & đang trống)
   */
  async function autoFillFromFile(file, opts = {}) {
    const { bankEl, accountEl, ownerEl, statusEl, previewEl, onCroppedFile } = opts;
    if (!file) return null;

    if (statusEl) {
      statusEl.textContent = 'Đang quét & tự cắt gọn mã QR cho sắc nét...';
    }

    try {
      const result = await decodeImageFile(file);
      if (!result) {
        if (statusEl) {
          statusEl.textContent = `Đã chọn ảnh QR: ${file.name || 'từ clipboard'} (${Math.round(file.size / 1024)} KB) — chưa nhận diện được mã QR tự động, bạn có thể nhập tay NH & STK.`;
        }
        return null;
      }

      let didCrop = false;
      if (result.croppedFile && result.croppedDataUrl) {
        didCrop = true;
        if (previewEl) {
          previewEl.src = result.croppedDataUrl;
          previewEl.style.display = 'block';
        }
        if (typeof onCroppedFile === 'function') {
          onCroppedFile(result.croppedFile, result.croppedDataUrl);
        }
      }

      const filledParts = [];
      if (result.bankCode && bankEl) {
        if (selectBankOption(bankEl, result.bankCode, result.bankLabel)) {
          filledParts.push(result.bankLabel || result.bankCode);
        }
      }
      if (result.accountNumber && accountEl) {
        accountEl.value = result.accountNumber;
        accountEl.dispatchEvent(new Event('input', { bubbles: true }));
        filledParts.push(`STK ${result.accountNumber}`);
      }
      if (result.accountName && ownerEl && !ownerEl.value.trim()) {
        ownerEl.value = result.accountName;
        ownerEl.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const summary = filledParts.join(' · ');
      const cropText = didCrop ? 'Đã tự cắt gọn vuông mã QR' : 'Đã đọc mã QR';
      if (statusEl) {
        statusEl.textContent = summary
          ? `✓ ${cropText} & nhận diện: ${summary} (kiểm tra lại rồi bấm Lưu).`
          : `✓ ${cropText} sắc nét — bấm Lưu để lưu lên hệ thống.`;
      }
      if (window.utils && utils.showToast) {
        utils.showToast(
          summary ? `${cropText}: ${summary}` : `${cropText} sắc nét!`,
          'success'
        );
      }
      return result;
    } catch (_) {
      if (statusEl) {
        statusEl.textContent = `Đã chọn ảnh QR: ${file.name || 'từ clipboard'} (${Math.round(file.size / 1024)} KB) — sẽ tải lên khi bấm Lưu.`;
      }
      return null;
    }
  }

  /* ----------------------- Tạo mã VietQR chuẩn EMVCo offline ----------------------- */
  function crc16Ccitt(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) & 0xFF) << 8;
      for (let j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xFFFF) : ((crc << 1) & 0xFFFF);
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function tlv(tag, val) {
    const s = String(val ?? '');
    return tag + String(s.length).padStart(2, '0') + s;
  }

  function getBinByBankCode(bankCode) {
    const target = String(bankCode || '').trim().toUpperCase();
    if (!target) return '';
    if (/^\d{6}$/.test(target)) return target;
    for (const [bin, info] of Object.entries(BIN_MAP)) {
      if (info.code.toUpperCase() === target) return bin;
    }
    return '';
  }

  /** Tạo chuỗi EMVCo VietQR (NAPAS 247) chuẩn mọi app ngân hàng Việt Nam */
  function buildVietQrEmvString(bankCode, accountNumber, amount = 0, addInfo = '') {
    const bin = getBinByBankCode(bankCode);
    const acc = String(accountNumber || '').replace(/\s+/g, '');
    if (!bin || !acc) return '';

    const ben = tlv('00', bin) + tlv('01', acc);
    const merchantInfo = tlv('00', 'A000000727') + tlv('01', ben) + tlv('02', 'QRIBFTTA');
    const amtNum = Math.round(Number(amount) || 0);
    const isDynamic = amtNum > 0;

    let payload = '';
    payload += tlv('00', '01');
    payload += tlv('01', isDynamic ? '12' : '11');
    payload += tlv('38', merchantInfo);
    payload += tlv('53', '704');
    if (isDynamic) payload += tlv('54', String(amtNum));
    payload += tlv('58', 'VN');

    const cleanNote = String(addInfo || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .replace(/[^A-Za-z0-9 \-_.]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, 50);
    if (cleanNote) {
      payload += tlv('62', tlv('08', cleanNote));
    }

    const withCrcPrefix = payload + '6304';
    return withCrcPrefix + crc16Ccitt(withCrcPrefix);
  }

  /** Vẽ mã VietQR thành ảnh PNG (data URL) ngay trên trình duyệt — không cần mạng, không lỗi CORS */
  function renderVietQrDataUrl(bankCode, accountNumber, amount = 0, addInfo = '', size = 320) {
    if (typeof window.qrcode !== 'function') return '';
    const emv = buildVietQrEmvString(bankCode, accountNumber, amount, addInfo);
    if (!emv) return '';
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(emv);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 2;
      const total = count + quiet * 2;
      const cell = Math.max(2, Math.floor(size / total));
      const dim = total * cell;
      const canvas = document.createElement('canvas');
      canvas.width = dim;
      canvas.height = dim;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dim, dim);
      ctx.fillStyle = '#0B2253';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
          }
        }
      }
      return canvas.toDataURL('image/png');
    } catch (_) {
      return '';
    }
  }

  window.VietQrDecoder = {
    BIN_MAP,
    parseTlv,
    parseVietQrPayload,
    detectQrInImage,
    cropQrFromImage,
    autoCropQrDataUrlFromImg,
    decodeImageFile,
    autoFillFromFile,
    getBinByBankCode,
    buildVietQrEmvString,
    renderVietQrDataUrl
  };
})();
