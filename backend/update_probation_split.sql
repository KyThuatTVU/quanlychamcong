-- ============================================================================
-- HAPPYKIDS HRM - CẬP NHẬT CSDL LÊN HOST (BYETHOST / XAMPP)
-- Chức năng: Tự động tính 2 bảng lương Thử việc -> Chính thức
-- An toàn: KHÔNG xóa dữ liệu cũ, không cần quyền CREATE PROCEDURE,
--          chạy lại nhiều lần không báo lỗi (MariaDB 10+ / Byethost / XAMPP).
-- ============================================================================

SET NAMES utf8mb4;

-- 1. Bổ sung cột cho bảng `employees`
ALTER TABLE `employees`
  ADD COLUMN IF NOT EXISTS `probation_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương thử việc' AFTER `base_salary`,
  ADD COLUMN IF NOT EXISTS `official_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chính thức' AFTER `probation_salary`,
  ADD COLUMN IF NOT EXISTS `probation_hourly_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca thử việc' AFTER `official_salary`,
  ADD COLUMN IF NOT EXISTS `official_hourly_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chính thức' AFTER `probation_hourly_rate`,
  ADD COLUMN IF NOT EXISTS `probation_boarding_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú thử việc' AFTER `boarding_allowance`,
  ADD COLUMN IF NOT EXISTS `official_boarding_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú chính thức' AFTER `probation_boarding_rate`,
  ADD COLUMN IF NOT EXISTS `probation_end_date` DATE NULL COMMENT 'Ngày kết thúc thử việc (chính thức từ ngày hôm sau)' AFTER `start_date`;

-- 2. Bổ sung cột tách 2 bảng lương cho bảng `monthly_payroll`
ALTER TABLE `monthly_payroll`
  ADD COLUMN IF NOT EXISTS `probation_days_x` DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày công X thử việc' AFTER `total_days_x`,
  ADD COLUMN IF NOT EXISTS `official_days_x` DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày công X chính thức' AFTER `probation_days_x`,
  ADD COLUMN IF NOT EXISTS `probation_ot_count` DECIMAL(5,2) DEFAULT 0 COMMENT 'Số ca tăng ca thử việc' AFTER `ot_count`,
  ADD COLUMN IF NOT EXISTS `official_ot_count` DECIMAL(5,2) DEFAULT 0 COMMENT 'Số ca tăng ca chính thức' AFTER `probation_ot_count`,
  ADD COLUMN IF NOT EXISTS `probation_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương thử việc' AFTER `base_salary`,
  ADD COLUMN IF NOT EXISTS `official_salary` DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chính thức' AFTER `probation_salary`,
  ADD COLUMN IF NOT EXISTS `probation_hourly_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca thử việc' AFTER `official_salary`,
  ADD COLUMN IF NOT EXISTS `official_hourly_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chính thức' AFTER `probation_hourly_rate`,
  ADD COLUMN IF NOT EXISTS `probation_slots` DECIMAL(6,2) DEFAULT 0 COMMENT 'Số ca dạy thử việc' AFTER `total_slots`,
  ADD COLUMN IF NOT EXISTS `official_slots` DECIMAL(6,2) DEFAULT 0 COMMENT 'Số ca dạy chính thức' AFTER `probation_slots`,
  ADD COLUMN IF NOT EXISTS `probation_boarding_days` INT(11) DEFAULT 0 COMMENT 'Số buổi bán trú thử việc' AFTER `total_boarding_days`,
  ADD COLUMN IF NOT EXISTS `official_boarding_days` INT(11) DEFAULT 0 COMMENT 'Số buổi bán trú chính thức' AFTER `probation_boarding_days`,
  ADD COLUMN IF NOT EXISTS `probation_boarding_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú thử việc' AFTER `official_hourly_rate`,
  ADD COLUMN IF NOT EXISTS `official_boarding_rate` DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú chính thức' AFTER `probation_boarding_rate`,
  ADD COLUMN IF NOT EXISTS `probation_end_date` DATE NULL COMMENT 'Ngày kết thúc thử việc áp dụng cho kỳ lương' AFTER `official_boarding_rate`;

-- 3. Đồng bộ mốc thử việc -> chính thức cho Cô Kim Hương (chỉ áp dụng nếu chưa nhập ngày)
--    Vào làm 19/10/2026 -> Thử việc 01/11 - 19/11 (100k/ca) -> Chính thức 20/11 - 30/11 (120k/ca)
UPDATE `employees`
SET `start_date` = '2026-10-19',
    `probation_end_date` = '2026-11-19',
    `probation_hourly_rate` = CASE WHEN COALESCE(`probation_hourly_rate`, 0) > 0 THEN `probation_hourly_rate` ELSE 100000.00 END,
    `official_hourly_rate` = CASE WHEN COALESCE(`official_hourly_rate`, 0) > 0 THEN `official_hourly_rate` ELSE 120000.00 END
WHERE (`id` = 15 OR `employee_code` = 'GV014_GIO' OR LOWER(`full_name`) LIKE '%kim hương%')
  AND `start_date` IS NULL
  AND `probation_end_date` IS NULL;
