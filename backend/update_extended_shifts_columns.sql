-- =========================================================================
-- CHỈ THÊM / SỬA CỘT MỚI (TUYỆT ĐỐI KHÔNG CẬP NHẬT DỮ LIỆU CŨ)
-- Chức năng: Mở rộng ca & Lương chuẩn Bán trú chia ngày chuẩn (hỗ trợ 0.5 ngày)
-- Lưu ý: Dùng IF NOT EXISTS (tương thích MariaDB / XAMPP) để chạy lại không báo lỗi #1060
-- =========================================================================

-- 1. Bảng employees
ALTER TABLE `employees`
  ADD COLUMN IF NOT EXISTS `has_extended_shifts` TINYINT(1) DEFAULT 0 COMMENT '1 = Mở rộng ca (Làm thêm bán trú & luân chuyển ca Sáng/Chiều/Tối)' AFTER `has_hourly_work`,
  ADD COLUMN IF NOT EXISTS `boarding_base_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chuẩn Bán trú theo tháng (tự chia ngày công chuẩn từng tháng)' AFTER `boarding_allowance`,
  ADD COLUMN IF NOT EXISTS `morning_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca sáng riêng khi luân chuyển ca (0 = dùng đơn giá mặc định)' AFTER `hourly_rate`,
  ADD COLUMN IF NOT EXISTS `evening_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chiều/tối riêng khi luân chuyển ca (0 = dùng đơn giá mặc định)' AFTER `morning_rate`;

-- 2. Bảng daily_attendance
ALTER TABLE `daily_attendance`
  ADD COLUMN IF NOT EXISTS `boarding_unit` DECIMAL(3,1) DEFAULT 0.0 COMMENT 'Số ngày/buổi bán trú trong ngày (0, 0.5, 1.0)' AFTER `has_boarding`;

-- 3. Bảng monthly_payroll
ALTER TABLE `monthly_payroll`
  ADD COLUMN IF NOT EXISTS `boarding_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú quy đổi theo ngày/buổi cho kỳ lương' AFTER `evening_rate`,
  ADD COLUMN IF NOT EXISTS `boarding_base_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chuẩn Bán trú theo tháng áp dụng cho kỳ lương' AFTER `boarding_rate`,
  ADD COLUMN IF NOT EXISTS `boarding_std_days` DECIMAL(4,1) DEFAULT 0 COMMENT 'Ngày công chuẩn dùng chia lương Bán trú kỳ lương (0 = tự động theo lịch)' AFTER `boarding_base_salary`,
  MODIFY COLUMN `total_boarding_days` DECIMAL(5,1) DEFAULT 0 COMMENT 'Tổng số ngày/buổi bán trú (hỗ trợ 0.5)',
  MODIFY COLUMN `probation_boarding_days` DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày/buổi bán trú thử việc',
  MODIFY COLUMN `official_boarding_days` DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày/buổi bán trú chính thức';
