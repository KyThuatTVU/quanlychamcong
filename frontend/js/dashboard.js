/**
 * LOGIC TRANG DASHBOARD TỔNG QUAN — WARM BOTANICAL TEAL & CREAM
 */

let weeklyChartInstance = null;

document.addEventListener('DOMContentLoaded', async () => {
  await auth.checkSession();
  utils.initIcons();
  utils.initSidebarToggle();

  initLiveClock();

  const branchSelect = document.getElementById('sidebar-branch-select');
  const currentBranchId = utils.getCurrentBranchId();
  if (branchSelect) {
    branchSelect.value = currentBranchId;
    branchSelect.addEventListener('change', (e) => {
      utils.setCurrentBranchId(e.target.value);
      loadDashboardData();
    });
  }

  document.getElementById('btn-logout')?.addEventListener('click', () => auth.logout());

  await loadDashboardData();
});

function initLiveClock() {
  const clockEl = document.getElementById('live-clock');
  const dateEl = document.getElementById('current-date-text');

  const update = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('vi-VN', { hour12: false });
    const dateStr = now.toLocaleDateString('vi-VN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    if (clockEl) clockEl.textContent = timeStr;
    if (dateEl) dateEl.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  };
  update();
  setInterval(update, 1000);
}

async function loadDashboardData() {
  const branchId = utils.getCurrentBranchId();
  const branchName = branchId === 1 ? 'Chi nhánh Càng Long' : 'Chi nhánh Tân Nhựt';
  const pageTitle = document.getElementById('page-branch-title');
  if (pageTitle) pageTitle.textContent = branchName;

  // Cập nhật công chuẩn thực tế của tháng hiện tại
  const now = new Date();
  const curM = now.getMonth() + 1;
  const curY = now.getFullYear();
  const calInfo = utils.getMonthCalendarInfo(curM, curY);
  const stdEl = document.getElementById('stat-standard-days');
  const stdDescEl = document.getElementById('stat-standard-desc');
  if (stdEl) stdEl.textContent = calInfo.offSunDays;
  if (stdDescEl) stdDescEl.textContent = `Tháng ${curM}/${curY} (Nghỉ CN)`;

  // Lấy danh sách giáo viên
  const res = await api.get('employees.php', { branch_id: branchId });
  const tbody = document.getElementById('quick-employee-tbody');

  if (res.status === 'success' && res.data) {
    const employees = res.data.filter(e => e.status !== 'RESIGNED');
    const fixedCount = employees.filter(e => e.salary_type === 'FIXED').length;
    const hourlyCount = employees.filter(e => e.salary_type === 'HOURLY').length;

    document.getElementById('stat-total-emp').textContent = employees.length;
    document.getElementById('stat-fixed-emp').textContent = fixedCount;
    document.getElementById('stat-hourly-emp').textContent = hourlyCount;

    if (employees.length === 0) {
      tbody.innerHTML = `
        <tr><td colspan="6">
          <div class="hk-empty-state">
            <div class="hk-empty-state__title">Chưa có giáo viên nào</div>
            <div class="hk-empty-state__desc">Vào mục Hồ sơ giáo viên để thêm nhân sự cho cơ sở này.</div>
          </div>
        </td></tr>`;
    } else {
      tbody.innerHTML = employees.map(emp => {
        const isFixed = emp.salary_type === 'FIXED';
        const isDual = isFixed && emp.has_hourly_work == 1;
        const salaryDisplay = isDual
          ? `${utils.formatCurrency(emp.base_salary)} + ${utils.formatCurrency(emp.hourly_rate || 150000)}/ca`
          : (isFixed
              ? `${utils.formatCurrency(emp.base_salary)}/tháng`
              : `${utils.formatCurrency(emp.hourly_rate)}/ca`);
        const typeBadge = isDual
          ? `<span class="badge badge-info">Cứng + Giờ</span>`
          : (isFixed
              ? `<span class="badge badge-success">Lương cứng</span>`
              : `<span class="badge badge-warning">Lương giờ</span>`);

        return `
          <tr>
            <td>
              <div class="hk-table__person">
                <div class="hk-avatar">${utils.escapeHtml(utils.getInitials(emp.full_name))}</div>
                <div class="hk-table__person-meta">
                  <span class="hk-table__person-name">${utils.escapeHtml(emp.full_name)}</span>
                  <span class="hk-table__person-sub">${utils.escapeHtml(emp.employee_code)}${emp.phone ? ' · ' + utils.escapeHtml(emp.phone) : ''}</span>
                </div>
              </div>
            </td>
            <td class="hk-col-mobile-hide">${utils.escapeHtml(emp.position || '-')}</td>
            <td class="hk-col-mobile-hide">${utils.escapeHtml(emp.phone || '-')}</td>
            <td>${typeBadge}</td>
            <td><strong style="font-variant-numeric: tabular-nums;">${salaryDisplay}</strong></td>
            <td style="text-align: right;">
              <a href="cham-cong" class="btn btn-hk-outline btn-sm" title="Vào chấm công">
                <i data-lucide="calendar-check"></i> <span class="hide-mobile">Chấm công</span>
              </a>
            </td>
          </tr>
        `;
      }).join('');
    }
    utils.initIcons();
  } else {
    tbody.innerHTML = `<tr><td colspan="6"><div class="hk-empty-state"><div class="hk-empty-state__title" style="color: var(--hk-danger);">Lỗi tải dữ liệu: ${utils.escapeHtml(res.message)}</div></div></td></tr>`;
  }

  // Nạp biểu đồ chuyên cần 7 ngày gần nhất đồng bộ màu thương hiệu (Chapter 5.2)
  await loadWeeklyAttendanceChart(branchId, curM, curY);
}

async function loadWeeklyAttendanceChart(branchId, month, year) {
  const canvas = document.getElementById('weekly-attendance-chart');
  if (!canvas || typeof Chart === 'undefined') return;

  const res = await api.get('attendance.php', {
    branch_id: branchId,
    salary_type: 'FIXED',
    month,
    year
  });

  const labels = [];
  const presentData = [];
  const absentData = [];
  const today = new Date();
  const shortDays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const employees = (res.status === 'success' && res.data && Array.isArray(res.data.employees)) ? res.data.employees : [];

  for (let i = 6; i >= 0; i--) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const d = dt.getDate();
    const m = dt.getMonth() + 1;
    labels.push(`${shortDays[dt.getDay()]} ${d}/${m}`);

    let pCount = 0;
    let aCount = 0;
    if (m === month && dt.getFullYear() === year) {
      employees.forEach(emp => {
        const att = emp.attendance_days ? emp.attendance_days[d] : null;
        if (!att) return;
        const sym = String(att.work_symbol || att.salary_symbol || '').trim().toUpperCase();
        if (sym.startsWith('X') || sym.startsWith('0.5') || sym.startsWith('L') || sym === 'CT' || sym === 'TC') {
          pCount++;
        } else if (sym === 'P' || sym === 'K' || sym === 'THIẾU') {
          aCount++;
        }
      });
    }
    presentData.push(pCount);
    absentData.push(aCount);
  }

  if (weeklyChartInstance) {
    weeklyChartInstance.destroy();
  }

  weeklyChartInstance = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Có mặt',
          data: presentData,
          backgroundColor: '#1E9482',
          borderRadius: 5,
          maxBarThickness: 26,
          stack: 's1'
        },
        {
          label: 'Vắng / Phép',
          data: absentData,
          backgroundColor: '#F59E0B',
          borderRadius: 5,
          maxBarThickness: 26,
          stack: 's1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { font: { family: 'Quicksand', size: 11 }, color: '#6b7b76' }
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: 'rgba(32, 48, 44, 0.07)' },
          ticks: { precision: 0, font: { family: 'Quicksand', size: 11 }, color: '#6b7b76' }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            boxWidth: 8,
            font: { family: 'Quicksand', size: 12, weight: '600' },
            color: '#45564f'
          }
        },
        tooltip: {
          backgroundColor: '#0B4239',
          padding: 10,
          cornerRadius: 8,
          titleFont: { family: 'Quicksand', weight: '600' },
          bodyFont: { family: 'Quicksand' }
        }
      }
    }
  });
}
