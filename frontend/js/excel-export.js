/**
 * EXCEL EXPORT MODULE (SỬ DỤNG EXCELJS & FILESAVER)
 * Định dạng chuẩn đẹp chuyên nghiệp: Font chữ, màu nền, đường viền, cỡ chữ, tự động căn lề & định dạng tiền tệ VNĐ
 */

const excelExporter = {
  // Bảng màu & Kiểu dáng chuẩn doanh nghiệp HappyKids
  styles: {
    fontFamily: 'Arial',
    colors: {
      primaryNavy: 'FF1B365D',     // Xanh hải quân thương hiệu
      primaryBlue: 'FF2563EB',     // Xanh chủ đạo
      accentGreen: 'FF059669',     // Xanh lá điểm nhấn
      darkGreen: 'FF065F46',
      lightGreen: 'FFDCFCE7',      // Nền thực nhận
      dangerRed: 'FFBE123C',       // Màu giảm trừ / trễ
      lightPink: 'FFFFE4E6',       // Nền chủ nhật
      zebraLight: 'FFF8FAFC',      // Dòng chẵn
      white: 'FFFFFFFF',
      textMain: 'FF0F172A',
      textMuted: 'FF64748B',
      borderLight: 'FFCBD5E1',
      borderMedium: 'FF94A3B8'
    }
  },

  // Viền mỏng chuẩn
  getThinBorder() {
    const c = this.styles.colors.borderLight;
    return {
      top: { style: 'thin', color: { argb: c } },
      left: { style: 'thin', color: { argb: c } },
      bottom: { style: 'thin', color: { argb: c } },
      right: { style: 'thin', color: { argb: c } }
    };
  },

  /**
   * 1. XUẤT BẢNG LƯƠNG TỔNG HỢP TOÀN BỘ CHI NHÁNH
   * Xuất cả 2 sheet: "Lương GV Cố Định" và "Lương GV Thỉnh Giảng" trong cùng 1 file Excel
   */
  async exportPayroll(branchId, branchName, month, year) {
    if (!window.ExcelJS || !window.saveAs) {
      utils.showToast('Đang nạp thư viện xuất Excel, vui lòng thử lại sau 2 giây...', 'error');
      return;
    }

    utils.showToast('Đang tạo báo cáo Excel bảng lương...', 'info');

    try {
      // Tải dữ liệu lương cả 2 hình thức
      const [resFixed, resHourly] = await Promise.all([
        api.get('payroll.php', { branch_id: branchId, salary_type: 'FIXED', month, year }),
        api.get('payroll.php', { branch_id: branchId, salary_type: 'HOURLY', month, year })
      ]);

      const fixedList = resFixed.data?.payroll_list || (Array.isArray(resFixed.data) ? resFixed.data : []);
      const hourlyList = resHourly.data?.payroll_list || (Array.isArray(resHourly.data) ? resHourly.data : []);

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Hệ Thống HappyKids HRM';
      workbook.lastModifiedBy = 'HappyKids Administrator';
      workbook.created = new Date();

      // Tạo Sheet 1: Tổng Hợp 2 Lương (Cứng + Giờ) phục vụ tính doanh thu & lợi nhuận
      this.buildCombinedSummarySheet(workbook, fixedList, hourlyList, branchName, month, year);

      // Tạo Sheet 2: Lương GV Cố Định
      this.buildFixedPayrollSheet(workbook, fixedList, branchName, month, year);

      // Tạo Sheet 3: Lương GV Thỉnh Giảng
      this.buildHourlyPayrollSheet(workbook, hourlyList, branchName, month, year);

      // Xuất file tải về
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const safeBranch = branchName.replace(/[^a-zA-Z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ ]/g, '').trim().replace(/\s+/g, '_');
      const filename = `Bang_Luong_HappyKids_${safeBranch}_T${month}_${year}.xlsx`;

      saveAs(blob, filename);
      utils.showToast('Xuất file Excel bảng lương thành công!', 'success');
    } catch (err) {
      console.error('Lỗi xuất Excel bảng lương:', err);
      utils.showToast('Lỗi khi xuất file Excel bảng lương', 'error');
    }
  },

  /**
   * SHEET 1: TỔNG HỢP 2 LƯƠNG (LƯƠNG CỨNG + LƯƠNG THEO GIỜ) & TÍNH DOANH THU
   * Toàn bộ dòng tổng cộng, tỷ trọng, đã chi/chờ chi và chênh lệch doanh thu đều dùng công thức Excel thật.
   */
  buildCombinedSummarySheet(workbook, fixedList, hourlyList, branchName, month, year) {
    const sheet = workbook.addWorksheet('Tổng Hợp (Cứng + Giờ)', {
      views: [{ showGridLines: true, state: 'frozen', xSplit: 3, ySplit: 15 }]
    });

    const isNov = parseInt(month, 10) === 11;
    const toNum = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
    const thin = this.getThinBorder();
    const moneyFmt = '#,##0" ₫"';
    const pctFmt = '0.0%';

    const normalize = (it, fallbackType) => {
      const st = String(it.salary_type || fallbackType || 'FIXED').toUpperCase();
      const isFixed = st === 'FIXED';
      const isDual = isFixed && (it.has_hourly_work == 1 || toNum(it.total_slots) > 0 || toNum(it.salary_by_slots) > 0);
      const customItems = this.parseCustomItems(it);
      let cAdd = 0, cDed = 0;
      customItems.forEach(ci => { if (ci.type === 'deduct') cDed += ci.amount; else cAdd += ci.amount; });

      const baseOrRate = isFixed ? toNum(it.base_salary) : toNum(it.effective_hourly_rate || it.hourly_rate || it.emp_hourly_rate);
      const workUnit = isDual
        ? `${toNum(it.total_days_x)} ng + ${toNum(it.total_slots)} ca`
        : (isFixed ? `${toNum(it.total_days_x)} ngày` : `${toNum(it.total_slots)} ca`);
      const salaryDays = Math.round(toNum(it.salary_by_days));
      const salarySlots = Math.round(toNum(it.salary_by_slots));
      const otPay = Math.round(toNum(it.ot_pay));
      const boardPay = Math.round(toNum(it.boarding_pay));
      const attAllow = Math.round(toNum(it.attendance_allowance));
      const effBonus = Math.round(toNum(it.efficiency_bonus));
      const lunchTravel = Math.round(toNum(it.lunch_allowance) + toNum(it.travel_allowance));
      const otherBonus = Math.round(toNum(it.bonus) + (isNov ? toNum(it.substitute_pay) + toNum(it.uniform_fee) : 0) + cAdd);
      const deductions = Math.round(toNum(it.deductions) + cDed);
      const totalIncome = salaryDays + salarySlots + otPay + boardPay + attAllow + effBonus + lunchTravel + otherBonus;
      const netSalary = Math.max(0, Math.round(toNum(it.net_salary) || (totalIncome - deductions)));
      const isPaid = String(it.status || '').toUpperCase() === 'PAID';
      return {
        code: String(it.employee_code || ''),
        name: String(it.full_name || ''),
        typeLabel: isDual ? 'Cứng + Giờ' : (isFixed ? 'Lương cứng' : 'Lương giờ'),
        position: String(it.position || ''),
        baseOrRate: Math.round(baseOrRate),
        workUnit,
        salaryDays, salarySlots, otPay, boardPay, attAllow, effBonus, lunchTravel, otherBonus,
        totalIncome, deductions, netSalary,
        paidLabel: isPaid ? 'Đã chuyển' : 'Chờ chi',
        note: String(it.director_review || it.note || '').trim(),
        isFixed
      };
    };

    const rows = [
      ...(fixedList || []).map(it => normalize(it, 'FIXED')),
      ...(hourlyList || []).map(it => normalize(it, 'HOURLY'))
    ];
    const fixedCount = (fixedList || []).length;
    const hourlyCount = (hourlyList || []).length;

    const cols = [
      { header: 'STT', width: 6 },
      { header: 'Mã GV', width: 11 },
      { header: 'Họ và Tên', width: 26 },
      { header: 'Hình Thức', width: 13 },
      { header: 'Chức Vụ', width: 19 },
      { header: 'Lương CB / Giá Ca', width: 16 },
      { header: 'Công (X) / Ca', width: 14 },
      { header: 'Lương Ngày Công', width: 16 },
      { header: 'Lương Theo Ca', width: 15 },
      { header: 'Tăng Ca', width: 13 },
      { header: 'Bán Trú', width: 14 },
      { header: 'Chuyên Cần', width: 13 },
      { header: 'Hiệu Quả CV', width: 13 },
      { header: 'Cơm & Đi Lại', width: 14 },
      { header: 'Thưởng & PS (+)', width: 14 },
      { header: 'TỔNG THU', width: 16 },
      { header: 'Khấu Trừ (-)', width: 13 },
      { header: 'THỰC LĨNH', width: 17 },
      { header: 'Trạng Thái', width: 13 },
      { header: 'Ghi Chú', width: 28 }
    ];
    cols.forEach((c, idx) => { sheet.getColumn(idx + 1).width = c.width; });
    const lastColLetter = 'T';

    // 1. Tiêu đề đơn vị
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const t1 = sheet.getCell('A1');
    t1.value = 'TRUNG TÂM PHÁT TRIỂN KĨ NĂNG SỐNG VÀ GIÁO DỤC NGOÀI GIỜ CHÍNH KHÓA HAPPYKIDSCK';
    t1.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0B4239' } };
    t1.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(1).height = 24;

    sheet.mergeCells(`A2:${lastColLetter}2`);
    const t2 = sheet.getCell('A2');
    t2.value = `BẢNG TỔNG HỢP QUỸ LƯƠNG THÁNG ${month}/${year} (LƯƠNG CỨNG + LƯƠNG THEO GIỜ) — ${branchName.toUpperCase()}`;
    t2.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    t2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF107C41' } };
    t2.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(2).height = 28;

    sheet.mergeCells(`A3:${lastColLetter}3`);
    const t3 = sheet.getCell('A3');
    t3.value = `Địa chỉ: 419 ấp Thái Bình, xã Càng Long, Vĩnh Long  ·  Ngày xuất báo cáo: ${new Date().toLocaleDateString('vi-VN')}`;
    t3.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };
    t3.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(3).height = 18;

    // 2. Khối Tóm Tắt Chi Phí Quỹ Lương & Tính Nhanh Doanh Thu (rows 5..12)
    const headerRowIdx = 15;
    const dataStart = 16;
    const dataEnd = dataStart + Math.max(1, rows.length) - 1;
    const hasData = rows.length > 0;

    const sumCellRange = (colL) => hasData ? `=SUM(${colL}${dataStart}:${colL}${dataEnd})` : 0;

    // Left box: Tổng hợp quỹ lương (Cols A..F)
    sheet.mergeCells('A5:F5');
    const lbHead = sheet.getCell('A5');
    lbHead.value = 'TÓM TẮT QUỸ LƯƠNG THÁNG (CỨNG + GIỜ)';
    lbHead.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    lbHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B4239' } };
    lbHead.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    sheet.getRow(5).height = 22;

    const leftSummaryRows = [
      { r: 6, label: '1. Tổng quỹ Lương Cứng (bao gồm Cứng + Giờ)', count: fixedCount, formula: hasData ? `=SUMIF(D${dataStart}:D${dataEnd},"Lương cứng",R${dataStart}:R${dataEnd})+SUMIF(D${dataStart}:D${dataEnd},"Cứng + Giờ",R${dataStart}:R${dataEnd})` : 0, pctFormula: '=IF($C$8>0,C6/$C$8,0)', bg: 'FFFFFFFF' },
      { r: 7, label: '2. Tổng quỹ Lương Theo Giờ', count: hourlyCount, formula: hasData ? `=SUMIF(D${dataStart}:D${dataEnd},"Lương giờ",R${dataStart}:R${dataEnd})` : 0, pctFormula: '=IF($C$8>0,C7/$C$8,0)', bg: 'FFFFFFFF' },
      { r: 8, label: 'TỔNG CHI LƯƠNG TOÀN CƠ SỞ (1 + 2)', count: fixedCount + hourlyCount, formula: '=C6+C7', pctFormula: '=IF(C8>0,1,0)', bg: 'FFD1FAE5', bold: true },
      { r: 9, label: 'Đã chuyển khoản', count: hasData ? `=COUNTIF(S${dataStart}:S${dataEnd},"Đã chuyển")` : 0, formula: hasData ? `=SUMIF(S${dataStart}:S${dataEnd},"Đã chuyển",R${dataStart}:R${dataEnd})` : 0, pctFormula: '=IF($C$8>0,C9/$C$8,0)', bg: 'FFEBF7F0' },
      { r: 10, label: 'Còn lại chờ chi trả', count: hasData ? `=COUNTIF(S${dataStart}:S${dataEnd},"Chờ chi")` : 0, formula: '=C8-C9', pctFormula: '=IF($C$8>0,C10/$C$8,0)', bg: 'FFFFFBEB' }
    ];
    leftSummaryRows.forEach(item => {
      sheet.mergeCells(`A${item.r}:B${item.r}`);
      const cLbl = sheet.getCell(`A${item.r}`);
      cLbl.value = item.label;
      cLbl.font = { name: 'Arial', size: 10, bold: !!item.bold, color: { argb: item.bold ? 'FF064E3B' : 'FF1E293B' } };
      cLbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
      cLbl.alignment = { vertical: 'middle', indent: 1 };
      cLbl.border = thin;
      sheet.getCell(`B${item.r}`).border = thin;

      const cAmt = sheet.getCell(`C${item.r}`);
      cAmt.value = typeof item.formula === 'string' ? { formula: item.formula.slice(1) } : item.formula;
      cAmt.numFmt = moneyFmt;
      cAmt.font = { name: 'Arial', size: item.bold ? 11 : 10, bold: !!item.bold, color: { argb: item.bold ? 'FF065F46' : 'FF0F172A' } };
      cAmt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
      cAmt.alignment = { horizontal: 'right', vertical: 'middle' };
      cAmt.border = thin;

      const cCnt = sheet.getCell(`D${item.r}`);
      cCnt.value = typeof item.count === 'string' ? { formula: item.count.slice(1) } : item.count;
      cCnt.numFmt = '0" GV"';
      cCnt.font = { name: 'Arial', size: 10, bold: !!item.bold, color: { argb: 'FF475569' } };
      cCnt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
      cCnt.alignment = { horizontal: 'center', vertical: 'middle' };
      cCnt.border = thin;

      sheet.mergeCells(`E${item.r}:F${item.r}`);
      const cPct = sheet.getCell(`E${item.r}`);
      cPct.value = { formula: item.pctFormula.slice(1) };
      cPct.numFmt = pctFmt;
      cPct.font = { name: 'Arial', size: 10, bold: !!item.bold, color: { argb: 'FF334155' } };
      cPct.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
      cPct.alignment = { horizontal: 'center', vertical: 'middle' };
      cPct.border = thin;
      sheet.getCell(`F${item.r}`).border = thin;
      sheet.getRow(item.r).height = item.bold ? 24 : 20;
    });

    // Right box: Bảng tính nhanh doanh thu sau trừ lương (Cols H..M)
    sheet.mergeCells('H5:M5');
    const rbHead = sheet.getCell('H5');
    rbHead.value = 'TÍNH NHANH DOANH THU / LỢI NHUẬN THÁNG';
    rbHead.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    rbHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    rbHead.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

    const revRows = [
      { r: 6, label: 'Tổng doanh thu tháng (nhập vào ô vàng)', val: 0, bg: 'FFFEF9C3', note: 'Nhập tay' },
      { r: 7, label: 'Trừ: Tổng chi lương (Cứng + Giờ)', formula: 'C8', bg: 'FFFFFFFF', note: 'Tự động' },
      { r: 8, label: 'CÒN LẠI SAU TRỪ LƯƠNG', formula: 'J6-J7', bg: 'FFDBEAFE', bold: true, note: 'Tự động' },
      { r: 9, label: 'Tỷ lệ chi lương / Doanh thu', formula: 'IF(J6>0,J7/J6,0)', pct: true, bg: 'FFFFFFFF', note: 'Tự động' }
    ];
    revRows.forEach(item => {
      sheet.mergeCells(`H${item.r}:I${item.r}`);
      const cL = sheet.getCell(`H${item.r}`);
      cL.value = item.label;
      cL.font = { name: 'Arial', size: 10, bold: !!item.bold, color: { argb: item.bold ? 'FF1E3A8A' : 'FF1E293B' } };
      cL.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bold ? item.bg : 'FFFFFFFF' } };
      cL.alignment = { vertical: 'middle', indent: 1 };
      cL.border = thin;
      sheet.getCell(`I${item.r}`).border = thin;

      sheet.mergeCells(`J${item.r}:L${item.r}`);
      const cV = sheet.getCell(`J${item.r}`);
      cV.value = item.formula ? { formula: item.formula } : item.val;
      cV.numFmt = item.pct ? pctFmt : moneyFmt;
      cV.font = { name: 'Arial', size: item.bold ? 11 : 10, bold: !!item.bold || item.r === 6, color: { argb: item.bold ? 'FF1E3A8A' : 'FF0F172A' } };
      cV.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
      cV.alignment = { horizontal: 'right', vertical: 'middle' };
      cV.border = thin;
      sheet.getCell(`K${item.r}`).border = thin;
      sheet.getCell(`L${item.r}`).border = thin;

      const cN = sheet.getCell(`M${item.r}`);
      cN.value = item.note;
      cN.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF64748B' } };
      cN.alignment = { horizontal: 'center', vertical: 'middle' };
      cN.border = thin;
    });

    sheet.mergeCells(`A13:${lastColLetter}13`);
    const subBanner = sheet.getCell('A13');
    subBanner.value = `CHI TIẾT BẢNG LƯƠNG NGANG TOÀN BỘ GIÁO VIÊN (${rows.length} NHÂN SỰ — LƯƠNG CỨNG & LƯƠNG THEO GIỜ)`;
    subBanner.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0B4239' } };
    subBanner.alignment = { horizontal: 'left', vertical: 'bottom' };
    sheet.getRow(13).height = 22;

    // 3. Header bảng ngang
    const hRow = sheet.getRow(headerRowIdx);
    hRow.height = 28;
    cols.forEach((c, idx) => {
      const cell = hRow.getCell(idx + 1);
      cell.value = c.header;
      const isNet = idx === 17;
      const isDed = idx === 16;
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isNet ? 'FF0E6B38' : (isDed ? 'FF9F1239' : 'FF1B4D3E') } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = thin;
    });

    // 4. Dòng dữ liệu từng giáo viên
    rows.forEach((r, idx) => {
      const er = sheet.getRow(dataStart + idx);
      er.height = 21;
      const vals = [
        idx + 1, r.code, r.name, r.typeLabel, r.position,
        r.baseOrRate, r.workUnit,
        r.salaryDays, r.salarySlots, r.otPay, r.boardPay, r.attAllow, r.effBonus, r.lunchTravel, r.otherBonus,
        { formula: `SUM(H${dataStart + idx}:O${dataStart + idx})` },
        r.deductions,
        { formula: `P${dataStart + idx}-Q${dataStart + idx}` },
        r.paidLabel, r.note
      ];
      const bg = idx % 2 === 1 ? 'FFF8FBFA' : 'FFFFFFFF';
      vals.forEach((v, cIdx) => {
        const cell = er.getCell(cIdx + 1);
        cell.value = v;
        cell.border = thin;
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: cIdx === 2 || cIdx === 15 || cIdx === 17,
          color: { argb: cIdx === 17 ? 'FF065F46' : (cIdx === 16 && r.deductions > 0 ? 'FFBE123C' : 'FF0F172A') }
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: cIdx === 17 ? 'FFEBF7F0' : (cIdx === 15 ? 'FFF0FDF4' : bg) }
        };
        if (cIdx === 0 || cIdx === 1 || cIdx === 3 || cIdx === 6 || cIdx === 18) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (cIdx >= 5 && cIdx <= 17) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          cell.numFmt = '#,##0';
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: cIdx === 19 };
        }
      });
    });

    // 5. Dòng TỔNG CỘNG (∑) với công thức SUM thật
    const totRowIdx = hasData ? dataEnd + 1 : dataStart + 1;
    const totRow = sheet.getRow(totRowIdx);
    totRow.height = 24;
    totRow.getCell(1).value = '∑';
    totRow.getCell(2).value = 'TỔNG';
    totRow.getCell(3).value = `CỘNG TOÀN BỘ (${rows.length} GV)`;
    const sumCols = [
      { idx: 8, l: 'H' }, { idx: 9, l: 'I' }, { idx: 10, l: 'J' }, { idx: 11, l: 'K' },
      { idx: 12, l: 'L' }, { idx: 13, l: 'M' }, { idx: 14, l: 'N' }, { idx: 15, l: 'O' },
      { idx: 16, l: 'P' }, { idx: 17, l: 'Q' }, { idx: 18, l: 'R' }
    ];
    for (let cIdx = 1; cIdx <= cols.length; cIdx++) {
      const cell = totRow.getCell(cIdx);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
      cell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: cIdx === 17 ? 'FF9F1239' : 'FF064E3B' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0E6B38' } },
        bottom: { style: 'double', color: { argb: 'FF0E6B38' } },
        left: thin.left, right: thin.right
      };
      cell.alignment = { horizontal: cIdx <= 3 ? 'center' : 'right', vertical: 'middle' };
    }
    sumCols.forEach(sc => {
      const cell = totRow.getCell(sc.idx);
      cell.value = hasData ? { formula: `SUM(${sc.l}${dataStart}:${sc.l}${dataEnd})` } : 0;
      cell.numFmt = '#,##0';
    });

    // Thiết lập in ngang A4 Landscape
    sheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
    };
    return sheet;
  },

  // Helper parse danh sách thành phần lương tùy chỉnh (VD: Phát sinh...)
  parseCustomItems(item) {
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
  },

  collectCustomCols(dataList) {
    const map = new Map();
    (dataList || []).forEach(item => {
      this.parseCustomItems(item).forEach(ci => {
        const key = ci.name.toLowerCase();
        if (!map.has(key)) {
          map.set(key, { key, name: ci.name, type: ci.type });
        }
      });
    });
    return Array.from(map.values());
  },

  // Xây dựng Sheet Lương Cố Định
  buildFixedPayrollSheet(workbook, dataList, branchName, month, year) {
    const sheet = workbook.addWorksheet('GV Lương Cố Định', {
      views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }]
    });

    const S = this.styles;
    const isNov = parseInt(month, 10) === 11;
    const showDualHourly = (dataList || []).some(it =>
      it.has_hourly_work == 1 || parseFloat(it.total_slots || 0) > 0 || parseFloat(it.salary_by_slots || 0) > 0
    );
    const customCols = this.collectCustomCols(dataList);
    const customAddCols = customCols.filter(c => c.type !== 'deduct');
    const customDeductCols = customCols.filter(c => c.type === 'deduct');

    // Định nghĩa cột động (chỉ tháng 11 mới có thêm cột Dạy Thế (+×2) và Tiền Áo (+), cộng thêm cột Lương Giờ nếu có nhân sự làm kết hợp và các cột thành phần tùy chỉnh)
    const colDefs = [
      { key: 'stt', header: 'STT', width: 6, type: 'center' },
      { key: 'code', header: 'Mã GV', width: 12, type: 'code' },
      { key: 'name', header: 'Họ và Tên', width: 28, type: 'name' },
      { key: 'pos', header: 'Chức Vụ', width: 18, type: 'left' },
      { key: 'base', header: 'Lương Cơ Bản', width: 16, type: 'currency', sum: true },
      { key: 'stdDays', header: 'Ngày Chuẩn', width: 12, type: 'days' },
      { key: 'dailyRate', header: 'Lương / Ngày', width: 14, type: 'currency' },
      { key: 'daysX', header: 'Ngày Công (X)', width: 13, type: 'days' },
      { key: 'salaryDays', header: 'Lương Theo Công', width: 16, type: 'currency', sum: true },
      ...(showDualHourly ? [
        { key: 'dualSlots', header: 'Ca Giờ (90p)', width: 13, type: 'ot', sum: true, isDual: true },
        { key: 'dualSlotPay', header: 'Lương Theo Giờ', width: 16, type: 'currency', sum: true, isDual: true }
      ] : []),
      ...(isNov ? [{ key: 'subPay', header: 'Dạy Thế (+×2)', width: 15, type: 'bonus', sum: true }] : []),
      { key: 'otSlots', header: 'Số Ca TC', width: 11, type: 'ot', sum: true },
      { key: 'otPay', header: 'Tiền Tăng Ca', width: 14, type: 'currency', sum: true },
      { key: 'boardPay', header: 'Phụ Cấp Bán Trú', width: 15, type: 'currency', sum: true },
      { key: 'attPay', header: 'Chuyên Cần', width: 14, type: 'currency', sum: true },
      { key: 'effPay', header: 'Hiệu Quả CV', width: 14, type: 'currency', sum: true },
      { key: 'lunchPay', header: 'Phụ Cấp Cơm', width: 14, type: 'currency', sum: true },
      { key: 'travelPay', header: 'Thưởng Đi Lại', width: 14, type: 'currency', sum: true },
      { key: 'bonus', header: 'Thưởng Khác', width: 14, type: 'bonus', sum: true },
      ...(isNov ? [{ key: 'uniformFee', header: 'Tiền Áo (+)', width: 14, type: 'bonus', sum: true }] : []),
      ...customAddCols.map((c, idx) => ({ key: `cadd_${idx}`, customKey: c.key, header: `${c.name} (+)`, width: 15, type: 'bonus', sum: true, isCustom: true })),
      { key: 'totalIncome', header: 'TỔNG THU', width: 17, type: 'currency', sum: true },
      { key: 'deductions', header: 'Khấu Trừ', width: 14, type: 'deduct', sum: true },
      ...customDeductCols.map((c, idx) => ({ key: `cded_${idx}`, customKey: c.key, header: `${c.name} (-)`, width: 15, type: 'deduct', sum: true, isCustom: true })),
      { key: 'netSalary', header: 'THỰC LĨNH', width: 19, type: 'net', sum: true },
      { key: 'review', header: 'Nhận Xét của Giám Đốc', width: 34, type: 'review' }
    ];

    const colLetter = (n) => {
      let s = '';
      while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };
    const lastColLetter = colLetter(colDefs.length);

    // Dòng 1: Tiêu đề công ty/trường
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const r1 = sheet.getCell('A1');
    r1.value = 'TRƯỜNG MẦM NON & TRUNG TÂM PHÁT TRIỂN GIÁO DỤC HAPPYKIDS';
    r1.font = { name: S.fontFamily, size: 11, bold: true, color: { argb: S.colors.primaryNavy } };
    r1.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 20;

    // Dòng 2: Chi nhánh
    sheet.mergeCells(`A2:${lastColLetter}2`);
    const r2 = sheet.getCell('A2');
    r2.value = `Cơ sở: ${branchName}`;
    r2.font = { name: S.fontFamily, size: 10, italic: true, color: { argb: S.colors.textMuted } };
    r2.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(2).height = 18;

    // Dòng 3: Tiêu đề lớn
    sheet.mergeCells(`A3:${lastColLetter}3`);
    const r3 = sheet.getCell('A3');
    r3.value = `BẢNG THANH TOÁN TIỀN LƯƠNG GIÁO VIÊN CỐ ĐỊNH — THÁNG ${month}/${year}`;
    r3.font = { name: S.fontFamily, size: 15, bold: true, color: { argb: S.colors.primaryNavy } };
    r3.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(3).height = 32;

    // Dòng 4: Ghi chú quy định công chuẩn
    sheet.mergeCells(`A4:${lastColLetter}4`);
    const r4 = sheet.getCell('A4');
    r4.value = `(Đơn vị tính: VNĐ • Phụ cấp cơm: 25.000đ/ngày công X • Tăng ca: 1.50h/ca • Lương ngày = Lương CB / Ngày chuẩn)`;
    r4.font = { name: S.fontFamily, size: 9.5, italic: true, color: { argb: S.colors.textMuted } };
    r4.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(4).height = 18;

    sheet.getRow(5).height = 8; // Dòng trống đệm

    // Dòng 6: TIÊU ĐỀ BẢNG (HEADERS)
    const hRow = sheet.getRow(6);
    hRow.height = 30;
    colDefs.forEach((col, i) => {
      const cell = hRow.getCell(i + 1);
      cell.value = col.header;
      cell.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.white } };
      let hdrColor = S.colors.primaryNavy;
      if (col.type === 'net') hdrColor = S.colors.accentGreen;
      else if (col.isDual) hdrColor = 'FF4338CA';
      else if (col.key === 'uniformFee' || col.key === 'subPay') hdrColor = 'FF047857';
      else if (col.isCustom) hdrColor = col.type === 'deduct' ? 'FFBE123C' : 'FF5B21B6';
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hdrColor } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = this.getThinBorder();
    });

    // Dữ liệu dòng
    let curRowIdx = 7;
    const sums = {};
    colDefs.forEach(c => { if (c.sum) sums[c.key] = 0; });
    let sttCounter = 0;

    const writeFixedRow = (rowMap, bgArgb, isSplitSub = false) => {
      const row = sheet.getRow(curRowIdx);
      row.height = 24;

      colDefs.forEach((col, colIdx) => {
        const val = rowMap[col.key];
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        cell.font = { name: S.fontFamily, size: isSplitSub ? 9.5 : 9.5, color: { argb: S.colors.textMain } };
        cell.border = this.getThinBorder();
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };

        if (col.type === 'center') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (col.type === 'code') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.primaryBlue } };
        } else if (col.type === 'name') {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
          cell.font = { name: S.fontFamily, size: 9.5, bold: true };
        } else if (col.type === 'left') {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
          cell.font = { name: S.fontFamily, size: 9 };
        } else if (col.type === 'days') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.numFmt = '0.0';
        } else if (col.type === 'ot') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.numFmt = '0.0 "ca"';
          if (val > 0) cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: 'FFB45309' } };
        } else if (col.type === 'net') {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0 "₫"';
          cell.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.darkGreen } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.lightGreen } };
        } else if (col.type === 'review') {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
          cell.font = { name: S.fontFamily, size: 9, italic: true };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0 "₫"';
          if (col.type === 'bonus' && val > 0) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.accentGreen } };
          } else if (col.type === 'deduct' && val > 0) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.dangerRed } };
          }
        }
      });

      curRowIdx++;
    };

    dataList.forEach((item, idx) => {
      const empCode = item.employee_code || `NV${String(item.employee_id).padStart(3, '0')}`;
      const baseSalary = parseFloat(item.base_salary || 0);
      const stdDays = parseFloat(item.standard_work_days || 0) || utils.calcStandardWorkDays(item, month, year, 26);
      const dailyRate = parseFloat(item.daily_salary_rate || 0) || (stdDays > 0 ? Math.round(baseSalary / stdDays) : 0);
      const daysX = parseFloat(item.total_days_x || 0);
      const salaryByDays = parseFloat(item.salary_by_days || 0);
      const dualSlots = parseFloat(item.total_slots || 0);
      const dualSlotPay = parseFloat(item.salary_by_slots || 0);
      const subPay = isNov ? parseFloat(item.substitute_pay || 0) : 0;
      const otHours = parseFloat(item.total_ot_hours || 0);
      const otSlots = parseFloat(item.ot_count || (otHours > 0 ? (otHours / 1.5) : 0));
      const otPay = parseFloat(item.ot_pay || 0);
      const boardPay = parseFloat(item.boarding_pay || item.boarding_allowance || 0);
      const attPay = parseFloat(item.attendance_allowance || 0);
      const effPay = parseFloat(item.efficiency_bonus || 0);
      const lunchPay = parseFloat(item.lunch_allowance || 0);
      const travelPay = parseFloat(item.travel_allowance || 0);
      const bonus = parseFloat(item.bonus || 0);
      const uniformFee = isNov ? parseFloat(item.uniform_fee || 0) : 0;
      const empCustomItems = this.parseCustomItems(item);
      const customAddSum = empCustomItems.filter(x => x.type !== 'deduct').reduce((s, x) => s + x.amount, 0);
      const customDeductSum = empCustomItems.filter(x => x.type === 'deduct').reduce((s, x) => s + x.amount, 0);
      const totalIncome = parseFloat(item.total_income || (salaryByDays + dualSlotPay + subPay + otPay + boardPay + attPay + effPay + lunchPay + travelPay + bonus + uniformFee + customAddSum));
      const deductions = parseFloat(item.deductions || 0);
      const netSalary = parseFloat(item.net_salary || Math.max(0, totalIncome - deductions - customDeductSum));
      let directorReview = item.director_review || item.note || '';
      if (parseFloat(item.probation_salary || 0) > 0 && !directorReview.includes('TV:') && !directorReview.includes('2 bảng lương')) {
        const probNote = `[TV: ${utils.formatCurrency(item.probation_salary)} | CT: ${utils.formatCurrency(item.official_salary || item.base_salary)}]`;
        directorReview = directorReview ? `${probNote} ${directorReview}` : probNote;
      }

      const customMap = {};
      const zeroCustomMap = {};
      customAddCols.forEach((c, cIdx) => {
        const f = empCustomItems.find(x => x.name.toLowerCase() === c.key && x.type !== 'deduct');
        const amt = f ? f.amount : 0;
        customMap[`cadd_${cIdx}`] = amt;
        zeroCustomMap[`cadd_${cIdx}`] = 0;
        sums[`cadd_${cIdx}`] += amt;
      });
      customDeductCols.forEach((c, cIdx) => {
        const f = empCustomItems.find(x => x.name.toLowerCase() === c.key && x.type === 'deduct');
        const amt = f ? f.amount : 0;
        customMap[`cded_${cIdx}`] = amt;
        zeroCustomMap[`cded_${cIdx}`] = 0;
        sums[`cded_${cIdx}`] += amt;
      });

      sums.base += baseSalary;
      sums.salaryDays += salaryByDays;
      if (showDualHourly) {
        sums.dualSlots += dualSlots;
        sums.dualSlotPay += dualSlotPay;
      }
      if (isNov) {
        sums.subPay += subPay;
        sums.uniformFee += uniformFee;
      }
      sums.otSlots += otSlots;
      sums.otPay += otPay;
      sums.boardPay += boardPay;
      sums.attPay += attPay;
      sums.effPay += effPay;
      sums.lunchPay += lunchPay;
      sums.travelPay += travelPay;
      sums.bonus += bonus;
      sums.totalIncome += totalIncome;
      sums.deductions += deductions;
      sums.netSalary += netSalary;

      sttCounter++;
      if (item.has_probation_split) {
        const pSal = parseFloat(item.probation_salary || 0);
        const oSal = parseFloat(item.official_salary || baseSalary);
        const pDaily = parseFloat(item.probation_daily_rate || (stdDays > 0 ? Math.round(pSal / stdDays) : 0));
        const oDaily = parseFloat(item.official_daily_rate || (stdDays > 0 ? Math.round(oSal / stdDays) : 0));
        const pDays = parseFloat(item.probation_days_x || 0);
        const oDays = parseFloat(item.official_days_x || 0);
        const pSalPay = parseFloat(item.probation_salary_by_days !== undefined ? item.probation_salary_by_days : Math.round((pSal / stdDays) * pDays));
        const oSalPay = parseFloat(item.official_salary_by_days !== undefined ? item.official_salary_by_days : Math.round((oSal / stdDays) * oDays));
        const pOt = parseFloat(item.probation_ot_count || 0);
        const oOt = parseFloat(item.official_ot_count || 0);
        const pOtPay = parseFloat(item.probation_ot_pay || 0);
        const oOtPay = parseFloat(item.official_ot_pay || 0);
        const pLunch = parseFloat(item.probation_lunch_pay || 0);
        const oLunch = parseFloat(item.official_lunch_pay || 0);
        const pSub = parseFloat(item.probation_subtotal !== undefined ? item.probation_subtotal : (pSalPay + pOtPay + pLunch));
        const oTotalIncome = Math.max(0, totalIncome - pSub);
        const oNet = Math.max(0, netSalary - pSub);
        const pLabel = item.probation_period_label || 'Thử việc';
        const oLabel = item.official_period_label || 'Chính thức';

        writeFixedRow({
          stt: `${sttCounter}.1`,
          code: empCode,
          name: `${item.full_name || ''} — Bảng 1: Thử việc (${pLabel})`,
          pos: item.position || 'Giáo viên',
          base: pSal,
          stdDays: stdDays,
          dailyRate: pDaily,
          daysX: pDays,
          salaryDays: pSalPay,
          dualSlots: 0,
          dualSlotPay: 0,
          subPay: 0,
          otSlots: pOt,
          otPay: pOtPay,
          boardPay: 0,
          attPay: 0,
          effPay: 0,
          lunchPay: pLunch,
          travelPay: 0,
          bonus: 0,
          uniformFee: 0,
          ...zeroCustomMap,
          totalIncome: pSub,
          deductions: 0,
          netSalary: pSub,
          review: `Giai đoạn thử việc (${pLabel})`
        }, 'FFFFFBEB', true);

        writeFixedRow({
          stt: `${sttCounter}.2`,
          code: empCode,
          name: `${item.full_name || ''} — Bảng 2: Chính thức (${oLabel})`,
          pos: item.position || 'Giáo viên',
          base: oSal,
          stdDays: stdDays,
          dailyRate: oDaily,
          daysX: oDays,
          salaryDays: oSalPay,
          dualSlots: dualSlots > 0 ? dualSlots : 0,
          dualSlotPay: dualSlotPay,
          subPay: subPay,
          otSlots: oOt,
          otPay: oOtPay,
          boardPay: boardPay,
          attPay: attPay,
          effPay: effPay,
          lunchPay: oLunch,
          travelPay: travelPay,
          bonus: bonus,
          uniformFee: uniformFee,
          ...customMap,
          totalIncome: oTotalIncome,
          deductions: deductions,
          netSalary: oNet,
          review: directorReview
        }, 'FFECFDF5', true);
      } else {
        const isEven = (idx % 2 === 1);
        const bgArgb = isEven ? S.colors.zebraLight : S.colors.white;
        writeFixedRow({
          stt: sttCounter,
          code: empCode,
          name: item.full_name || '',
          pos: item.position || 'Giáo viên',
          base: baseSalary,
          stdDays: stdDays,
          dailyRate: dailyRate,
          daysX: daysX,
          salaryDays: salaryByDays,
          dualSlots: dualSlots > 0 ? dualSlots : 0,
          dualSlotPay: dualSlotPay,
          subPay: subPay,
          otSlots: otSlots > 0 ? otSlots : 0,
          otPay: otPay,
          boardPay: boardPay,
          attPay: attPay,
          effPay: effPay,
          lunchPay: lunchPay,
          travelPay: travelPay,
          bonus: bonus,
          totalIncome: totalIncome,
          uniformFee: uniformFee,
          deductions: deductions,
          netSalary: netSalary,
          review: directorReview,
          ...customMap
        }, bgArgb, false);
      }
    });

    // DÒNG TỔNG CỘNG (TOTAL ROW)
    const totRow = sheet.getRow(curRowIdx);
    totRow.height = 28;
    sheet.mergeCells(`A${curRowIdx}:D${curRowIdx}`);
    const totLabel = totRow.getCell(1);
    totLabel.value = 'TỔNG CỘNG TOÀN BỘ';
    totLabel.alignment = { vertical: 'middle', horizontal: 'center' };
    totLabel.font = { name: S.fontFamily, size: 10.5, bold: true, color: { argb: S.colors.primaryNavy } };

    colDefs.forEach((col, i) => {
      const cell = totRow.getCell(i + 1);
      cell.border = {
        top: { style: 'thin', color: { argb: S.colors.borderMedium } },
        bottom: { style: 'double', color: { argb: S.colors.primaryNavy } },
        left: { style: 'thin', color: { argb: S.colors.borderLight } },
        right: { style: 'thin', color: { argb: S.colors.borderLight } }
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };

      if (col.sum) {
        const val = sums[col.key] || 0;
        if (col.type === 'ot') {
          if (val > 0) {
            cell.value = val;
            cell.numFmt = '0.0 "ca"';
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.font = { name: S.fontFamily, size: 10.5, bold: true, color: { argb: 'FFB45309' } };
          }
        } else {
          cell.value = val;
          cell.numFmt = '#,##0 "₫"';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          const totColor = col.type === 'net' ? S.colors.darkGreen : (col.type === 'deduct' ? S.colors.dangerRed : S.colors.primaryNavy);
          cell.font = { name: S.fontFamily, size: 10.5, bold: true, color: { argb: totColor } };
        }
      }
    });

    // Tự động căn chỉnh độ rộng cột tối ưu
    colDefs.forEach((col, i) => {
      sheet.getColumn(i + 1).width = col.width;
    });

    // Chữ ký xác nhận ở cuối
    const signRowIdx = curRowIdx + 2;
    sheet.getCell(`C${signRowIdx}`).value = 'Người Lập Bảng';
    sheet.getCell(`C${signRowIdx}`).font = { name: S.fontFamily, size: 10, bold: true };
    sheet.getCell(`C${signRowIdx}`).alignment = { horizontal: 'center' };

    const approverColLetter = colLetter(Math.max(10, colDefs.length - 1));
    sheet.getCell(`${approverColLetter}${signRowIdx}`).value = 'Ban Giám Hiệu Phê Duyệt';
    sheet.getCell(`${approverColLetter}${signRowIdx}`).font = { name: S.fontFamily, size: 10, bold: true };
    sheet.getCell(`${approverColLetter}${signRowIdx}`).alignment = { horizontal: 'center' };
  },

  // Xây dựng Sheet Lương GV Thỉnh Giảng (Dạy theo giờ)
  buildHourlyPayrollSheet(workbook, dataList, branchName, month, year) {
    const sheet = workbook.addWorksheet('GV Dạy Theo Giờ', {
      views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }]
    });

    const S = this.styles;
    const customCols = this.collectCustomCols(dataList);
    const customAddCols = customCols.filter(c => c.type !== 'deduct');
    const customDeductCols = customCols.filter(c => c.type === 'deduct');
    const showHourlyAtt = (dataList || []).some(it => parseFloat(it.attendance_allowance || 0) > 0);
    const showHourlyEff = (dataList || []).some(it => parseFloat(it.efficiency_bonus || 0) > 0);

    const colDefs = [
      { key: 'stt', header: 'STT', width: 6, type: 'center' },
      { key: 'code', header: 'Mã GV', width: 12, type: 'code' },
      { key: 'name', header: 'Họ và Tên', width: 28, type: 'name' },
      { key: 'slots', header: 'Số Ca Dạy (90p)', width: 16, type: 'slots', sum: true },
      { key: 'rate', header: 'Đơn Giá / Ca', width: 20, type: 'rate' },
      { key: 'salarySlots', header: 'Tiền Dạy Ca', width: 18, type: 'currency', sum: true },
      { key: 'boardPay', header: 'Phụ Cấp Bán Trú', width: 18, type: 'currency', sum: true },
      ...(showHourlyAtt ? [{ key: 'attPay', header: 'Chuyên Cần', width: 15, type: 'currency', sum: true }] : []),
      ...(showHourlyEff ? [{ key: 'effPay', header: 'Hiệu Quả CV', width: 15, type: 'currency', sum: true }] : []),
      { key: 'bonus', header: 'Thưởng', width: 14, type: 'bonus', sum: true },
      ...customAddCols.map((c, idx) => ({ key: `cadd_${idx}`, customKey: c.key, header: `${c.name} (+)`, width: 15, type: 'bonus', sum: true, isCustom: true })),
      { key: 'deductions', header: 'Khấu Trừ', width: 14, type: 'deduct', sum: true },
      ...customDeductCols.map((c, idx) => ({ key: `cded_${idx}`, customKey: c.key, header: `${c.name} (-)`, width: 15, type: 'deduct', sum: true, isCustom: true })),
      { key: 'netSalary', header: 'THỰC NHẬN', width: 20, type: 'net', sum: true }
    ];

    const colLetter = (n) => {
      let s = '';
      while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };
    const lastColLetter = colLetter(colDefs.length);

    // Tiêu đề
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const r1 = sheet.getCell('A1');
    r1.value = 'TRƯỜNG MẦM NON & TRUNG TÂM PHÁT TRIỂN GIÁO DỤC HAPPYKIDS';
    r1.font = { name: S.fontFamily, size: 11, bold: true, color: { argb: S.colors.primaryNavy } };
    r1.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 20;

    sheet.mergeCells(`A2:${lastColLetter}2`);
    const r2 = sheet.getCell('A2');
    r2.value = `Cơ sở: ${branchName}`;
    r2.font = { name: S.fontFamily, size: 10, italic: true, color: { argb: S.colors.textMuted } };
    r2.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(2).height = 18;

    sheet.mergeCells(`A3:${lastColLetter}3`);
    const r3 = sheet.getCell('A3');
    r3.value = `BẢNG THANH TOÁN LƯƠNG GIÁO VIÊN THỈNH GIẢNG (THEO GIỜ) — THÁNG ${month}/${year}`;
    r3.font = { name: S.fontFamily, size: 14, bold: true, color: { argb: S.colors.primaryNavy } };
    r3.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(3).height = 32;

    sheet.mergeCells(`A4:${lastColLetter}4`);
    const r4 = sheet.getCell('A4');
    r4.value = `(Đơn vị tính: VNĐ • Chuẩn 90 phút = 1 ca dạy chuyên biệt)`;
    r4.font = { name: S.fontFamily, size: 9.5, italic: true, color: { argb: S.colors.textMuted } };
    r4.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(4).height = 18;

    sheet.getRow(5).height = 8;

    // Headers
    const hRow = sheet.getRow(6);
    hRow.height = 30;
    colDefs.forEach((col, i) => {
      const cell = hRow.getCell(i + 1);
      cell.value = col.header;
      cell.font = { name: S.fontFamily, size: 10.5, bold: true, color: { argb: S.colors.white } };
      let hdrColor = S.colors.primaryNavy;
      if (col.type === 'net') hdrColor = S.colors.accentGreen;
      else if (col.isCustom) hdrColor = col.type === 'deduct' ? 'FFBE123C' : 'FF5B21B6';
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hdrColor } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = this.getThinBorder();
    });

    let curRowIdx = 7;
    const sums = {};
    colDefs.forEach(c => { if (c.sum) sums[c.key] = 0; });
    let sttCounter = 0;

    const writeHourlyRow = (rowMap, bgArgb, isSplitSub = false) => {
      const row = sheet.getRow(curRowIdx);
      row.height = 24;
      colDefs.forEach((col, colIdx) => {
        const val = rowMap[col.key];
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        cell.font = { name: S.fontFamily, size: isSplitSub ? 9.5 : 10, color: { argb: S.colors.textMain } };
        cell.border = this.getThinBorder();
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };

        if (col.type === 'center') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (col.type === 'code') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.primaryBlue } };
        } else if (col.type === 'name') {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
          cell.font = { name: S.fontFamily, size: isSplitSub ? 9.5 : 10, bold: true };
        } else if (col.type === 'slots') {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.numFmt = '0.##';
        } else if (col.type === 'rate') {
          if (typeof val === 'string') {
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.primaryBlue } };
          } else {
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
            cell.numFmt = '#,##0 "₫"';
          }
        } else if (col.type === 'net') {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0 "₫"';
          cell.font = { name: S.fontFamily, size: 10.5, bold: true, color: { argb: S.colors.darkGreen } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.lightGreen } };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0 "₫"';
          if (col.type === 'bonus' && val > 0) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.accentGreen } };
          } else if (col.type === 'deduct' && val > 0) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.dangerRed } };
          }
        }
      });
      curRowIdx++;
    };

    dataList.forEach((item, idx) => {
      const empCode = item.employee_code || `NV${String(item.employee_id).padStart(3, '0')}`;
      const slots = parseFloat(item.total_slots || 0);
      const rate = parseFloat(item.effective_hourly_rate || item.hourly_rate || item.emp_hourly_rate || 120000);
      const salarySlots = parseFloat(item.salary_by_slots || (slots * rate));
      const boardPay = parseFloat(item.boarding_pay || 0);
      const attPay = parseFloat(item.attendance_allowance || 0);
      const effPay = parseFloat(item.efficiency_bonus || 0);
      const bonus = parseFloat(item.bonus || 0);
      const deductions = parseFloat(item.deductions || 0);
      const netSalary = parseFloat(item.net_salary || 0);
      const empCustomItems = this.parseCustomItems(item);

      sums.slots += slots;
      sums.salarySlots += salarySlots;
      sums.boardPay += boardPay;
      if (showHourlyAtt) sums.attPay += attPay;
      if (showHourlyEff) sums.effPay += effPay;
      sums.bonus += bonus;
      sums.deductions += deductions;
      sums.netSalary += netSalary;

      const customMap = {};
      customAddCols.forEach((c, cIdx) => {
        const f = empCustomItems.find(x => x.name.toLowerCase() === c.key && x.type !== 'deduct');
        const amt = f ? f.amount : 0;
        customMap[`cadd_${cIdx}`] = amt;
        sums[`cadd_${cIdx}`] += amt;
      });
      customDeductCols.forEach((c, cIdx) => {
        const f = empCustomItems.find(x => x.name.toLowerCase() === c.key && x.type === 'deduct');
        const amt = f ? f.amount : 0;
        customMap[`cded_${cIdx}`] = amt;
        sums[`cded_${cIdx}`] += amt;
      });

      if (item.has_probation_split) {
        const pSlots = parseFloat(item.probation_slots || 0);
        const oSlots = parseFloat(item.official_slots || 0);
        const pRate = parseFloat(item.probation_hourly_rate || 120000);
        const oRate = parseFloat(item.official_hourly_rate || 150000);
        const pSlotPay = parseFloat(item.probation_slot_pay !== undefined ? item.probation_slot_pay : Math.round(pSlots * pRate));
        const oSlotPay = parseFloat(item.official_slot_pay !== undefined ? item.official_slot_pay : Math.round(oSlots * oRate));
        const pBoardPay = parseFloat(item.probation_boarding_pay || 0);
        const oBoardPay = parseFloat(item.official_boarding_pay || 0);
        const pSub = parseFloat(item.probation_subtotal !== undefined ? item.probation_subtotal : (pSlotPay + pBoardPay));
        const oNet = Math.max(0, netSalary - pSub);
        const pLabel = item.probation_period_label || 'Thử việc';
        const oLabel = item.official_period_label || 'Chính thức';

        const zeroCustomMap = {};
        customAddCols.forEach((_, cIdx) => { zeroCustomMap[`cadd_${cIdx}`] = 0; });
        customDeductCols.forEach((_, cIdx) => { zeroCustomMap[`cded_${cIdx}`] = 0; });

        sttCounter++;
        writeHourlyRow({
          stt: `${sttCounter}.1`,
          code: empCode,
          name: `${item.full_name || ''} — Bảng 1: Thử việc (${pLabel})`,
          slots: pSlots,
          rate: pRate,
          salarySlots: pSlotPay,
          boardPay: pBoardPay,
          attPay: 0,
          effPay: 0,
          bonus: 0,
          ...zeroCustomMap,
          deductions: 0,
          netSalary: pSub
        }, 'FFFFFBEB', true);

        writeHourlyRow({
          stt: `${sttCounter}.2`,
          code: empCode,
          name: `${item.full_name || ''} — Bảng 2: Chính thức (${oLabel})`,
          slots: oSlots,
          rate: oRate,
          salarySlots: oSlotPay,
          boardPay: oBoardPay,
          attPay: attPay,
          effPay: effPay,
          bonus: bonus,
          ...customMap,
          deductions: deductions,
          netSalary: oNet
        }, 'FFECFDF5', true);
      } else {
        sttCounter++;
        const isEven = (idx % 2 === 1);
        const bgArgb = isEven ? S.colors.zebraLight : S.colors.white;
        const rateDisplay = item.has_diff_rates
          ? `Sáng ${Math.round(parseFloat(item.morning_rate || 120000) / 1000)}k | Tối ${Math.round(parseFloat(item.evening_rate || 100000) / 1000)}k`
          : rate;

        writeHourlyRow({
          stt: sttCounter,
          code: empCode,
          name: item.full_name || '',
          slots: slots,
          rate: rateDisplay,
          salarySlots: salarySlots,
          boardPay: boardPay,
          attPay: attPay,
          effPay: effPay,
          bonus: bonus,
          ...customMap,
          deductions: deductions,
          netSalary: netSalary
        }, bgArgb, false);
      }
    });

    // Dòng tổng cộng
    const totRow = sheet.getRow(curRowIdx);
    totRow.height = 28;
    sheet.mergeCells(`A${curRowIdx}:C${curRowIdx}`);
    const totLabel = totRow.getCell(1);
    totLabel.value = 'TỔNG CỘNG TOÀN BỘ';
    totLabel.alignment = { vertical: 'middle', horizontal: 'center' };
    totLabel.font = { name: S.fontFamily, size: 11, bold: true, color: { argb: S.colors.primaryNavy } };

    colDefs.forEach((col, i) => {
      const cell = totRow.getCell(i + 1);
      cell.border = {
        top: { style: 'thin', color: { argb: S.colors.borderMedium } },
        bottom: { style: 'double', color: { argb: S.colors.primaryNavy } },
        left: { style: 'thin', color: { argb: S.colors.borderLight } },
        right: { style: 'thin', color: { argb: S.colors.borderLight } }
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };

      if (col.sum) {
        const val = sums[col.key] || 0;
        cell.value = val;
        if (col.type === 'slots') {
          cell.numFmt = '0.##';
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.font = { name: S.fontFamily, size: 11, bold: true };
        } else {
          cell.numFmt = '#,##0 "₫"';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          const totColor = col.type === 'net' ? S.colors.darkGreen : (col.type === 'deduct' ? S.colors.dangerRed : S.colors.primaryNavy);
          cell.font = { name: S.fontFamily, size: col.type === 'net' ? 11.5 : 10.5, bold: true, color: { argb: totColor } };
        }
      }
    });

    colDefs.forEach((col, i) => {
      sheet.getColumn(i + 1).width = col.width;
    });
  },

  /**
   * 2. XUẤT MA TRẬN BẢNG CHẤM CÔNG THÁNG (CHUẨN FORM EXCEL TRƯỜNG)
   */
  async exportAttendanceMatrix(branchId, branchName, month, year, salaryType) {
    if (!window.ExcelJS || !window.saveAs) {
      utils.showToast('Đang nạp thư viện xuất Excel, vui lòng thử lại sau 2 giây...', 'error');
      return;
    }

    utils.showToast('Đang tạo báo cáo Excel chấm công ma trận...', 'info');

    try {
      const res = await api.get('attendance.php', {
        action: 'month_matrix',
        branch_id: branchId,
        salary_type: salaryType,
        month,
        year
      });

      const matrixData = res.data;
      if (!matrixData || !matrixData.employees) {
        utils.showToast('Không có dữ liệu chấm công để xuất!', 'error');
        return;
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'HappyKids HRM';
      const typeLabel = salaryType === 'FIXED' ? 'Lương Cố Định' : 'Dạy Theo Giờ';
      const sheet = workbook.addWorksheet(`Chấm Công ${typeLabel}`, {
        views: [{ showGridLines: true, state: 'frozen', xSplit: 3, ySplit: 6 }]
      });

      const S = this.styles;
      const daysInMonth = matrixData.days_in_month || 31;
      const totalCols = daysInMonth + (salaryType === 'FIXED' ? 6 : 5);

      // Header trường
      sheet.mergeCells(1, 1, 1, 6);
      sheet.getCell('A1').value = 'TRƯỜNG MẦM NON & TRUNG TÂM PHÁT TRIỂN GIÁO DỤC HAPPYKIDS';
      sheet.getCell('A1').font = { name: S.fontFamily, size: 11, bold: true, color: { argb: S.colors.primaryNavy } };

      sheet.mergeCells(2, 1, 2, 6);
      sheet.getCell('A2').value = `Cơ sở: ${branchName}`;
      sheet.getCell('A2').font = { name: S.fontFamily, size: 10, italic: true, color: { argb: S.colors.textMuted } };

      sheet.mergeCells(3, 1, 3, totalCols);
      sheet.getCell('A3').value = `BẢNG CHẤM CÔNG MA TRẬN (${typeLabel.toUpperCase()}) — THÁNG ${month}/${year}`;
      sheet.getCell('A3').font = { name: S.fontFamily, size: 14, bold: true, color: { argb: S.colors.primaryNavy } };
      sheet.getCell('A3').alignment = { vertical: 'middle', horizontal: 'center' };
      sheet.getRow(3).height = 28;

      sheet.getRow(4).height = 6;

      // Hàng 5: Số ngày (1..31)
      // Hàng 6: Thứ trong tuần (T2, T3.. CN)
      const r5 = sheet.getRow(5);
      const r6 = sheet.getRow(6);
      r5.height = 20;
      r6.height = 18;

      // Cột 1-3 cố định
      sheet.mergeCells('A5:A6');
      sheet.getCell('A5').value = 'STT';
      sheet.mergeCells('B5:B6');
      sheet.getCell('B5').value = 'Mã GV';
      sheet.mergeCells('C5:C6');
      sheet.getCell('C5').value = 'Họ và Tên';

      ['A5', 'B5', 'C5'].forEach(pos => {
        const c = sheet.getCell(pos);
        c.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.white } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.primaryNavy } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
        c.border = this.getThinBorder();
      });

      // Ngày 1 đến ngày cuối tháng
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const dayOfWeek = new Date(dateStr).getDay();
        const isSun = (dayOfWeek === 0);
        const dayText = isSun ? 'CN' : `T${dayOfWeek + 1}`;
        const colIdx = d + 3;

        const cTop = r5.getCell(colIdx);
        cTop.value = d;
        cTop.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: isSun ? S.colors.dangerRed : S.colors.white } };
        cTop.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isSun ? S.colors.lightPink : S.colors.primaryNavy } };
        cTop.alignment = { vertical: 'middle', horizontal: 'center' };
        cTop.border = this.getThinBorder();

        const cBot = r6.getCell(colIdx);
        cBot.value = dayText;
        cBot.font = { name: S.fontFamily, size: 8.5, bold: isSun, color: { argb: isSun ? S.colors.dangerRed : S.colors.white } };
        cBot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isSun ? S.colors.lightPink : S.colors.primaryNavy } };
        cBot.alignment = { vertical: 'middle', horizontal: 'center' };
        cBot.border = this.getThinBorder();

        sheet.getColumn(colIdx).width = 5.2; // Độ rộng ô ngày nhỏ gọn
      }

      // Các cột tổng hợp cuối bảng
      let sumColIdx = daysInMonth + 4;
      if (salaryType === 'FIXED') {
        sheet.mergeCells(5, sumColIdx, 6, sumColIdx);
        sheet.getCell(5, sumColIdx).value = 'Tổng Công (X)';
        sheet.mergeCells(5, sumColIdx + 1, 6, sumColIdx + 1);
        sheet.getCell(5, sumColIdx + 1).value = 'Ca Tối / TC';
        sheet.mergeCells(5, sumColIdx + 2, 6, sumColIdx + 2);
        sheet.getCell(5, sumColIdx + 2).value = 'Trễ (phút)';

        for (let i = 0; i < 3; i++) {
          const c = sheet.getCell(5, sumColIdx + i);
          c.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.white } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.accentGreen } };
          c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          c.border = this.getThinBorder();
          sheet.getColumn(sumColIdx + i).width = 12;
        }
      } else {
        sheet.mergeCells(5, sumColIdx, 6, sumColIdx);
        sheet.getCell(5, sumColIdx).value = 'Tổng Ca';
        sheet.mergeCells(5, sumColIdx + 1, 6, sumColIdx + 1);
        sheet.getCell(5, sumColIdx + 1).value = 'Bán Trú';

        for (let i = 0; i < 2; i++) {
          const c = sheet.getCell(5, sumColIdx + i);
          c.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.white } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.accentGreen } };
          c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          c.border = this.getThinBorder();
          sheet.getColumn(sumColIdx + i).width = 12;
        }
      }

      sheet.getColumn(1).width = 6;
      sheet.getColumn(2).width = 11;
      sheet.getColumn(3).width = 24;

      // Điền từng dòng nhân viên
      let rowIdx = 7;
      matrixData.employees.forEach((emp, eIdx) => {
        const row = sheet.getRow(rowIdx);
        row.height = 22;

        row.getCell(1).value = eIdx + 1;
        row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
        row.getCell(1).border = this.getThinBorder();

        row.getCell(2).value = emp.employee_code || '';
        row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
        row.getCell(2).font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.primaryBlue } };
        row.getCell(2).border = this.getThinBorder();

        row.getCell(3).value = emp.full_name || '';
        row.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
        row.getCell(3).font = { name: S.fontFamily, size: 9.5, bold: true };
        row.getCell(3).border = this.getThinBorder();

        let totalX = 0, totalOt = 0, totalLate = 0, totalSlots = 0, totalBt = 0;

        for (let d = 1; d <= daysInMonth; d++) {
          const colIdx = d + 3;
          const attDays = emp.attendance_days || emp.attendance || {};
          const att = attDays[d] || attDays[String(d)] || null;
          const cell = row.getCell(colIdx);
          cell.border = this.getThinBorder();
          cell.alignment = { vertical: 'middle', horizontal: 'center' };

          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const isSun = (new Date(dateStr).getDay() === 0);
          if (isSun) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
          }

          if (att) {
            if (salaryType === 'FIXED') {
              const sym = String((att.work_symbol && att.work_symbol !== '-') ? att.work_symbol : (att.salary_symbol || '')).trim();
              if (sym) {
                cell.value = sym;
                if (sym === 'X') {
                  totalX += 1;
                  cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.textMain } };
                } else if (['L', 'NL', 'LE', 'LỄ'].includes(sym.toUpperCase())) {
                  totalX += 1;
                  cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.primaryBlue } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
                } else if (['X+CT', 'X + CT', 'X+TC', 'X + TC', 'L+CT', 'L + CT', 'L+TC', 'L + TC'].includes(sym.toUpperCase())) {
                  totalX += 1;
                  let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
                  if (otH <= 0) otH = 1.5;
                  totalOt += otH;
                  cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.darkGreen } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                } else if (['CT', 'TC', 'P + CT', 'P+CT', 'P + TC', 'P+TC'].includes(sym)) {
                  let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
                  if (otH <= 0) otH = 1.5;
                  totalOt += otH;
                  cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.darkGreen } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                } else if (['0.5 + CT', '0.5+CT', '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC'].includes(sym)) {
                  totalX += 0.5;
                  let otH = parseFloat(att.ot_salary_hours || att.ot_hours || 0);
                  if (otH <= 0) otH = 1.5;
                  totalOt += otH;
                  cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.darkGreen } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
                } else if (sym === '0.5' || sym === '0.5X') {
                  totalX += 0.5;
                  cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.textMain } };
                } else if (sym === 'P') {
                  cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: 'FFD97706' } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
                } else if (sym === 'K' || sym === 'Thiếu' || sym === 'V') {
                  cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.dangerRed } };
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
                } else {
                  cell.font = { name: S.fontFamily, size: 9, bold: true };
                }
                const late = parseInt(att.late_minutes || 0);
                if (late > 0) totalLate += late;
              } else {
                cell.value = isSun ? '' : '-';
                cell.font = { name: S.fontFamily, size: 8.5, color: { argb: S.colors.textMuted } };
              }
            } else {
              // GV Dạy theo giờ (HOURLY)
              const slots = (att.actual_slots !== undefined && att.actual_slots !== null && att.actual_slots !== '')
                ? parseFloat(att.actual_slots)
                : (parseFloat(att.total_slots || 0) || 0);
              const btUnit = (att.boarding_unit !== undefined && att.boarding_unit !== null && att.boarding_unit !== '' && parseFloat(att.boarding_unit) > 0)
                ? Math.round(parseFloat(att.boarding_unit) * 10) / 10
                : (parseInt(att.has_boarding || 0, 10) === 1 ? 1 : 0);
              const btLabel = btUnit > 0 ? (btUnit === 1 ? 'BT' : `${btUnit}BT`) : '';
              const rawSym = (att.work_symbol && att.work_symbol !== '-' && att.work_symbol !== '0') ? att.work_symbol : '';

              if (rawSym && btLabel) {
                cell.value = `${rawSym}+${btLabel}`;
                totalSlots += slots;
                totalBt = Math.round((totalBt + btUnit) * 10) / 10;
                cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.primaryBlue } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
              } else if (slots > 0 && btLabel) {
                cell.value = `${slots}+${btLabel}`;
                totalSlots += slots;
                totalBt = Math.round((totalBt + btUnit) * 10) / 10;
                cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.primaryBlue } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
              } else if (rawSym) {
                cell.value = rawSym;
                totalSlots += slots;
                cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.textMain } };
              } else if (slots > 0) {
                cell.value = `${slots}`;
                totalSlots += slots;
                cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.textMain } };
              } else if (btLabel) {
                cell.value = btLabel;
                totalBt = Math.round((totalBt + btUnit) * 10) / 10;
                cell.font = { name: S.fontFamily, size: 9, bold: true, color: { argb: S.colors.darkGreen } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
              } else {
                cell.value = isSun ? '' : '-';
                cell.font = { name: S.fontFamily, size: 8.5, color: { argb: S.colors.textMuted } };
              }
            }
          } else {
            cell.value = isSun ? '' : '-';
            cell.font = { name: S.fontFamily, size: 8.5, color: { argb: S.colors.textMuted } };
          }
        }

        // Cột tổng hợp
        if (salaryType === 'FIXED') {
          const cX = row.getCell(sumColIdx);
          cX.value = totalX;
          cX.alignment = { vertical: 'middle', horizontal: 'center' };
          cX.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.accentGreen } };
          cX.border = this.getThinBorder();

          const cOt = row.getCell(sumColIdx + 1);
          cOt.value = totalOt;
          cOt.numFmt = '0.0';
          cOt.alignment = { vertical: 'middle', horizontal: 'center' };
          cOt.font = { name: S.fontFamily, size: 9.5, bold: true };
          cOt.border = this.getThinBorder();

          const cLate = row.getCell(sumColIdx + 2);
          cLate.value = totalLate > 0 ? totalLate : '-';
          cLate.alignment = { vertical: 'middle', horizontal: 'center' };
          cLate.font = { name: S.fontFamily, size: 9.5, color: { argb: totalLate > 0 ? S.colors.dangerRed : S.colors.textMuted } };
          cLate.border = this.getThinBorder();
        } else {
          const cSlot = row.getCell(sumColIdx);
          cSlot.value = totalSlots;
          cSlot.numFmt = '0.0';
          cSlot.alignment = { vertical: 'middle', horizontal: 'center' };
          cSlot.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.accentGreen } };
          cSlot.border = this.getThinBorder();

          const cBt = row.getCell(sumColIdx + 1);
          cBt.value = totalBt;
          cBt.alignment = { vertical: 'middle', horizontal: 'center' };
          cBt.font = { name: S.fontFamily, size: 9.5 };
          cBt.border = this.getThinBorder();
        }

        rowIdx++;
      });

      // Bảng chú thích ký hiệu ở chân bảng
      const legendRowIdx = rowIdx + 1;
      sheet.mergeCells(legendRowIdx, 1, legendRowIdx, totalCols);
      const legCell = sheet.getCell(legendRowIdx, 1);
      legCell.value = salaryType === 'FIXED' 
        ? 'Ghi chú ký hiệu: [ X ]: Làm đủ ngày (1.0 công)  •  [ L ]: Nghỉ lễ hưởng lương (1.0 công)  •  [ X+CT ]: Làm ngày + Ca tối (1.50h)  •  [ P ]: Nghỉ phép  •  [ K / Thiếu ]: Vắng không phép  •  [ CN ]: Chủ nhật nghỉ cuối tuần'
        : 'Ghi chú ký hiệu: [ Số ]: Số ca dạy 90 phút (1 ca = 90p)  •  [ +BT ]: Có phụ cấp buổi trưa bán trú  •  [ CN ]: Chủ nhật';
      legCell.font = { name: S.fontFamily, size: 9, italic: true, color: { argb: S.colors.textMuted } };
      sheet.getRow(legendRowIdx).height = 22;

      // Xuất file
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const safeBranch = branchName.replace(/[^a-zA-Z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ ]/g, '').trim().replace(/\s+/g, '_');
      const filename = `Cham_Cong_Ma_Tran_${safeBranch}_T${month}_${year}.xlsx`;

      saveAs(blob, filename);
      utils.showToast('Xuất file Excel chấm công ma trận thành công!', 'success');
    } catch (err) {
      console.error('Lỗi xuất Excel chấm công:', err);
      utils.showToast('Lỗi khi xuất file Excel chấm công', 'error');
    }
  },

  /**
   * 3. XUẤT DANH SÁCH NHÂN SỰ / GIÁO VIÊN
   */
  async exportEmployees(branchId, branchName, employeeList) {
    if (!window.ExcelJS || !window.saveAs) {
      utils.showToast('Đang nạp thư viện xuất Excel...', 'error');
      return;
    }

    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Danh Sách Nhân Sự', {
        views: [{ showGridLines: true, state: 'frozen', ySplit: 5 }]
      });

      const S = this.styles;

      sheet.mergeCells('A1:K1');
      sheet.getCell('A1').value = 'TRƯỜNG MẦM NON & TRUNG TÂM PHÁT TRIỂN GIÁO DỤC HAPPYKIDS';
      sheet.getCell('A1').font = { name: S.fontFamily, size: 11, bold: true, color: { argb: S.colors.primaryNavy } };

      sheet.mergeCells('A2:K2');
      sheet.getCell('A2').value = `DANH SÁCH THÔNG SỐ LƯƠNG HỢP ĐỒNG CỐ ĐỊNH — ${branchName.toUpperCase()}`;
      sheet.getCell('A2').font = { name: S.fontFamily, size: 14, bold: true, color: { argb: S.colors.primaryNavy } };
      sheet.getCell('A2').alignment = { vertical: 'middle', horizontal: 'center' };
      sheet.getRow(2).height = 28;

      sheet.getRow(3).height = 6;

      const headers = [
        'STT', 'Mã GV', 'Họ và Tên', 'Chức Vụ',
        'Lương Cơ Bản (đ)', 'Ngày Chuẩn', 'Lương / Ngày (đ)',
        'Thưởng Đi Lại (đ)', 'Chế Độ Cơm', 'Khung Giờ HĐ', 'Ghi Chú Hợp Đồng'
      ];

      const hRow = sheet.getRow(4);
      hRow.height = 28;
      headers.forEach((h, i) => {
        const cell = hRow.getCell(i + 1);
        cell.value = h;
        cell.font = { name: S.fontFamily, size: 10, bold: true, color: { argb: S.colors.white } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: S.colors.primaryNavy } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = this.getThinBorder();
      });

      employeeList.forEach((emp, idx) => {
        const row = sheet.getRow(idx + 5);
        row.height = 22;

        const isFixed = emp.salary_type === 'FIXED';
        const nowRef = new Date();
        const stdDays = isFixed ? utils.calcStandardWorkDays(emp, nowRef.getMonth() + 1, nowRef.getFullYear(), 26) : 0;
        const baseSal = isFixed ? parseFloat(emp.base_salary || 0) : 0;
        const dailyRate = (isFixed && stdDays > 0) ? Math.round(baseSal / stdDays) : 0;
        const travelPay = parseFloat(emp.travel_allowance || 0);
        const lunchStr = isFixed ? (emp.has_lunch_allowance == 1 ? 'Có (25k/ngày)' : 'Không hưởng') : '-';

        const values = [
          idx + 1,
          emp.employee_code || '',
          emp.full_name || '',
          emp.position || '',
          isFixed ? baseSal : parseFloat(emp.hourly_rate || 0),
          isFixed ? stdDays : '-',
          isFixed ? dailyRate : '-',
          travelPay > 0 ? travelPay : 0,
          lunchStr,
          emp.time_frame || '-',
          emp.notes || ''
        ];

        values.forEach((v, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.value = v;
          cell.font = { name: S.fontFamily, size: 9.5 };
          cell.border = this.getThinBorder();

          if (cIdx === 0 || cIdx === 1 || cIdx === 5 || cIdx === 8) {
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          } else if (cIdx === 4 || cIdx === 6 || cIdx === 7) {
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
            if (typeof v === 'number') {
              cell.numFmt = '#,##0 "₫"';
            }
          } else {
            cell.alignment = { vertical: 'middle', horizontal: 'left' };
          }

          if (cIdx === 1) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.primaryBlue } };
          } else if (cIdx === 2) {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true };
          } else if (cIdx === 6 && typeof v === 'number') {
            cell.font = { name: S.fontFamily, size: 9.5, bold: true, color: { argb: S.colors.primaryNavy } };
          }
        });
      });

      const colWidths = [6, 12, 26, 20, 18, 14, 16, 16, 15, 20, 25];
      colWidths.forEach((w, i) => {
        sheet.getColumn(i + 1).width = w;
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const filename = `Danh_Sach_Nhan_Su_HappyKids_${branchId === 1 ? 'CangLong' : 'TanNhut'}.xlsx`;

      saveAs(blob, filename);
      utils.showToast('Xuất file Excel danh sách nhân sự thành công!', 'success');
    } catch (err) {
      console.error('Lỗi xuất Excel nhân sự:', err);
      utils.showToast('Lỗi khi xuất file Excel nhân sự', 'error');
    }
  }
};
