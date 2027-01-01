<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/work_days.php';
require_once __DIR__ . '/Employee.php';

class Payroll {
    private PDO $db;

    public function __construct() {
        $this->db = Database::getConnection();
        $this->ensureSchema();
    }

    private function ensureSchema(): void {
        static $checked = false;
        if ($checked) return;
        $checked = true;

        // Đảm bảo schema bảng employees (bao gồm cột std_days_mode) đã được cập nhật trước khi JOIN
        new Employee();

        try {
            $cols = $this->db->query("SHOW COLUMNS FROM monthly_payroll")->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array('standard_work_days', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN standard_work_days DECIMAL(4,1) DEFAULT 26.0 COMMENT 'Ngày chuẩn áp dụng' AFTER total_boarding_days");
            }
            if (!in_array('daily_salary_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN daily_salary_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương / ngày' AFTER salary_by_days");
            }
            if (!in_array('travel_allowance', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN travel_allowance DECIMAL(12,2) DEFAULT 0 COMMENT 'Thưởng đi lại' AFTER lunch_allowance");
            }
            if (!in_array('director_review', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN director_review TEXT NULL COMMENT 'Nhận xét của Giám đốc' AFTER note");
            }
            if (!in_array('efficiency_bonus', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN efficiency_bonus DECIMAL(12,2) DEFAULT 0 COMMENT 'Thưởng hiệu quả công việc' AFTER attendance_allowance");
            }
            if (!in_array('probation_salary', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương thử việc' AFTER base_salary");
            }
            if (!in_array('official_salary', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chính thức' AFTER probation_salary");
            }
            if (!in_array('uniform_fee', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN uniform_fee DECIMAL(12,2) DEFAULT 0 COMMENT 'Tiền áo (khấu trừ tháng 11 cho Ý, Thư)' AFTER deductions");
            }
            if (!in_array('substitute_days', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN substitute_days DECIMAL(4,1) DEFAULT 0 COMMENT 'Số ngày dạy thế (tháng 11 cho Linh, +1x để thành x2)' AFTER total_days_x");
            }
            if (!in_array('probation_days_x', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_days_x DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày công X thử việc' AFTER total_days_x");
            }
            if (!in_array('official_days_x', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_days_x DECIMAL(5,1) DEFAULT 0 COMMENT 'Số ngày công X chính thức' AFTER probation_days_x");
            }
            if (!in_array('probation_ot_count', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_ot_count DECIMAL(5,2) DEFAULT 0 COMMENT 'Số ca tăng ca thử việc' AFTER ot_count");
            }
            if (!in_array('official_ot_count', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_ot_count DECIMAL(5,2) DEFAULT 0 COMMENT 'Số ca tăng ca chính thức' AFTER probation_ot_count");
            }
            if (!in_array('substitute_pay', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN substitute_pay DECIMAL(12,2) DEFAULT 0 COMMENT 'Tiền cộng thêm dạy thế (tháng 11 cho Linh)' AFTER salary_by_days");
            }
            if (!in_array('std_days_manual', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN std_days_manual TINYINT(1) DEFAULT 0 COMMENT '1 = chỉnh tay ngày chuẩn tháng này, 0 = tự động theo lịch' AFTER standard_work_days");
            }
            if (!in_array('probation_hourly_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_hourly_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca thử việc' AFTER official_salary");
            }
            if (!in_array('official_hourly_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_hourly_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chính thức' AFTER probation_hourly_rate");
            }
            if (!in_array('probation_slots', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_slots DECIMAL(6,2) DEFAULT 0 COMMENT 'Số ca dạy thử việc' AFTER total_slots");
            }
            if (!in_array('official_slots', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_slots DECIMAL(6,2) DEFAULT 0 COMMENT 'Số ca dạy chính thức' AFTER probation_slots");
            }
            if (!in_array('probation_boarding_days', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_boarding_days INT(11) DEFAULT 0 COMMENT 'Số buổi bán trú thử việc' AFTER total_boarding_days");
            }
            if (!in_array('official_boarding_days', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_boarding_days INT(11) DEFAULT 0 COMMENT 'Số buổi bán trú chính thức' AFTER probation_boarding_days");
            }
            if (!in_array('probation_boarding_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_boarding_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú thử việc' AFTER official_hourly_rate");
            }
            if (!in_array('official_boarding_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN official_boarding_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú chính thức' AFTER probation_boarding_rate");
            }
            if (!in_array('probation_end_date', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN probation_end_date DATE NULL COMMENT 'Ngày kết thúc thử việc áp dụng cho kỳ lương' AFTER official_boarding_rate");
            }
            if (!in_array('hourly_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN hourly_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca áp dụng riêng cho kỳ lương' AFTER official_hourly_rate");
            }
            if (!in_array('morning_slots', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN morning_slots DECIMAL(6,2) DEFAULT NULL COMMENT 'Số ca sáng lưu riêng theo kỳ lương' AFTER official_slots");
            }
            if (!in_array('evening_slots', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN evening_slots DECIMAL(6,2) DEFAULT NULL COMMENT 'Số ca chiều & tối lưu riêng theo kỳ lương' AFTER morning_slots");
            }
            if (!in_array('morning_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN morning_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca sáng áp dụng riêng cho kỳ lương' AFTER hourly_rate");
            }
            if (!in_array('evening_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN evening_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chiều/tối áp dụng riêng cho kỳ lương' AFTER morning_rate");
            }
            if (!in_array('boarding_rate', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN boarding_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú áp dụng riêng cho kỳ lương' AFTER evening_rate");
            }
            if (!in_array('boarding_base_salary', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN boarding_base_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chuẩn Bán trú theo tháng áp dụng cho kỳ lương' AFTER boarding_rate");
            }
            if (!in_array('boarding_std_days', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN boarding_std_days DECIMAL(4,1) DEFAULT 0 COMMENT 'Ngày công chuẩn dùng chia lương Bán trú kỳ lương (0 = tự động theo lịch)' AFTER boarding_base_salary");
            }
            if (!in_array('custom_items', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN custom_items TEXT NULL COMMENT 'JSON các thành phần lương tùy chỉnh thêm (phát sinh, phụ cấp, khấu trừ)' AFTER uniform_fee");
            }
            if (!in_array('paid_at', $cols)) {
                $this->db->exec("ALTER TABLE monthly_payroll ADD COLUMN paid_at DATETIME NULL COMMENT 'Thời điểm đánh dấu đã chuyển khoản lương' AFTER status");
            }
            // Bảng khóa kỳ lương theo từng cơ sở & tháng/năm
            $this->db->exec("
                CREATE TABLE IF NOT EXISTS payroll_period_locks (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    branch_id INT NOT NULL,
                    month TINYINT NOT NULL,
                    year SMALLINT NOT NULL,
                    is_locked TINYINT(1) NOT NULL DEFAULT 1,
                    locked_by VARCHAR(120) NULL,
                    locked_at DATETIME NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_lock_branch_period (branch_id, month, year)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
            // Đảm bảo số ca, tăng ca và số buổi bán trú hỗ trợ số thập phân (ví dụ 0.67 ca, 0.5 buổi bán trú)
            $this->db->exec("ALTER TABLE monthly_payroll MODIFY COLUMN ot_count DECIMAL(5,2) DEFAULT 0 COMMENT 'Số ca tăng ca'");
            $this->db->exec("ALTER TABLE monthly_payroll MODIFY COLUMN total_slots DECIMAL(6,2) DEFAULT 0 COMMENT 'Tổng số ca dạy'");
            $this->db->exec("ALTER TABLE monthly_payroll MODIFY COLUMN total_boarding_days DECIMAL(5,1) DEFAULT 0 COMMENT 'Tổng số buổi bán trú (hỗ trợ 0.5)'");
            $this->db->exec("ALTER TABLE monthly_payroll MODIFY COLUMN probation_boarding_days DECIMAL(5,1) DEFAULT 0 COMMENT 'Số buổi bán trú thử việc'");
            $this->db->exec("ALTER TABLE monthly_payroll MODIFY COLUMN official_boarding_days DECIMAL(5,1) DEFAULT 0 COMMENT 'Số buổi bán trú chính thức'");
        } catch (Throwable $e) {}
    }

    /**
     * Nhận diện hồ sơ Cô Ngọc (Nguyễn Huỳnh Mỹ Ngọc - GV010 Càng Long)
     */
    public static function isCoNgoc(array $emp): bool {
        $id = (int)($emp['employee_id'] ?? $emp['id'] ?? 0);
        if ($id === 11) return true;
        $code = strtoupper(trim((string)($emp['employee_code'] ?? '')));
        $name = mb_strtolower(trim((string)($emp['full_name'] ?? '')), 'UTF-8');
        if ($code === 'GV010' && strpos($name, 'ngọc') !== false) return true;
        if (strpos($name, 'mỹ ngọc') !== false || strpos($name, 'cô ngọc') !== false) return true;
        return false;
    }

    /**
     * Chuẩn hóa danh sách thành phần lương tùy chỉnh (VD: Phát sinh, Chuyên cần thêm, Khấu trừ thêm...)
     */
    public static function parseCustomItems($raw): array {
        if (is_string($raw)) {
            $trimmed = trim($raw);
            if ($trimmed === '' || $trimmed === 'null') return [];
            $decoded = json_decode($trimmed, true);
            $arr = is_array($decoded) ? $decoded : [];
        } elseif (is_array($raw)) {
            $arr = $raw;
        } else {
            return [];
        }

        $out = [];
        foreach ($arr as $item) {
            if (!is_array($item)) continue;
            $name = trim((string)($item['name'] ?? ''));
            if ($name === '') continue;
            $type = (($item['type'] ?? 'add') === 'deduct') ? 'deduct' : 'add';
            $amount = max(0.0, round((float)($item['amount'] ?? 0)));
            $out[] = [
                'name' => $name,
                'type' => $type,
                'amount' => $amount
            ];
        }
        return $out;
    }

    public static function sumCustomItems(array $items): array {
        $add = 0.0;
        $deduct = 0.0;
        foreach ($items as $item) {
            $amt = max(0.0, (float)($item['amount'] ?? 0));
            if (($item['type'] ?? 'add') === 'deduct') {
                $deduct += $amt;
            } else {
                $add += $amt;
            }
        }
        return ['add' => $add, 'deduct' => $deduct];
    }

    public static function encodeCustomItems($raw): string {
        $items = self::parseCustomItems($raw);
        return json_encode($items, JSON_UNESCAPED_UNICODE);
    }

    /**
     * Nhận diện hồ sơ Cô Vui (Bùi Thị Vui - GV007 Tân Nhựt, vào làm 21/10/2026)
     */
    public static function isCoVui(array $emp): bool {
        $id = (int)($emp['employee_id'] ?? $emp['id'] ?? 0);
        if ($id === 22) return true;
        $code = strtoupper(trim((string)($emp['employee_code'] ?? '')));
        $branchId = (int)($emp['branch_id'] ?? 0);
        if ($branchId === 2 && $code === 'GV007') return true;
        $name = mb_strtolower(trim((string)($emp['full_name'] ?? '')), 'UTF-8');
        return (strpos($name, 'bùi thị vui') !== false || ($code === 'GV007' && strpos($name, 'vui') !== false));
    }

    /**
     * Xác định số ngày công chuẩn dùng để chia Lương chuẩn Bán trú tháng cho giáo viên làm thêm bán trú.
     * - Ưu tiên số ngày chuẩn lưu riêng theo kỳ ($explicitStdDays > 0).
     * - Nếu không truyền/bằng 0 -> tự động tính theo lịch thực tế tháng/năm & chế độ nghỉ (mặc định nghỉ CN: T11=25, T12=27).
     */
    public static function resolveBoardingStdDays(array $emp, int $month, int $year, float $explicitStdDays = 0.0, float $branchFallback = 26.0): float {
        if ($explicitStdDays > 0) {
            return round($explicitStdDays, 1);
        }
        if ($month > 0 && $year > 0) {
            $std = WorkDaysHelper::calculateForEmployee($emp, $month, $year, $branchFallback);
            if ($std > 0) {
                return round($std, 1);
            }
        }
        return $branchFallback > 0 ? round($branchFallback, 1) : 26.0;
    }

    /**
     * Tính tiền làm thêm Bán trú theo 1 trong 2 chế độ:
     * 1) Lương chuẩn Bán trú tháng ($boardingBaseSalary > 0):
     *    Tiền BT = (Lương chuẩn BT tháng / Ngày công chuẩn tháng) * Số ngày bán trú thực tế
     *    (Nếu số ngày thực tế == ngày công chuẩn -> nhận tròn đúng 100% Lương chuẩn BT tháng, không lệch làm tròn)
     * 2) Đơn giá cố định theo buổi ($boardingBaseSalary == 0):
     *    Tiền BT = Số buổi bán trú * Đơn giá / buổi
     */
    public static function computeBoardingPay(
        float $boardingDays,
        float $boardingBaseSalary,
        float $boardingStdDays,
        float $flatBoardingRate
    ): array {
        $days = max(0.0, round($boardingDays, 1));
        $base = max(0.0, round($boardingBaseSalary));

        if ($base > 0) {
            $std = $boardingStdDays > 0 ? round($boardingStdDays, 1) : 26.0;
            $dailyRate = round($base / $std, 2);
            if ($days <= 0) {
                $pay = 0.0;
            } elseif (abs($days - $std) < 0.01) {
                $pay = $base;
            } else {
                $pay = round(($base / $std) * $days);
            }
            return [
                'mode' => 'MONTHLY_BASE',
                'boarding_base_salary' => $base,
                'boarding_std_days' => $std,
                'effective_boarding_rate' => $dailyRate,
                'boarding_pay' => $pay
            ];
        }

        $rate = max(0.0, round($flatBoardingRate, 2));
        $pay = round($days * $rate);
        return [
            'mode' => 'FLAT_SESSION',
            'boarding_base_salary' => 0.0,
            'boarding_std_days' => 0.0,
            'effective_boarding_rate' => $rate,
            'boarding_pay' => $pay
        ];
    }

    /**
     * Xác định cấu hình tách giai đoạn Thử việc / Chính thức cho giáo viên lương theo giờ (HOURLY)
     * Hỗ trợ tổng quát cho mọi nhân viên: chỉ cần chọn Ngày vào làm + Đơn giá thử việc + Đơn giá chính thức
     * (tự tính ngày kết thúc thử việc = ngày vào làm + 1 tháng, chính thức từ ngày hôm sau).
     * VD: Cô Kim Hương vào 19/10 -> TV 01/11–19/11 (100k), CT 20/11–30/11 (120k).
     * VD: Cô Vui vào 21/10 -> TV 01/11–21/11 (120k/ca, 270k/BT), CT 22/11–30/11 (150k/ca, 350k/BT).
     */
    public static function resolveHourlyProbationConfig(array $emp, array $config = [], int $month = 0, int $year = 0, bool $preferEmployeeProfile = false): array {
        $isVui = self::isCoVui($emp);
        $defaultRate = (float)($emp['emp_hourly_rate'] ?? $emp['hourly_rate'] ?? ($config['default_slot_rate'] ?? 120000));
        if ($defaultRate <= 0) $defaultRate = 120000.0;
        $defaultBoardRate = (float)($emp['emp_boarding_allowance'] ?? $emp['boarding_allowance'] ?? 0);

        if ($preferEmployeeProfile) {
            $probHourly = (float)($emp['emp_probation_hourly_rate'] ?? $emp['probation_hourly_rate'] ?? 0);
            $offHourly = (float)($emp['emp_official_hourly_rate'] ?? $emp['official_hourly_rate'] ?? 0);
            $probBoard = (float)($emp['emp_probation_boarding_rate'] ?? $emp['probation_boarding_rate'] ?? 0);
            $offBoard = (float)($emp['emp_official_boarding_rate'] ?? $emp['official_boarding_rate'] ?? 0);
            $probEndDate = trim((string)($emp['emp_probation_end_date'] ?? $emp['probation_end_date'] ?? ''));
        } else {
            $probHourly = (float)($emp['probation_hourly_rate'] ?? $emp['emp_probation_hourly_rate'] ?? 0);
            $offHourly = (float)($emp['official_hourly_rate'] ?? $emp['emp_official_hourly_rate'] ?? 0);
            $probBoard = (float)($emp['probation_boarding_rate'] ?? $emp['emp_probation_boarding_rate'] ?? 0);
            $offBoard = (float)($emp['official_boarding_rate'] ?? $emp['emp_official_boarding_rate'] ?? 0);
            $probEndDate = trim((string)($emp['emp_probation_end_date'] ?? $emp['probation_end_date'] ?? ''));
            if ($probEndDate === '') {
                $probEndDate = trim((string)($emp['probation_end_date'] ?? ''));
            }
        }
        $startDate = trim((string)($emp['start_date'] ?? $emp['emp_start_date'] ?? ''));

        if ($isVui) {
            if ($startDate === '') $startDate = '2026-10-21';
            if ($probEndDate === '') $probEndDate = '2026-11-21';
            if ($probHourly <= 0) $probHourly = 120000.0;
            if ($offHourly <= 0) $offHourly = 150000.0;
            if ($probBoard <= 0) $probBoard = 270000.0;
            if ($offBoard <= 0) $offBoard = 350000.0;
        } else {
            // Với mọi giáo viên HOURLY: nếu nhập đơn giá TV và CT khác nhau & có start_date mà chưa điền probation_end_date -> tự tính +1 tháng
            if ($probHourly > 0 && $offHourly <= 0) {
                $offHourly = $defaultRate;
            }
            if ($probBoard > 0 && $offBoard <= 0) {
                $offBoard = $defaultBoardRate;
            }
            $hasRateDiff = ($probHourly > 0 && $offHourly > 0 && abs($probHourly - $offHourly) > 0.01)
                        || ($probBoard > 0 && $offBoard > 0 && abs($probBoard - $offBoard) > 0.01);
            if ($probEndDate === '' && $hasRateDiff && $startDate !== '') {
                $computedEnd = WorkDaysHelper::addOneMonth($startDate);
                if ($computedEnd !== null) {
                    $probEndDate = $computedEnd;
                }
            }
            if ($probEndDate !== '') {
                if ($probHourly <= 0) $probHourly = $defaultRate;
                if ($offHourly <= 0) $offHourly = $defaultRate;
                if ($probBoard <= 0 && $offBoard <= 0) {
                    $probBoard = $defaultBoardRate;
                    $offBoard = $defaultBoardRate;
                }
            }
        }

        $hasActualDiff = $isVui
            || ($probHourly > 0 && $offHourly > 0 && abs($probHourly - $offHourly) > 0.01)
            || ($probBoard > 0 && $offBoard > 0 && abs($probBoard - $offBoard) > 0.01);

        if ($probEndDate === '' || !$hasActualDiff || $month <= 0 || $year <= 0) {
            return [
                'is_co_vui' => $isVui,
                'period_mode' => 'NONE',
                'has_probation_split' => false,
                'start_date' => $startDate,
                'probation_end_date' => $probEndDate ?: null,
                'official_start_date' => null,
                'probation_hourly_rate' => $probHourly,
                'official_hourly_rate' => $offHourly ?: $defaultRate,
                'probation_boarding_rate' => $probBoard,
                'official_boarding_rate' => $offBoard ?: $defaultBoardRate,
                'effective_hourly_rate' => $defaultRate,
                'effective_boarding_rate' => $defaultBoardRate,
                'probation_period_label' => '',
                'official_period_label' => ''
            ];
        }

        $monthStart = sprintf('%04d-%02d-01', $year, $month);
        $daysInMonth = (int)date('t', strtotime($monthStart));
        $monthEnd = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
        $officialStartDate = date('Y-m-d', strtotime($probEndDate . ' +1 day'));
        $probStartDisplay = ($startDate !== '' && $startDate > $monthStart && $startDate <= $probEndDate)
            ? $startDate
            : $monthStart;

        if ($monthEnd <= $probEndDate) {
            $periodMode = 'PROBATION_ONLY';
            $effectiveHourly = $probHourly;
            $effectiveBoarding = $probBoard;
            $probLabel = date('d/m', strtotime($probStartDisplay)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
            $offLabel = '';
        } elseif ($monthStart > $probEndDate) {
            $periodMode = 'OFFICIAL_ONLY';
            $effectiveHourly = $offHourly;
            $effectiveBoarding = $offBoard;
            $probLabel = '';
            $offLabel = date('d/m', strtotime($monthStart)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
        } else {
            $periodMode = 'SPLIT';
            $effectiveHourly = $offHourly;
            $effectiveBoarding = $offBoard;
            $probLabel = date('d/m', strtotime($probStartDisplay)) . ' – ' . date('d/m/Y', strtotime($probEndDate));
            $offLabel = date('d/m', strtotime($officialStartDate)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
        }

        return [
            'is_co_vui' => $isVui,
            'period_mode' => $periodMode,
            'has_probation_split' => ($periodMode === 'SPLIT'),
            'start_date' => $startDate,
            'probation_end_date' => $probEndDate,
            'official_start_date' => $officialStartDate,
            'probation_hourly_rate' => $probHourly,
            'official_hourly_rate' => $offHourly,
            'probation_boarding_rate' => $probBoard,
            'official_boarding_rate' => $offBoard,
            'effective_hourly_rate' => $effectiveHourly,
            'effective_boarding_rate' => $effectiveBoarding,
            'probation_period_label' => $probLabel,
            'official_period_label' => $offLabel
        ];
    }

    /**
     * Xác định cấu hình tách giai đoạn Thử việc / Chính thức cho giáo viên LƯƠNG CỨNG (FIXED)
     * Tổng quát cho mọi nhân viên có Ngày vào làm + Lương thử việc + Lương chính thức.
     */
    public static function resolveFixedProbationConfig(array $emp, array $config = [], int $month = 0, int $year = 0, bool $preferEmployeeProfile = false): array {
        $baseSal = (float)($emp['emp_base_salary'] ?? $emp['base_salary'] ?? 0);
        if ($preferEmployeeProfile) {
            $probSal = (float)($emp['emp_probation_salary'] ?? $emp['probation_salary'] ?? 0);
            $offSal = (float)($emp['emp_official_salary'] ?? $emp['official_salary'] ?? 0);
            $probEndDate = trim((string)($emp['emp_probation_end_date'] ?? $emp['probation_end_date'] ?? ''));
            $probOtRate = (float)($emp['emp_probation_hourly_rate'] ?? $emp['probation_hourly_rate'] ?? 0);
            $offOtRate = (float)($emp['emp_official_hourly_rate'] ?? $emp['official_hourly_rate'] ?? 0);
        } else {
            $probSal = (float)($emp['probation_salary'] ?? $emp['emp_probation_salary'] ?? 0);
            $offSal = (float)($emp['official_salary'] ?? $emp['emp_official_salary'] ?? 0);
            $probEndDate = trim((string)($emp['emp_probation_end_date'] ?? $emp['probation_end_date'] ?? ''));
            if ($probEndDate === '') {
                $probEndDate = trim((string)($emp['probation_end_date'] ?? ''));
            }
            $probOtRate = (float)($emp['probation_hourly_rate'] ?? $emp['emp_probation_hourly_rate'] ?? 0);
            $offOtRate = (float)($emp['official_hourly_rate'] ?? $emp['emp_official_hourly_rate'] ?? 0);
        }
        $startDate = trim((string)($emp['start_date'] ?? $emp['emp_start_date'] ?? ''));
        $defaultOtRate = (float)($emp['overtime_rate'] ?? $emp['emp_overtime_rate'] ?? ($config['default_ot_rate'] ?? 120000));
        if ($defaultOtRate <= 0) $defaultOtRate = 120000.0;

        if ($offSal <= 0) $offSal = $baseSal;
        $hasSalDiff = ($probSal > 0 && $offSal > 0 && abs($probSal - $offSal) > 0.01);

        if ($probEndDate === '' && $hasSalDiff && $startDate !== '') {
            $computedEnd = WorkDaysHelper::addOneMonth($startDate);
            if ($computedEnd !== null) {
                $probEndDate = $computedEnd;
            }
        }

        if ($probOtRate <= 0) $probOtRate = $defaultOtRate;
        if ($offOtRate <= 0) $offOtRate = $defaultOtRate;

        if ($probEndDate === '' || !$hasSalDiff || $month <= 0 || $year <= 0) {
            return [
                'period_mode' => 'NONE',
                'has_probation_split' => false,
                'start_date' => $startDate,
                'probation_end_date' => $probEndDate ?: null,
                'official_start_date' => null,
                'probation_salary' => $probSal,
                'official_salary' => $offSal,
                'effective_base_salary' => $baseSal > 0 ? $baseSal : $offSal,
                'probation_ot_rate' => $probOtRate,
                'official_ot_rate' => $offOtRate,
                'effective_ot_rate' => $defaultOtRate,
                'probation_period_label' => '',
                'official_period_label' => ''
            ];
        }

        $monthStart = sprintf('%04d-%02d-01', $year, $month);
        $daysInMonth = (int)date('t', strtotime($monthStart));
        $monthEnd = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
        $officialStartDate = date('Y-m-d', strtotime($probEndDate . ' +1 day'));
        $probStartDisplay = ($startDate !== '' && $startDate > $monthStart && $startDate <= $probEndDate)
            ? $startDate
            : $monthStart;

        if ($monthEnd <= $probEndDate) {
            $periodMode = 'PROBATION_ONLY';
            $effectiveBase = $probSal;
            $effectiveOt = $probOtRate;
            $probLabel = date('d/m', strtotime($probStartDisplay)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
            $offLabel = '';
        } elseif ($monthStart > $probEndDate) {
            $periodMode = 'OFFICIAL_ONLY';
            $effectiveBase = $offSal;
            $effectiveOt = $offOtRate;
            $probLabel = '';
            $offLabel = date('d/m', strtotime($monthStart)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
        } else {
            $periodMode = 'SPLIT';
            $effectiveBase = $offSal;
            $effectiveOt = $offOtRate;
            $probLabel = date('d/m', strtotime($probStartDisplay)) . ' – ' . date('d/m/Y', strtotime($probEndDate));
            $offLabel = date('d/m', strtotime($officialStartDate)) . ' – ' . date('d/m/Y', strtotime($monthEnd));
        }

        return [
            'period_mode' => $periodMode,
            'has_probation_split' => ($periodMode === 'SPLIT'),
            'start_date' => $startDate,
            'probation_end_date' => $probEndDate,
            'official_start_date' => $officialStartDate,
            'probation_salary' => $probSal,
            'official_salary' => $offSal,
            'effective_base_salary' => $effectiveBase,
            'probation_ot_rate' => $probOtRate,
            'official_ot_rate' => $offOtRate,
            'effective_ot_rate' => $effectiveOt,
            'probation_period_label' => $probLabel,
            'official_period_label' => $offLabel
        ];
    }

    /**
     * Tạo ghi chú minh bạch cho nhân viên Lương cứng tách 2 bảng lương Thử việc & Chính thức
     */
    public static function buildFixedProbationSplitNote(array $bd): string {
        $pDays = round((float)($bd['probation_days_x'] ?? 0), 1);
        $oDays = round((float)($bd['official_days_x'] ?? 0), 1);
        $stdDays = (float)($bd['standard_work_days'] ?? 26.0);
        if ($stdDays <= 0) $stdDays = 26.0;
        $pSal = (float)($bd['probation_salary'] ?? 0);
        $oSal = (float)($bd['official_salary'] ?? 0);
        $pSalPay = round((float)($bd['probation_salary_by_days'] ?? 0));
        $oSalPay = round((float)($bd['official_salary_by_days'] ?? 0));
        $pOt = round((float)($bd['probation_ot_count'] ?? 0), 2);
        $oOt = round((float)($bd['official_ot_count'] ?? 0), 2);
        $pOtPay = round((float)($bd['probation_ot_pay'] ?? 0));
        $oOtPay = round((float)($bd['official_ot_pay'] ?? 0));
        $pLunch = round((float)($bd['probation_lunch_pay'] ?? 0));
        $oLunch = round((float)($bd['official_lunch_pay'] ?? 0));
        $pSub = $pSalPay + $pOtPay + $pLunch;
        $oSub = $oSalPay + $oOtPay + $oLunch;

        $pLabel = $bd['probation_period_label'] ?? '';
        $oLabel = $bd['official_period_label'] ?? '';
        $fmtN = static function(float $v): string {
            return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.');
        };

        $pPart = "Bảng 1 — Thử việc ({$pLabel}): {$fmtN($pDays)}/{$fmtN($stdDays)} ngày × " . number_format($pSal, 0, ',', '.') . "đ = " . number_format($pSalPay, 0, ',', '.') . "đ";
        if ($pOt > 0) $pPart .= "; TC {$fmtN($pOt)} ca = " . number_format($pOtPay, 0, ',', '.') . "đ";
        if ($pLunch > 0) $pPart .= "; Cơm = " . number_format($pLunch, 0, ',', '.') . "đ";
        $pPart .= " (Cộng TV: " . number_format($pSub, 0, ',', '.') . "đ)";

        $oPart = "Bảng 2 — Chính thức ({$oLabel}): {$fmtN($oDays)}/{$fmtN($stdDays)} ngày × " . number_format($oSal, 0, ',', '.') . "đ = " . number_format($oSalPay, 0, ',', '.') . "đ";
        if ($oOt > 0) $oPart .= "; TC {$fmtN($oOt)} ca = " . number_format($oOtPay, 0, ',', '.') . "đ";
        if ($oLunch > 0) $oPart .= "; Cơm = " . number_format($oLunch, 0, ',', '.') . "đ";
        $oPart .= " (Cộng CT: " . number_format($oSub, 0, ',', '.') . "đ)";

        return "[2 bảng lương] {$pPart}. {$oPart}.";
    }

    /**
     * Tổng hợp công ngày (X), tăng ca, đi trễ, tiền cơm và tách 2 giai đoạn Thử việc / Chính thức cho Lương cứng (FIXED)
     */
    public static function calculateFixedWorkSplit(
        array $attendanceList,
        array $emp,
        array $config,
        int $month,
        int $year,
        float $empStdDays,
        bool $isOnlineOrExempt,
        bool $preferEmployeeProfile = false
    ): array {
        if ($empStdDays <= 0) $empStdDays = 26.0;
        $probCfg = self::resolveFixedProbationConfig($emp, $config, $month, $year, $preferEmployeeProfile);
        $periodMode = $probCfg['period_mode'];
        $probEndDate = $probCfg['probation_end_date'];

        $lunchRate = (float)($config['lunch_allowance'] ?? 25000);
        $isTanNhut = ((int)($emp['branch_id'] ?? 0) === 2);
        $hasLunch = !$isTanNhut && (!isset($emp['has_lunch_allowance']) || (int)$emp['has_lunch_allowance'] === 1);

        $totalDaysX = 0.0;
        $probDaysX = 0.0;
        $offDaysX = 0.0;
        $totalOtHours = 0.0;
        $otCount = 0.0;
        $probOtCount = 0.0;
        $offOtCount = 0.0;
        $lateCount = 0;
        $totalLateMinutes = 0;

        if ($isOnlineOrExempt) {
            if ($periodMode === 'SPLIT' && $probEndDate !== null) {
                $monthStart = sprintf('%04d-%02d-01', $year, $month);
                $daysInMonth = (int)date('t', strtotime($monthStart));
                $monthEnd = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
                $pRangeStart = ($probCfg['start_date'] !== '' && $probCfg['start_date'] > $monthStart && $probCfg['start_date'] <= $probEndDate)
                    ? $probCfg['start_date']
                    : $monthStart;
                $probDaysX = WorkDaysHelper::countWorkDaysInRange($emp, $pRangeStart, $probEndDate);
                $offDaysX = WorkDaysHelper::countWorkDaysInRange($emp, $probCfg['official_start_date'], $monthEnd);
                $totalDaysX = round($probDaysX + $offDaysX, 1);
            } else {
                $totalDaysX = $empStdDays;
                if ($periodMode === 'PROBATION_ONLY') $probDaysX = $empStdDays;
                elseif ($periodMode === 'OFFICIAL_ONLY') $offDaysX = $empStdDays;
            }
        } else {
            foreach ($attendanceList as $a) {
                $rawWork = trim($a['work_symbol'] ?? '');
                $rawSal = trim($a['salary_symbol'] ?? '');
                $sym = ($rawWork !== '' && $rawWork !== '-') ? $rawWork : ($rawSal ?: '-');

                $dayVal = 0.0;
                if (WorkDaysHelper::isFullWorkSymbol($sym)) {
                    $dayVal = 1.0;
                } elseif (WorkDaysHelper::isHalfWorkSymbol($sym)) {
                    $dayVal = 0.5;
                }
                $totalDaysX += $dayVal;

                $otH = (float)(($a['ot_salary_hours'] ?? 0) ?: ($a['ot_hours'] ?? 0));
                $hasOtSymbol = WorkDaysHelper::hasOtSymbol($sym);
                $isRowOt = $hasOtSymbol || (!empty($a['is_overtime']) && $otH > 0) || (!empty($a['is_overtime']) && !in_array($sym, ['P', 'K', 'Thiếu', '-', 'L']));
                $slotsInDay = 0.0;
                if ($isRowOt) {
                    if ($otH <= 0) $otH = 1.50;
                    $slotsInDay = round($otH / 1.5, 2);
                    if ($slotsInDay < 0.5) $slotsInDay = 1.0;
                    $otCount += $slotsInDay;
                    $totalOtHours += $otH;
                }

                $lateM = (int)($a['late_minutes'] ?? 0);
                if ($lateM > 0) {
                    $lateCount++;
                    $totalLateMinutes += $lateM;
                }

                if ($periodMode === 'SPLIT' && $probEndDate !== null) {
                    $wDate = substr((string)($a['work_date'] ?? ''), 0, 10);
                    if ($wDate !== '' && $wDate <= $probEndDate) {
                        $probDaysX += $dayVal;
                        $probOtCount += $slotsInDay;
                    } else {
                        $offDaysX += $dayVal;
                        $offOtCount += $slotsInDay;
                    }
                } elseif ($periodMode === 'PROBATION_ONLY') {
                    $probDaysX += $dayVal;
                    $probOtCount += $slotsInDay;
                } elseif ($periodMode === 'OFFICIAL_ONLY') {
                    $offDaysX += $dayVal;
                    $offOtCount += $slotsInDay;
                }
            }
        }

        $totalDaysX = round($totalDaysX, 1);
        $probDaysX = round($probDaysX, 1);
        $offDaysX = round($offDaysX, 1);
        $otCount = round($otCount, 2);
        $probOtCount = round($probOtCount, 2);
        $offOtCount = round($offOtCount, 2);

        $effectiveBase = (float)$probCfg['effective_base_salary'];
        $dailySalaryRate = round($effectiveBase / $empStdDays, 2);
        $probDailyRate = $probCfg['probation_salary'] > 0 ? round($probCfg['probation_salary'] / $empStdDays, 2) : $dailySalaryRate;
        $offDailyRate = $probCfg['official_salary'] > 0 ? round($probCfg['official_salary'] / $empStdDays, 2) : $dailySalaryRate;

        $probSalaryByDays = 0.0;
        $offSalaryByDays = 0.0;
        $probOtPay = 0.0;
        $offOtPay = 0.0;
        $probLunchPay = 0.0;
        $offLunchPay = 0.0;
        $splitNote = '';

        if ($periodMode === 'SPLIT') {
            $probSalaryByDays = round(($probCfg['probation_salary'] / $empStdDays) * $probDaysX);
            $offSalaryByDays = round(($probCfg['official_salary'] / $empStdDays) * $offDaysX);
            $salaryByDays = $probSalaryByDays + $offSalaryByDays;

            $probOtPay = round($probOtCount * $probCfg['probation_ot_rate']);
            $offOtPay = round($offOtCount * $probCfg['official_ot_rate']);
            $otPay = $probOtPay + $offOtPay;

            $probLunchPay = $hasLunch ? round($probDaysX * $lunchRate) : 0.0;
            $offLunchPay = $hasLunch ? round($offDaysX * $lunchRate) : 0.0;
            $lunchPay = $probLunchPay + $offLunchPay;

            $splitNote = self::buildFixedProbationSplitNote([
                'probation_days_x' => $probDaysX,
                'official_days_x' => $offDaysX,
                'standard_work_days' => $empStdDays,
                'probation_salary' => $probCfg['probation_salary'],
                'official_salary' => $probCfg['official_salary'],
                'probation_salary_by_days' => $probSalaryByDays,
                'official_salary_by_days' => $offSalaryByDays,
                'probation_ot_count' => $probOtCount,
                'official_ot_count' => $offOtCount,
                'probation_ot_pay' => $probOtPay,
                'official_ot_pay' => $offOtPay,
                'probation_lunch_pay' => $probLunchPay,
                'official_lunch_pay' => $offLunchPay,
                'probation_period_label' => $probCfg['probation_period_label'],
                'official_period_label' => $probCfg['official_period_label']
            ]);
        } else {
            $salaryByDays = ($totalDaysX == $empStdDays)
                ? $effectiveBase
                : round(($effectiveBase / $empStdDays) * $totalDaysX);
            $otPay = round($otCount * $probCfg['effective_ot_rate']);
            $lunchPay = $hasLunch ? round($totalDaysX * $lunchRate) : 0.0;

            if ($periodMode === 'PROBATION_ONLY') {
                $probSalaryByDays = $salaryByDays;
                $probOtPay = $otPay;
                $probLunchPay = $lunchPay;
            } elseif ($periodMode === 'OFFICIAL_ONLY') {
                $offSalaryByDays = $salaryByDays;
                $offOtPay = $otPay;
                $offLunchPay = $lunchPay;
            }
        }

        return [
            'period_mode' => $periodMode,
            'has_probation_split' => ($periodMode === 'SPLIT'),
            'start_date' => $probCfg['start_date'],
            'probation_end_date' => $probCfg['probation_end_date'],
            'official_start_date' => $probCfg['official_start_date'],
            'probation_period_label' => $probCfg['probation_period_label'],
            'official_period_label' => $probCfg['official_period_label'],
            'probation_salary' => $probCfg['probation_salary'],
            'official_salary' => $probCfg['official_salary'],
            'effective_base_salary' => $effectiveBase,
            'standard_work_days' => $empStdDays,
            'daily_salary_rate' => $dailySalaryRate,
            'probation_daily_rate' => $probDailyRate,
            'official_daily_rate' => $offDailyRate,
            'total_days_x' => $totalDaysX,
            'probation_days_x' => $probDaysX,
            'official_days_x' => $offDaysX,
            'salary_by_days' => $salaryByDays,
            'probation_salary_by_days' => $probSalaryByDays,
            'official_salary_by_days' => $offSalaryByDays,
            'total_ot_hours' => $totalOtHours,
            'ot_count' => $otCount,
            'probation_ot_count' => $probOtCount,
            'official_ot_count' => $offOtCount,
            'probation_ot_rate' => $probCfg['probation_ot_rate'],
            'official_ot_rate' => $probCfg['official_ot_rate'],
            'effective_ot_rate' => $probCfg['effective_ot_rate'],
            'ot_pay' => $otPay,
            'probation_ot_pay' => $probOtPay,
            'official_ot_pay' => $offOtPay,
            'lunch_allowance' => $lunchPay,
            'probation_lunch_pay' => $probLunchPay,
            'official_lunch_pay' => $offLunchPay,
            'probation_subtotal' => $probSalaryByDays + $probOtPay + $probLunchPay,
            'official_subtotal' => $offSalaryByDays + $offOtPay + $offLunchPay,
            'late_count' => $lateCount,
            'total_late_minutes' => $totalLateMinutes,
            'split_note' => $splitNote
        ];
    }

    /**
     * Tạo chuỗi mô tả tóm tắt minh bạch cho bảng lương tách 2 giai đoạn (Thử việc & Chính thức)
     */
    public static function buildProbationSplitNote(array $bd): string {
        $pSlots = round((float)($bd['probation_slots'] ?? 0), 2);
        $oSlots = round((float)($bd['official_slots'] ?? 0), 2);
        $pRate = (float)($bd['probation_hourly_rate'] ?? 120000);
        $oRate = (float)($bd['official_hourly_rate'] ?? 150000);
        $pSlotPay = round($pSlots * $pRate);
        $oSlotPay = round($oSlots * $oRate);

        $pBoardDays = round((float)($bd['probation_boarding_days'] ?? 0), 1);
        $oBoardDays = round((float)($bd['official_boarding_days'] ?? 0), 1);
        $boardBaseSal = (float)($bd['boarding_base_salary'] ?? 0);
        $boardStdDays = (float)($bd['boarding_std_days'] ?? 0);
        $pBoardRate = (float)($bd['probation_boarding_rate'] ?? 270000);
        $oBoardRate = (float)($bd['official_boarding_rate'] ?? 350000);
        if ($boardBaseSal > 0 && $boardStdDays > 0) {
            $pBoardPay = isset($bd['probation_boarding_pay']) ? round((float)$bd['probation_boarding_pay']) : round(($boardBaseSal / $boardStdDays) * $pBoardDays);
            $oBoardPay = isset($bd['official_boarding_pay']) ? round((float)$bd['official_boarding_pay']) : round(($boardBaseSal / $boardStdDays) * $oBoardDays);
        } else {
            $pBoardPay = round($pBoardDays * $pBoardRate);
            $oBoardPay = round($oBoardDays * $oBoardRate);
        }

        $pSub = $pSlotPay + $pBoardPay;
        $oSub = $oSlotPay + $oBoardPay;

        $pLabel = $bd['probation_period_label'] ?? '01/11 – 21/11';
        $oLabel = $bd['official_period_label'] ?? '22/11 – 30/11';

        $pSlotsStr = rtrim(rtrim(number_format($pSlots, 2, '.', ''), '0'), '.');
        $oSlotsStr = rtrim(rtrim(number_format($oSlots, 2, '.', ''), '0'), '.');
        $pBoardStr = rtrim(rtrim(number_format($pBoardDays, 1, '.', ''), '0'), '.');
        $oBoardStr = rtrim(rtrim(number_format($oBoardDays, 1, '.', ''), '0'), '.');
        $stdStr = rtrim(rtrim(number_format($boardStdDays, 1, '.', ''), '0'), '.');

        $pPart = "Bảng 1 — Thử việc ({$pLabel}): {$pSlotsStr} ca × " . number_format($pRate, 0, ',', '.') . "đ = " . number_format($pSlotPay, 0, ',', '.') . "đ";
        if ($pBoardDays > 0) {
            if ($boardBaseSal > 0 && $boardStdDays > 0) {
                $pPart .= "; Bán trú {$pBoardStr}/{$stdStr} ngày × " . number_format($boardBaseSal, 0, ',', '.') . "đ = " . number_format($pBoardPay, 0, ',', '.') . "đ";
            } else {
                $pPart .= "; Bán trú {$pBoardStr} buổi × " . number_format($pBoardRate, 0, ',', '.') . "đ = " . number_format($pBoardPay, 0, ',', '.') . "đ";
            }
        }
        $pPart .= " (Cộng TV: " . number_format($pSub, 0, ',', '.') . "đ)";

        $oPart = "Bảng 2 — Chính thức ({$oLabel}): {$oSlotsStr} ca × " . number_format($oRate, 0, ',', '.') . "đ = " . number_format($oSlotPay, 0, ',', '.') . "đ";
        if ($oBoardDays > 0) {
            if ($boardBaseSal > 0 && $boardStdDays > 0) {
                $oPart .= "; Bán trú {$oBoardStr}/{$stdStr} ngày × " . number_format($boardBaseSal, 0, ',', '.') . "đ = " . number_format($oBoardPay, 0, ',', '.') . "đ";
            } else {
                $oPart .= "; Bán trú {$oBoardStr} buổi × " . number_format($oBoardRate, 0, ',', '.') . "đ = " . number_format($oBoardPay, 0, ',', '.') . "đ";
            }
        }
        $oPart .= " (Cộng CT: " . number_format($oSub, 0, ',', '.') . "đ)";

        return "[2 bảng lương] {$pPart}. {$oPart}.";
    }

    /**
     * Tính toán hoặc cập nhật bảng lương tháng cho toàn bộ nhân sự 1 chi nhánh
     * Áp dụng chính xác 100% công thức từ file mẫu thực tế của HappyKids
     */
    public function calculateMonth(int $branchId, string $salaryType, int $month, int $year): array {
        $empModel = new Employee();
        $employees = $empModel->getList($branchId, $salaryType, '', $month, $year);

        if (empty($employees)) {
            return [];
        }

        $startDate = sprintf('%04d-%02d-01', $year, $month);
        $daysInMonth = (int)date('t', strtotime($startDate));
        $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);

        // Lấy cấu hình tham số cơ sở của chi nhánh
        $cfgStmt = $this->db->prepare("SELECT * FROM system_config WHERE branch_id = :branch_id LIMIT 1");
        $cfgStmt->execute([':branch_id' => $branchId]);
        $config = $cfgStmt->fetch() ?: [
            'standard_work_days' => 26,
            'lunch_allowance' => 25000,
            'default_ot_rate' => 150000,
            'default_slot_rate' => 120000
        ];
        $branchStdDays = (float)($config['standard_work_days'] ?: 26);
        $lunchRate = (float)($config['lunch_allowance'] ?: 25000);

        $results = [];

        foreach ($employees as $emp) {
            $empId = (int)$emp['id'];

            // Lấy toàn bộ record chấm công trong tháng của nhân viên
            $attStmt = $this->db->prepare("
                SELECT * FROM daily_attendance 
                WHERE employee_id = :emp_id AND work_date BETWEEN :start_date AND :end_date
            ");
            $attStmt->execute([
                ':emp_id' => $empId,
                ':start_date' => $startDate,
                ':end_date' => $endDate
            ]);
            $attendanceList = $attStmt->fetchAll();

            // Lấy thông tin điều chỉnh lương (thưởng / khấu trừ / tiền áo / dạy thế / nhận xét / chuyên cần / hiệu quả / đơn giá ca / lương chuẩn & đơn giá bán trú / thành phần tùy chỉnh) nếu đã lưu trước đó
            $prevStmt = $this->db->prepare("SELECT bonus, deductions, uniform_fee, substitute_days, substitute_pay, note, director_review, attendance_allowance, efficiency_bonus, hourly_rate, morning_rate, evening_rate, boarding_rate, boarding_base_salary, boarding_std_days, custom_items FROM monthly_payroll WHERE employee_id = :emp_id AND month = :m AND year = :y");
            $prevStmt->execute([':emp_id' => $empId, ':m' => $month, ':y' => $year]);
            $prevPayroll = $prevStmt->fetch() ?: ['bonus' => 0, 'deductions' => 0, 'uniform_fee' => 0, 'substitute_days' => 0, 'substitute_pay' => 0, 'note' => '', 'director_review' => '', 'attendance_allowance' => null, 'efficiency_bonus' => null, 'hourly_rate' => 0, 'morning_rate' => 0, 'evening_rate' => 0, 'boarding_rate' => 0, 'boarding_base_salary' => 0, 'boarding_std_days' => 0, 'custom_items' => '[]'];

            $bonus = (float)($prevPayroll['bonus'] ?? 0);
            $deductions = (float)($prevPayroll['deductions'] ?? 0);
            $uniformFee = ($month === 11) ? (float)($prevPayroll['uniform_fee'] ?? 0) : 0.0;
            $substituteDays = ($month === 11) ? (float)($prevPayroll['substitute_days'] ?? 0) : 0.0;
            $note = $prevPayroll['note'] ?? '';
            $directorReview = $prevPayroll['director_review'] ?? ($emp['notes'] ?? '');
            $customItems = self::parseCustomItems($prevPayroll['custom_items'] ?? '[]');
            $customSums = self::sumCustomItems($customItems);

            if ($emp['salary_type'] === 'FIXED') {
                // QUY TẮC CHUYÊN CẦN (chỉ áp dụng mặc định cho Lương Cứng):
                // Ưu tiên giá trị đã lưu trong bảng lương tháng; nếu chưa có thì lấy mức phụ cấp chuyên cần trong hồ sơ giáo viên
                $attAllowance = (isset($prevPayroll['attendance_allowance']) && $prevPayroll['attendance_allowance'] !== null)
                    ? (float)$prevPayroll['attendance_allowance']
                    : (float)($emp['attendance_allowance'] ?? 0.0);

                // THƯỞNG HIỆU QUẢ CÔNG VIỆC (Lương Cứng):
                $effBonus = (isset($prevPayroll['efficiency_bonus']) && $prevPayroll['efficiency_bonus'] !== null)
                    ? (float)$prevPayroll['efficiency_bonus']
                    : (float)($emp['efficiency_bonus'] ?? 0.0);
            } else {
                // Bảng lương giờ không mặc định Chuyên cần & Hiệu quả (giữ lại nếu người dùng đã nhập trước đó)
                $attAllowance = (isset($prevPayroll['attendance_allowance']) && $prevPayroll['attendance_allowance'] !== null)
                    ? (float)$prevPayroll['attendance_allowance']
                    : 0.0;
                $effBonus = (isset($prevPayroll['efficiency_bonus']) && $prevPayroll['efficiency_bonus'] !== null)
                    ? (float)$prevPayroll['efficiency_bonus']
                    : 0.0;
            }

            if ($emp['salary_type'] === 'FIXED') {
                // TỔNG HỢP LƯƠNG CỐ ĐỊNH (Hỗ trợ tự động tách 2 bảng lương Thử việc / Chính thức theo Ngày vào làm)
                $isOnlineOrExempt = ($emp['employee_code'] === 'NV001')
                                 || ((int)$emp['id'] === 25)
                                 || (stripos($emp['full_name'] ?? '', 'Kiều Trân') !== false)
                                 || (stripos($emp['position'] ?? '', 'online') !== false)
                                 || (stripos($emp['notes'] ?? '', 'online') !== false)
                                 || (stripos($emp['notes'] ?? '', 'khoán') !== false)
                                 || (stripos($emp['notes'] ?? '', 'không chấm') !== false);

                // Tự động tính ngày công chuẩn theo lịch thực tế tháng/năm & chế độ nghỉ của nhân sự (Cách A: giữ nguyên khi có ngày lễ)
                $empStdDays = WorkDaysHelper::calculateForEmployee($emp, $month, $year, $branchStdDays);
                if ($empStdDays <= 0) $empStdDays = 26.0;

                $fixedBd = self::calculateFixedWorkSplit($attendanceList, $emp, $config, $month, $year, $empStdDays, $isOnlineOrExempt, true);
                $baseSalary = $fixedBd['effective_base_salary'];
                $dailySalaryRate = $fixedBd['daily_salary_rate'];
                $totalDaysX = $fixedBd['total_days_x'];
                $salaryByDays = $fixedBd['salary_by_days'];
                $totalOtHours = $fixedBd['total_ot_hours'];
                $otCount = $fixedBd['ot_count'];
                $otPay = $fixedBd['ot_pay'];
                $lunchPay = $fixedBd['lunch_allowance'];
                $lateCount = $fixedBd['late_count'];
                $totalLateMinutes = $fixedBd['total_late_minutes'];

                $isDual = !empty($emp['has_hourly_work']);
                $totalSlots = 0.0;
                $hourlyRate = 0.0;
                $salaryBySlots = 0.0;

                if ($fixedBd['has_probation_split']) {
                    $splitNote = $fixedBd['split_note'];
                    if (empty($note) || stripos($note, '[2 bảng lương]') !== false || stripos($note, 'thử việc') !== false) {
                        $note = $splitNote;
                    }
                    if (empty($directorReview) || stripos($directorReview, '[2 bảng lương]') !== false || stripos($directorReview, 'thử việc') !== false) {
                        $directorReview = $splitNote;
                    }
                } elseif ($isOnlineOrExempt && empty($note)) {
                    if ($isDual) {
                        $note = 'Lương cứng online trọn tháng + Lương giờ (1 ca 90p · 17:30 – 19:00).';
                    } else {
                        $note = ((int)$emp['id'] === 25 || stripos($emp['full_name'] ?? '', 'Kiều Trân') !== false)
                            ? 'Lương khoán thỏa thuận trọn tháng (không cần chấm công).'
                            : 'Nhân sự làm online / khoán trọn tháng (không cần chấm công).';
                    }
                }

                // PHẦN LƯƠNG GIỜ (90 phút = 1 ca) cho nhân sự vừa làm Lương cứng vừa làm Lương giờ (has_hourly_work = 1)
                if ($isDual) {
                    foreach ($attendanceList as $a) {
                        $rawAct = ($a['actual_slots'] !== null && $a['actual_slots'] !== '') ? (float)str_replace(',', '.', (string)$a['actual_slots']) : null;
                        if ($rawAct !== null) {
                            $slots = round($rawAct, 2);
                        } elseif (isset($a['total_slots']) && $a['total_slots'] !== null && (float)$a['total_slots'] > 0) {
                            $slots = (float)$a['total_slots'];
                        } elseif (!empty($a['total_minutes'])) {
                            $slots = round(((int)$a['total_minutes']) / 90.0, 2);
                        } else {
                            $slots = 0.0;
                        }
                        $totalSlots += $slots;
                    }
                    $totalSlots = round($totalSlots, 2);
                    $savedRate = (float)($prevPayroll['hourly_rate'] ?? 0);
                    $hourlyRate = $savedRate > 0 ? $savedRate : ((float)($emp['hourly_rate'] ?? 0) > 0 ? (float)$emp['hourly_rate'] : 150000.0);
                    $salaryBySlots = round($totalSlots * $hourlyRate);
                }

                // Các khoản đãi ngộ cố định theo hồ sơ (Chuyên cần $attAllowance lấy từ đánh giá tháng)
                $travelAllowance = (float)($emp['travel_allowance'] ?? 0);
                $boardPay = (float)($emp['boarding_allowance'] ?? 0);

                // Dạy thế tháng 11 (cô Linh): ngày đó đã có 1x công thường, cộng thêm 1x Lương/ngày để thành x2
                $substitutePay = ($month === 11 && $substituteDays > 0) ? round($substituteDays * $dailySalaryRate) : 0.0;

                // Tổng thu = Lương công + Dạy thế (+1x) + Lương giờ (nếu kiêm giờ) + Tăng ca + Bán trú + Chuyên cần + Cơm + Thưởng đi lại + Thưởng hiệu quả + Thưởng khác + Tiền áo hoàn trả (tháng 11) + Thành phần cộng thêm
                $totalIncome = $salaryByDays + $substitutePay + $salaryBySlots + $otPay + $boardPay + $attAllowance + $effBonus + $lunchPay + $travelAllowance + $bonus + $uniformFee + $customSums['add'];
                // Thực lĩnh = Tổng thu - Khấu trừ - Thành phần khấu trừ thêm
                $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

                // Lưu vào CSDL monthly_payroll
                $this->savePayrollRecord([
                    'employee_id' => $empId,
                    'month' => $month,
                    'year' => $year,
                    'total_days_x' => $totalDaysX,
                    'probation_days_x' => $fixedBd['probation_days_x'],
                    'official_days_x' => $fixedBd['official_days_x'],
                    'substitute_days' => $substituteDays,
                    'total_ot_hours' => $totalOtHours,
                    'ot_count' => $otCount,
                    'probation_ot_count' => $fixedBd['probation_ot_count'],
                    'official_ot_count' => $fixedBd['official_ot_count'],
                    'total_slots' => $totalSlots,
                    'total_boarding_days' => 0,
                    'late_count' => $lateCount,
                    'total_late_minutes' => $totalLateMinutes,
                    'standard_work_days' => $empStdDays,
                    'std_days_manual' => 0,
                    'base_salary' => $baseSalary,
                    'probation_salary' => $fixedBd['probation_salary'],
                    'official_salary' => $fixedBd['official_salary'],
                    'probation_hourly_rate' => (float)($emp['probation_hourly_rate'] ?? 0),
                    'official_hourly_rate' => (float)($emp['official_hourly_rate'] ?? 0),
                    'probation_end_date' => $fixedBd['probation_end_date'],
                    'hourly_rate' => $hourlyRate,
                    'salary_by_days' => $salaryByDays,
                    'substitute_pay' => $substitutePay,
                    'daily_salary_rate' => $dailySalaryRate,
                    'salary_by_slots' => $salaryBySlots,
                    'ot_pay' => $otPay,
                    'boarding_pay' => $boardPay,
                    'attendance_allowance' => $attAllowance,
                    'efficiency_bonus' => $effBonus,
                    'lunch_allowance' => $lunchPay,
                    'travel_allowance' => $travelAllowance,
                    'bonus' => $bonus,
                    'total_income' => $totalIncome,
                    'deductions' => $deductions,
                    'uniform_fee' => $uniformFee,
                    'custom_items' => self::encodeCustomItems($customItems),
                    'net_salary' => $netSalary,
                    'note' => $note,
                    'director_review' => $directorReview
                ]);

                $results[] = array_merge($emp, [
                    'base_salary' => $baseSalary,
                    'period_mode' => $fixedBd['period_mode'],
                    'has_probation_split' => $fixedBd['has_probation_split'],
                    'probation_end_date' => $fixedBd['probation_end_date'],
                    'official_start_date' => $fixedBd['official_start_date'],
                    'probation_period_label' => $fixedBd['probation_period_label'],
                    'official_period_label' => $fixedBd['official_period_label'],
                    'probation_salary' => $fixedBd['probation_salary'],
                    'official_salary' => $fixedBd['official_salary'],
                    'probation_daily_rate' => $fixedBd['probation_daily_rate'],
                    'official_daily_rate' => $fixedBd['official_daily_rate'],
                    'probation_days_x' => $fixedBd['probation_days_x'],
                    'official_days_x' => $fixedBd['official_days_x'],
                    'probation_salary_by_days' => $fixedBd['probation_salary_by_days'],
                    'official_salary_by_days' => $fixedBd['official_salary_by_days'],
                    'probation_ot_count' => $fixedBd['probation_ot_count'],
                    'official_ot_count' => $fixedBd['official_ot_count'],
                    'probation_ot_rate' => $fixedBd['probation_ot_rate'],
                    'official_ot_rate' => $fixedBd['official_ot_rate'],
                    'probation_ot_pay' => $fixedBd['probation_ot_pay'],
                    'official_ot_pay' => $fixedBd['official_ot_pay'],
                    'probation_lunch_pay' => $fixedBd['probation_lunch_pay'],
                    'official_lunch_pay' => $fixedBd['official_lunch_pay'],
                    'probation_subtotal' => $fixedBd['probation_subtotal'],
                    'official_subtotal' => $fixedBd['official_subtotal'],
                    'total_days_x' => $totalDaysX,
                    'substitute_days' => $substituteDays,
                    'substitute_pay' => $substitutePay,
                    'total_ot_hours' => $totalOtHours,
                    'ot_count' => $otCount,
                    'total_slots' => $totalSlots,
                    'hourly_rate' => $hourlyRate,
                    'salary_by_slots' => $salaryBySlots,
                    'late_count' => $lateCount,
                    'total_late_minutes' => $totalLateMinutes,
                    'standard_work_days' => $empStdDays,
                    'daily_salary_rate' => $dailySalaryRate,
                    'salary_by_days' => $salaryByDays,
                    'ot_pay' => $otPay,
                    'attendance_allowance' => $attAllowance,
                    'efficiency_bonus' => $effBonus,
                    'lunch_allowance' => $lunchPay,
                    'travel_allowance' => $travelAllowance,
                    'bonus' => $bonus,
                    'total_income' => $totalIncome,
                    'deductions' => $deductions,
                    'uniform_fee' => $uniformFee,
                    'custom_items' => $customItems,
                    'net_salary' => $netSalary,
                    'note' => $note,
                    'director_review' => $directorReview
                ]);
            } else {
                // TỔNG HỢP LƯƠNG THEO GIỜ / THEO CA
                $empCalc = $emp;
                $preProbCfg = self::resolveHourlyProbationConfig($emp, $config, $month, $year, true);
                if (!empty($prevPayroll['morning_rate']) && (float)$prevPayroll['morning_rate'] > 0) {
                    $empCalc['morning_rate'] = (float)$prevPayroll['morning_rate'];
                }
                if (!empty($prevPayroll['evening_rate']) && (float)$prevPayroll['evening_rate'] > 0) {
                    $empCalc['evening_rate'] = (float)$prevPayroll['evening_rate'];
                }
                if (!empty($prevPayroll['boarding_rate']) && (float)$prevPayroll['boarding_rate'] > 0) {
                    $empCalc['boarding_rate'] = (float)$prevPayroll['boarding_rate'];
                }
                if (!empty($prevPayroll['boarding_base_salary']) && (float)$prevPayroll['boarding_base_salary'] > 0) {
                    $empCalc['boarding_base_salary'] = (float)$prevPayroll['boarding_base_salary'];
                }
                if (!empty($prevPayroll['boarding_std_days']) && (float)$prevPayroll['boarding_std_days'] > 0) {
                    $empCalc['boarding_std_days'] = (float)$prevPayroll['boarding_std_days'];
                }
                if ($preProbCfg['period_mode'] === 'NONE' && !empty($prevPayroll['hourly_rate']) && (float)$prevPayroll['hourly_rate'] > 0) {
                    $empCalc['hourly_rate'] = (float)$prevPayroll['hourly_rate'];
                }
                $slotBreakdown = self::calculateHourlySlots($attendanceList, $empCalc, $config, $month, $year);
                $totalSlots = $slotBreakdown['total_slots'];
                $salaryBySlots = $slotBreakdown['salary_by_slots'];
                $boardingDays = $slotBreakdown['boarding_days'];
                $boardPay = $slotBreakdown['boarding_pay'];

                if ($slotBreakdown['has_probation_split']) {
                    $splitNote = $slotBreakdown['split_note'];
                    if (empty($note) || stripos($note, '[2 bảng lương]') !== false || stripos($note, 'thử việc') !== false) {
                        $note = $splitNote;
                    }
                    if (empty($directorReview) || stripos($directorReview, '[2 bảng lương]') !== false || stripos($directorReview, 'thử việc') !== false || stripos($directorReview, '9.67 ca') !== false) {
                        $directorReview = $splitNote;
                    }
                } elseif ($slotBreakdown['has_diff_rates'] && $totalSlots > 0) {
                    $slotNote = "{$slotBreakdown['morning_slots']} ca sáng x " . number_format($slotBreakdown['morning_rate'], 0, ',', '.') . "đ = " . number_format($slotBreakdown['morning_pay'], 0, ',', '.') . "đ. {$slotBreakdown['evening_slots']} ca chiều/tối x " . number_format($slotBreakdown['evening_rate'], 0, ',', '.') . "đ = " . number_format($slotBreakdown['evening_pay'], 0, ',', '.') . "đ. Tổng {$totalSlots} ca: " . number_format($salaryBySlots, 0, ',', '.') . "đ.";
                    if (empty($note) || stripos($note, 'ca sáng') !== false) {
                        $note = $slotNote;
                    }
                    if (empty($directorReview) || stripos($directorReview, 'ca sáng') !== false) {
                        $directorReview = $slotNote;
                    }
                }

                $travelAllowance = (float)($emp['travel_allowance'] ?? 0);

                $totalIncome = $salaryBySlots + $boardPay + $attAllowance + $effBonus + $travelAllowance + $bonus + $customSums['add'];
                $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

                $this->savePayrollRecord([
                    'employee_id' => $empId,
                    'month' => $month,
                    'year' => $year,
                    'total_days_x' => 0,
                    'total_ot_hours' => 0,
                    'ot_count' => 0,
                    'total_slots' => $totalSlots,
                    'probation_slots' => $slotBreakdown['probation_slots'],
                    'official_slots' => $slotBreakdown['official_slots'],
                    'morning_slots' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['morning_slots'] : null,
                    'evening_slots' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['evening_slots'] : null,
                    'total_boarding_days' => $boardingDays,
                    'probation_boarding_days' => $slotBreakdown['probation_boarding_days'],
                    'official_boarding_days' => $slotBreakdown['official_boarding_days'],
                    'late_count' => 0,
                    'total_late_minutes' => 0,
                    'standard_work_days' => 26.0,
                    'base_salary' => 0,
                    'probation_salary' => 0,
                    'official_salary' => 0,
                    'probation_hourly_rate' => $slotBreakdown['probation_hourly_rate'],
                    'official_hourly_rate' => $slotBreakdown['official_hourly_rate'],
                    'hourly_rate' => $slotBreakdown['effective_hourly_rate'],
                    'morning_rate' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['morning_rate'] : 0,
                    'evening_rate' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['evening_rate'] : 0,
                    'boarding_rate' => $slotBreakdown['effective_boarding_rate'],
                    'boarding_base_salary' => $slotBreakdown['boarding_base_salary'],
                    'boarding_std_days' => $slotBreakdown['boarding_std_days'],
                    'probation_boarding_rate' => $slotBreakdown['probation_boarding_rate'],
                    'official_boarding_rate' => $slotBreakdown['official_boarding_rate'],
                    'probation_end_date' => $slotBreakdown['probation_end_date'],
                    'salary_by_days' => 0,
                    'daily_salary_rate' => 0,
                    'salary_by_slots' => $salaryBySlots,
                    'ot_pay' => 0,
                    'boarding_pay' => $boardPay,
                    'attendance_allowance' => $attAllowance,
                    'efficiency_bonus' => $effBonus,
                    'lunch_allowance' => 0,
                    'travel_allowance' => $travelAllowance,
                    'bonus' => $bonus,
                    'total_income' => $totalIncome,
                    'deductions' => $deductions,
                    'custom_items' => self::encodeCustomItems($customItems),
                    'net_salary' => $netSalary,
                    'note' => $note,
                    'director_review' => $directorReview
                ]);

                $results[] = array_merge($emp, [
                    'hourly_rate' => $slotBreakdown['effective_hourly_rate'],
                    'effective_hourly_rate' => $slotBreakdown['effective_hourly_rate'],
                    'effective_boarding_rate' => $slotBreakdown['effective_boarding_rate'],
                    'boarding_base_salary' => $slotBreakdown['boarding_base_salary'],
                    'boarding_std_days' => $slotBreakdown['boarding_std_days'],
                    'has_diff_rates' => $slotBreakdown['has_diff_rates'],
                    'morning_slots' => $slotBreakdown['morning_slots'],
                    'evening_slots' => $slotBreakdown['evening_slots'],
                    'morning_rate' => $slotBreakdown['morning_rate'],
                    'evening_rate' => $slotBreakdown['evening_rate'],
                    'morning_pay' => $slotBreakdown['morning_pay'],
                    'evening_pay' => $slotBreakdown['evening_pay'],
                    'period_mode' => $slotBreakdown['period_mode'],
                    'has_probation_split' => $slotBreakdown['has_probation_split'],
                    'probation_end_date' => $slotBreakdown['probation_end_date'],
                    'official_start_date' => $slotBreakdown['official_start_date'],
                    'probation_period_label' => $slotBreakdown['probation_period_label'],
                    'official_period_label' => $slotBreakdown['official_period_label'],
                    'probation_hourly_rate' => $slotBreakdown['probation_hourly_rate'],
                    'official_hourly_rate' => $slotBreakdown['official_hourly_rate'],
                    'probation_boarding_rate' => $slotBreakdown['probation_boarding_rate'],
                    'official_boarding_rate' => $slotBreakdown['official_boarding_rate'],
                    'probation_slots' => $slotBreakdown['probation_slots'],
                    'official_slots' => $slotBreakdown['official_slots'],
                    'probation_slot_pay' => $slotBreakdown['probation_slot_pay'],
                    'official_slot_pay' => $slotBreakdown['official_slot_pay'],
                    'probation_boarding_days' => $slotBreakdown['probation_boarding_days'],
                    'official_boarding_days' => $slotBreakdown['official_boarding_days'],
                    'probation_boarding_pay' => $slotBreakdown['probation_boarding_pay'],
                    'official_boarding_pay' => $slotBreakdown['official_boarding_pay'],
                    'probation_subtotal' => $slotBreakdown['probation_subtotal'],
                    'official_subtotal' => $slotBreakdown['official_subtotal'],
                    'total_slots' => $totalSlots,
                    'total_boarding_days' => $boardingDays,
                    'salary_by_slots' => $salaryBySlots,
                    'boarding_pay' => $boardPay,
                    'attendance_allowance' => $attAllowance,
                    'efficiency_bonus' => $effBonus,
                    'lunch_allowance' => 0,
                    'travel_allowance' => $travelAllowance,
                    'bonus' => $bonus,
                    'total_income' => $totalIncome,
                    'deductions' => $deductions,
                    'custom_items' => $customItems,
                    'net_salary' => $netSalary,
                    'note' => $note,
                    'director_review' => $directorReview
                ]);
            }
        }

        return $results;
    }

    /**
     * Tách và tính toán chi tiết số ca dạy theo buổi (Sáng: 120k, Chiều & Tối: 100k cho cô Ngọc)
     * VÀ tách giai đoạn Thử việc / Chính thức theo ngày (VD Cô Vui: đến 21/11 thử việc 120k/ca, 270k/BT; từ 22/11 chính thức 150k/ca, 350k/BT)
     */
    public static function calculateHourlySlots(array $attendanceList, array $emp, array $config, int $month = 0, int $year = 0): array {
        $totalSlots = 0.0;
        $morningSlots = 0.0;
        $eveningSlots = 0.0;
        $boardingDays = 0.0;

        $probSlots = 0.0;
        $officialSlots = 0.0;
        $probBoardingDays = 0.0;
        $officialBoardingDays = 0.0;

        // Suy luận tháng/năm từ dữ liệu chấm công nếu caller không truyền vào
        if (($month <= 0 || $year <= 0) && !empty($attendanceList)) {
            $firstDate = (string)($attendanceList[0]['work_date'] ?? '');
            if ($firstDate !== '' && strtotime($firstDate) !== false) {
                $month = (int)date('n', strtotime($firstDate));
                $year = (int)date('Y', strtotime($firstDate));
            }
        }

        // CHỈ RIÊNG CÔ NGỌC (GV010) HOẶC GV CÓ CẤU HÌNH ĐƠN GIÁ SÁNG/TỐI RIÊNG MỚI TÁCH SÁNG & CHIỀU/TỐI
        $isCoNgoc = self::isCoNgoc($emp);
        $empMorningRate = (float)($emp['morning_rate'] ?? $emp['emp_morning_rate'] ?? 0);
        $empEveningRate = (float)($emp['evening_rate'] ?? $emp['emp_evening_rate'] ?? 0);
        $hasCustomDiffRate = ($empMorningRate > 0 && $empEveningRate > 0 && abs($empMorningRate - $empEveningRate) > 0.01);
        $overrideBoardRate = (float)($emp['boarding_rate'] ?? 0);

        $probCfg = ($isCoNgoc || $hasCustomDiffRate)
            ? [
                'is_co_vui' => false,
                'period_mode' => 'NONE',
                'has_probation_split' => false,
                'probation_end_date' => null,
                'official_start_date' => null,
                'probation_hourly_rate' => $empEveningRate > 0 ? $empEveningRate : (float)($emp['probation_hourly_rate'] ?? 100000),
                'official_hourly_rate' => $empMorningRate > 0 ? $empMorningRate : (float)($emp['official_hourly_rate'] ?? 120000),
                'probation_boarding_rate' => 0.0,
                'official_boarding_rate' => 0.0,
                'effective_hourly_rate' => $empEveningRate > 0 ? $empEveningRate : 100000.0,
                'effective_boarding_rate' => $overrideBoardRate > 0 ? $overrideBoardRate : (float)($emp['boarding_allowance'] ?? $emp['emp_boarding_allowance'] ?? 0),
                'probation_period_label' => '',
                'official_period_label' => ''
            ]
            : self::resolveHourlyProbationConfig($emp, $config, $month, $year);

        if ($isCoNgoc || $hasCustomDiffRate) {
            $morningRate = $empMorningRate > 0 ? $empMorningRate : 120000.0;
            $eveningRate = $empEveningRate > 0 ? $empEveningRate : 100000.0;
            $defaultRate = $eveningRate;
            $hasDiffRates = true;
        } else {
            $defaultRate = (float)$probCfg['effective_hourly_rate'];
            $morningRate = $defaultRate;
            $eveningRate = $defaultRate;
            $hasDiffRates = false;
        }

        $periodMode = $probCfg['period_mode'];
        $probEndDate = $probCfg['probation_end_date'];

        // Đơn giá bán trú áp dụng:
        // 1) Nếu có Lương chuẩn Bán trú tháng (boarding_base_salary > 0) -> chia theo Ngày công chuẩn thực tế của tháng
        // 2) Nếu không (= 0) -> giữ nguyên tính theo đơn giá cố định / buổi (VD Cô Vui 270k/350k)
        $boardingBaseSalary = (float)($emp['boarding_base_salary'] ?? 0);
        if ($boardingBaseSalary <= 0 && !empty($emp['emp_boarding_base_salary'])) {
            $boardingBaseSalary = (float)$emp['emp_boarding_base_salary'];
        }
        $boardingBaseSalary = max(0.0, round($boardingBaseSalary));

        $boardingStdDays = 0.0;
        if ($boardingBaseSalary > 0) {
            $explicitBoardStd = (float)($emp['boarding_std_days'] ?? 0);
            $branchFallback = (float)($config['standard_work_days'] ?? 26.0);
            $boardingStdDays = self::resolveBoardingStdDays($emp, $month, $year, $explicitBoardStd, $branchFallback);
            $effectiveBoardRate = round($boardingBaseSalary / $boardingStdDays, 2);
        } else {
            $effectiveBoardRate = $overrideBoardRate > 0
                ? $overrideBoardRate
                : (float)($probCfg['effective_boarding_rate'] ?: ($emp['boarding_allowance'] ?? $emp['emp_boarding_allowance'] ?? 0));
        }

        foreach ($attendanceList as $a) {
            $bUnit = 0.0;
            if (isset($a['boarding_unit']) && $a['boarding_unit'] !== null && $a['boarding_unit'] !== '' && (float)$a['boarding_unit'] > 0) {
                $bUnit = round((float)$a['boarding_unit'], 1);
            } elseif (!empty($a['has_boarding'])) {
                $bUnit = 1.0;
            }
            if ($bUnit > 0) {
                $boardingDays += $bUnit;
            }

            $rawAct = ($a['actual_slots'] !== null && $a['actual_slots'] !== '') ? (float)str_replace(',', '.', (string)$a['actual_slots']) : null;
            $workSym = trim((string)($a['work_symbol'] ?? ''));
            $note = trim((string)($a['notes'] ?? ''));
            $combineText = mb_strtoupper($workSym . ' ' . $note, 'UTF-8');

            $dayM = 0.0;
            $dayE = 0.0;

            if ($hasDiffRates) {
                // 1. Chuẩn hóa và bóc tách theo ký hiệu công / ghi chú (1S, 1C, 1T, 1S+1T...), loại bỏ ký hiệu BT để không nhầm với T
                $clean = preg_replace('/\b\d*(?:\.\d+)?\s*BT\b/u', '', $combineText);
                $clean = preg_replace('/BÁN\s*TRÚ/u', '', $clean);
                $clean = preg_replace('/\bCA\b/u', '', $clean);
                $clean = preg_replace('/CHIỀU\s*[\+\&\,]?\s*TỐI/u', 'CT', $clean);
                $clean = preg_replace('/SÁNG/u', 'S', $clean);
                $clean = preg_replace('/CHIỀU/u', 'C', $clean);
                $clean = preg_replace('/TỐI/u', 'T', $clean);

                if (preg_match('/(\d+(?:\.\d+)?)\s*S/u', $clean, $m)) {
                    $dayM += (float)$m[1];
                }
                if (preg_match('/(\d+(?:\.\d+)?)\s*CT/u', $clean, $m)) {
                    $dayE += (float)$m[1];
                } else {
                    if (preg_match('/(\d+(?:\.\d+)?)\s*C(?!T)/u', $clean, $m)) {
                        $dayE += (float)$m[1];
                    }
                    if (preg_match('/(\d+(?:\.\d+)?)\s*T/u', $clean, $m)) {
                        $dayE += (float)$m[1];
                    }
                }

                // 2. Nếu chưa nhận diện được qua ký hiệu chữ, kiểm tra thời gian phút thực tế của từng ca
                if ($dayM == 0 && $dayE == 0) {
                    $mMins = (int)($a['morning_minutes'] ?? 0);
                    $aMins = (int)($a['afternoon_minutes'] ?? 0);
                    $eMins = (int)($a['evening_minutes'] ?? 0);
                    if ($mMins > 0) {
                        $dayM += round($mMins / 90.0, 2);
                    }
                    if ($aMins > 0) {
                        $dayE += round($aMins / 90.0, 2);
                    }
                    if ($eMins > 0) {
                        $dayE += round($eMins / 90.0, 2);
                    }
                }

                if ($dayM > 0 || $dayE > 0) {
                    // Đồng bộ theo Số ca thực tế (actual_slots) đã xác nhận trong ngày để khớp 100% với Ma trận chấm công (VD: 2.33 ca)
                    if ($rawAct !== null) {
                        $actVal = max(0.0, round($rawAct, 2));
                        if ($actVal <= 0) {
                            $dayM = 0.0;
                            $dayE = 0.0;
                        } elseif ($dayM > 0 && $dayE == 0) {
                            $dayM = $actVal;
                        } elseif ($dayM == 0 && $dayE > 0) {
                            $dayE = $actVal;
                        } elseif (abs(($dayM + $dayE) - $actVal) > 0.01) {
                            // Có cả ca sáng lẫn chiều/tối và quản lý chỉnh tay tổng ca thực tế -> giữ số ca sáng, dồn phần chênh vào chiều/tối
                            if ($actVal >= $dayM) {
                                $dayE = round($actVal - $dayM, 2);
                            } else {
                                $dayM = $actVal;
                                $dayE = 0.0;
                            }
                        }
                    }
                    $morningSlots += $dayM;
                    $eveningSlots += $dayE;
                    $totalSlots += ($dayM + $dayE);
                    continue;
                }
            }

            // Với nhân viên lương giờ khác (hoặc khi không có phân chia Sáng/Chiều/Tối):
            // Ưu tiên số ca thực tế nhập tay -> số ca tính từ phút làm việc (total_slots hoặc total_minutes / 90)
            if ($rawAct !== null) {
                $slots = round($rawAct, 2);
            } elseif (isset($a['total_slots']) && $a['total_slots'] !== null && (float)$a['total_slots'] > 0) {
                $slots = (float)$a['total_slots'];
            } elseif (!empty($a['total_minutes'])) {
                $slots = round(((int)$a['total_minutes']) / 90.0, 2);
            } else {
                $slots = 0.0;
            }
            $totalSlots += $slots;
            $eveningSlots += $slots;

            if ($periodMode === 'SPLIT' && $probEndDate !== null) {
                $wDate = substr((string)($a['work_date'] ?? ''), 0, 10);
                if ($wDate !== '' && $wDate <= $probEndDate) {
                    $probSlots += $slots;
                    if ($bUnit > 0) $probBoardingDays += $bUnit;
                } else {
                    $officialSlots += $slots;
                    if ($bUnit > 0) $officialBoardingDays += $bUnit;
                }
            } elseif ($periodMode === 'PROBATION_ONLY') {
                $probSlots += $slots;
                if ($bUnit > 0) $probBoardingDays += $bUnit;
            } elseif ($periodMode === 'OFFICIAL_ONLY') {
                $officialSlots += $slots;
                if ($bUnit > 0) $officialBoardingDays += $bUnit;
            }
        }

        $totalSlots = round($totalSlots, 2);
        $morningSlots = round($morningSlots, 2);
        $eveningSlots = round($eveningSlots, 2);
        $probSlots = round($probSlots, 2);
        $officialSlots = round($officialSlots, 2);
        $boardingDays = round($boardingDays, 1);
        $probBoardingDays = round($probBoardingDays, 1);
        $officialBoardingDays = round($officialBoardingDays, 1);

        $morningPay = round($morningSlots * $morningRate);
        $eveningPay = round($eveningSlots * $eveningRate);

        $probSlotPay = 0.0;
        $officialSlotPay = 0.0;
        $probBoardingPay = 0.0;
        $officialBoardingPay = 0.0;
        $splitNote = '';

        if ($periodMode === 'SPLIT') {
            $probSlotPay = round($probSlots * $probCfg['probation_hourly_rate']);
            $officialSlotPay = round($officialSlots * $probCfg['official_hourly_rate']);
            $salaryBySlots = $probSlotPay + $officialSlotPay;

            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $pBR = $effectiveBoardRate;
                $oBR = $effectiveBoardRate;
                $probBoardingPay = round(($boardingBaseSalary / $boardingStdDays) * $probBoardingDays);
                if ($boardingDays > 0 && abs($boardingDays - $boardingStdDays) < 0.01) {
                    $officialBoardingPay = max(0.0, $boardingBaseSalary - $probBoardingPay);
                } else {
                    $officialBoardingPay = round(($boardingBaseSalary / $boardingStdDays) * $officialBoardingDays);
                }
                $boardingPay = $probBoardingPay + $officialBoardingPay;
            } else {
                $pBR = (float)($probCfg['probation_boarding_rate'] ?: $effectiveBoardRate);
                $oBR = (float)($probCfg['official_boarding_rate'] ?: $effectiveBoardRate);
                $probBoardingPay = round($probBoardingDays * $pBR);
                $officialBoardingPay = round($officialBoardingDays * $oBR);
                $boardingPay = $probBoardingPay + $officialBoardingPay;
            }
            $splitNote = self::buildProbationSplitNote([
                'probation_slots' => $probSlots,
                'official_slots' => $officialSlots,
                'probation_hourly_rate' => $probCfg['probation_hourly_rate'],
                'official_hourly_rate' => $probCfg['official_hourly_rate'],
                'probation_boarding_days' => $probBoardingDays,
                'official_boarding_days' => $officialBoardingDays,
                'probation_boarding_rate' => $pBR,
                'official_boarding_rate' => $oBR,
                'probation_boarding_pay' => $probBoardingPay,
                'official_boarding_pay' => $officialBoardingPay,
                'boarding_base_salary' => $boardingBaseSalary,
                'boarding_std_days' => $boardingStdDays,
                'probation_period_label' => $probCfg['probation_period_label'],
                'official_period_label' => $probCfg['official_period_label']
            ]);
        } elseif ($periodMode === 'PROBATION_ONLY') {
            $probSlotPay = round($totalSlots * $probCfg['probation_hourly_rate']);
            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $bCalc = self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, 0.0);
                $effectiveBoardRate = $bCalc['effective_boarding_rate'];
                $probBoardingPay = $bCalc['boarding_pay'];
            } else {
                $useBR = $overrideBoardRate > 0 ? $overrideBoardRate : (float)($probCfg['probation_boarding_rate'] ?: $effectiveBoardRate);
                $effectiveBoardRate = $useBR;
                $probBoardingPay = round($boardingDays * $useBR);
            }
            $salaryBySlots = $probSlotPay;
            $boardingPay = $probBoardingPay;
        } elseif ($periodMode === 'OFFICIAL_ONLY') {
            $officialSlotPay = round($totalSlots * $probCfg['official_hourly_rate']);
            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $bCalc = self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, 0.0);
                $effectiveBoardRate = $bCalc['effective_boarding_rate'];
                $officialBoardingPay = $bCalc['boarding_pay'];
            } else {
                $useBR = $overrideBoardRate > 0 ? $overrideBoardRate : (float)($probCfg['official_boarding_rate'] ?: $effectiveBoardRate);
                $effectiveBoardRate = $useBR;
                $officialBoardingPay = round($boardingDays * $useBR);
            }
            $salaryBySlots = $officialSlotPay;
            $boardingPay = $officialBoardingPay;
        } else {
            if ($hasDiffRates && ($morningSlots > 0 || $eveningSlots > 0)) {
                $salaryBySlots = $morningPay + $eveningPay;
            } else {
                $salaryBySlots = round($totalSlots * $defaultRate);
            }
            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $bCalc = self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, 0.0);
                $effectiveBoardRate = $bCalc['effective_boarding_rate'];
                $boardingPay = $bCalc['boarding_pay'];
            } else {
                $boardingPay = round($boardingDays * $effectiveBoardRate);
            }
        }

        return [
            'total_slots' => $totalSlots,
            'morning_slots' => $morningSlots,
            'evening_slots' => $eveningSlots,
            'morning_rate' => $morningRate,
            'evening_rate' => $eveningRate,
            'morning_pay' => $morningPay,
            'evening_pay' => $eveningPay,
            'salary_by_slots' => $salaryBySlots,
            'boarding_days' => $boardingDays,
            'boarding_pay' => $boardingPay,
            'boarding_base_salary' => $boardingBaseSalary,
            'boarding_std_days' => $boardingStdDays,
            'has_diff_rates' => $hasDiffRates,
            'period_mode' => $periodMode,
            'has_probation_split' => ($periodMode === 'SPLIT'),
            'probation_end_date' => $probCfg['probation_end_date'],
            'official_start_date' => $probCfg['official_start_date'],
            'probation_period_label' => $probCfg['probation_period_label'],
            'official_period_label' => $probCfg['official_period_label'],
            'probation_hourly_rate' => $probCfg['probation_hourly_rate'],
            'official_hourly_rate' => $probCfg['official_hourly_rate'],
            'probation_boarding_rate' => $probCfg['probation_boarding_rate'],
            'official_boarding_rate' => $probCfg['official_boarding_rate'],
            'effective_hourly_rate' => $probCfg['effective_hourly_rate'],
            'effective_boarding_rate' => $effectiveBoardRate,
            'probation_slots' => $probSlots,
            'official_slots' => $officialSlots,
            'probation_slot_pay' => $probSlotPay,
            'official_slot_pay' => $officialSlotPay,
            'probation_boarding_days' => $probBoardingDays,
            'official_boarding_days' => $officialBoardingDays,
            'probation_boarding_pay' => $probBoardingPay,
            'official_boarding_pay' => $officialBoardingPay,
            'probation_subtotal' => $probSlotPay + $probBoardingPay,
            'official_subtotal' => $officialSlotPay + $officialBoardingPay,
            'split_note' => $splitNote
        ];
    }

    private function savePayrollRecord(array $d): void {
        $sql = "INSERT INTO monthly_payroll (
            employee_id, month, year, total_days_x, probation_days_x, official_days_x, substitute_days, total_ot_hours, ot_count, probation_ot_count, official_ot_count,
            total_slots, probation_slots, official_slots, morning_slots, evening_slots, total_boarding_days, probation_boarding_days, official_boarding_days, late_count, total_late_minutes,
            standard_work_days, std_days_manual, base_salary, probation_salary, official_salary, probation_hourly_rate, official_hourly_rate, hourly_rate, morning_rate, evening_rate, boarding_rate, boarding_base_salary, boarding_std_days,
            probation_boarding_rate, official_boarding_rate, probation_end_date,
            salary_by_days, substitute_pay, daily_salary_rate, salary_by_slots, ot_pay, boarding_pay,
            attendance_allowance, efficiency_bonus, lunch_allowance, travel_allowance, bonus, total_income, deductions, uniform_fee, custom_items, net_salary, note, director_review
        ) VALUES (
            :employee_id, :month, :year, :total_days_x, :probation_days_x, :official_days_x, :substitute_days, :total_ot_hours, :ot_count, :probation_ot_count, :official_ot_count,
            :total_slots, :probation_slots, :official_slots, :morning_slots, :evening_slots, :total_boarding_days, :probation_boarding_days, :official_boarding_days, :late_count, :total_late_minutes,
            :standard_work_days, :std_days_manual, :base_salary, :probation_salary, :official_salary, :probation_hourly_rate, :official_hourly_rate, :hourly_rate, :morning_rate, :evening_rate, :boarding_rate, :boarding_base_salary, :boarding_std_days,
            :probation_boarding_rate, :official_boarding_rate, :probation_end_date,
            :salary_by_days, :substitute_pay, :daily_salary_rate, :salary_by_slots, :ot_pay, :boarding_pay,
            :attendance_allowance, :efficiency_bonus, :lunch_allowance, :travel_allowance, :bonus, :total_income, :deductions, :uniform_fee, :custom_items, :net_salary, :note, :director_review
        ) ON DUPLICATE KEY UPDATE
            total_days_x = VALUES(total_days_x),
            probation_days_x = VALUES(probation_days_x),
            official_days_x = VALUES(official_days_x),
            substitute_days = VALUES(substitute_days),
            total_ot_hours = VALUES(total_ot_hours),
            ot_count = VALUES(ot_count),
            probation_ot_count = VALUES(probation_ot_count),
            official_ot_count = VALUES(official_ot_count),
            total_slots = VALUES(total_slots),
            probation_slots = VALUES(probation_slots),
            official_slots = VALUES(official_slots),
            morning_slots = VALUES(morning_slots),
            evening_slots = VALUES(evening_slots),
            total_boarding_days = VALUES(total_boarding_days),
            probation_boarding_days = VALUES(probation_boarding_days),
            official_boarding_days = VALUES(official_boarding_days),
            late_count = VALUES(late_count),
            total_late_minutes = VALUES(total_late_minutes),
            standard_work_days = VALUES(standard_work_days),
            std_days_manual = VALUES(std_days_manual),
            base_salary = VALUES(base_salary),
            probation_salary = VALUES(probation_salary),
            official_salary = VALUES(official_salary),
            probation_hourly_rate = VALUES(probation_hourly_rate),
            official_hourly_rate = VALUES(official_hourly_rate),
            hourly_rate = VALUES(hourly_rate),
            morning_rate = VALUES(morning_rate),
            evening_rate = VALUES(evening_rate),
            boarding_rate = VALUES(boarding_rate),
            boarding_base_salary = VALUES(boarding_base_salary),
            boarding_std_days = VALUES(boarding_std_days),
            probation_boarding_rate = VALUES(probation_boarding_rate),
            official_boarding_rate = VALUES(official_boarding_rate),
            probation_end_date = VALUES(probation_end_date),
            salary_by_days = VALUES(salary_by_days),
            substitute_pay = VALUES(substitute_pay),
            daily_salary_rate = VALUES(daily_salary_rate),
            salary_by_slots = VALUES(salary_by_slots),
            ot_pay = VALUES(ot_pay),
            boarding_pay = VALUES(boarding_pay),
            attendance_allowance = VALUES(attendance_allowance),
            efficiency_bonus = VALUES(efficiency_bonus),
            lunch_allowance = VALUES(lunch_allowance),
            travel_allowance = VALUES(travel_allowance),
            bonus = VALUES(bonus),
            total_income = VALUES(total_income),
            deductions = VALUES(deductions),
            uniform_fee = VALUES(uniform_fee),
            custom_items = VALUES(custom_items),
            net_salary = VALUES(net_salary),
            note = VALUES(note),
            director_review = VALUES(director_review)";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            ':employee_id' => $d['employee_id'],
            ':month' => $d['month'],
            ':year' => $d['year'],
            ':total_days_x' => $d['total_days_x'],
            ':probation_days_x' => $d['probation_days_x'] ?? 0,
            ':official_days_x' => $d['official_days_x'] ?? 0,
            ':substitute_days' => $d['substitute_days'] ?? 0,
            ':total_ot_hours' => $d['total_ot_hours'],
            ':ot_count' => $d['ot_count'],
            ':probation_ot_count' => $d['probation_ot_count'] ?? 0,
            ':official_ot_count' => $d['official_ot_count'] ?? 0,
            ':total_slots' => $d['total_slots'],
            ':probation_slots' => $d['probation_slots'] ?? 0,
            ':official_slots' => $d['official_slots'] ?? 0,
            ':morning_slots' => array_key_exists('morning_slots', $d) ? $d['morning_slots'] : null,
            ':evening_slots' => array_key_exists('evening_slots', $d) ? $d['evening_slots'] : null,
            ':total_boarding_days' => $d['total_boarding_days'],
            ':probation_boarding_days' => $d['probation_boarding_days'] ?? 0,
            ':official_boarding_days' => $d['official_boarding_days'] ?? 0,
            ':late_count' => $d['late_count'],
            ':total_late_minutes' => $d['total_late_minutes'],
            ':standard_work_days' => $d['standard_work_days'] ?? 26.0,
            ':std_days_manual' => !empty($d['std_days_manual']) ? 1 : 0,
            ':base_salary' => $d['base_salary'],
            ':probation_salary' => $d['probation_salary'] ?? 0,
            ':official_salary' => $d['official_salary'] ?? $d['base_salary'],
            ':probation_hourly_rate' => $d['probation_hourly_rate'] ?? 0,
            ':official_hourly_rate' => $d['official_hourly_rate'] ?? 0,
            ':hourly_rate' => $d['hourly_rate'] ?? 0,
            ':morning_rate' => $d['morning_rate'] ?? 0,
            ':evening_rate' => $d['evening_rate'] ?? 0,
            ':boarding_rate' => $d['boarding_rate'] ?? 0,
            ':boarding_base_salary' => $d['boarding_base_salary'] ?? 0,
            ':boarding_std_days' => $d['boarding_std_days'] ?? 0,
            ':probation_boarding_rate' => $d['probation_boarding_rate'] ?? 0,
            ':official_boarding_rate' => $d['official_boarding_rate'] ?? 0,
            ':probation_end_date' => !empty($d['probation_end_date']) ? $d['probation_end_date'] : null,
            ':salary_by_days' => $d['salary_by_days'],
            ':substitute_pay' => $d['substitute_pay'] ?? 0,
            ':daily_salary_rate' => $d['daily_salary_rate'] ?? 0,
            ':salary_by_slots' => $d['salary_by_slots'],
            ':ot_pay' => $d['ot_pay'],
            ':boarding_pay' => $d['boarding_pay'],
            ':attendance_allowance' => $d['attendance_allowance'],
            ':efficiency_bonus' => $d['efficiency_bonus'] ?? 0,
            ':lunch_allowance' => $d['lunch_allowance'],
            ':travel_allowance' => $d['travel_allowance'] ?? 0,
            ':bonus' => $d['bonus'],
            ':total_income' => $d['total_income'],
            ':deductions' => $d['deductions'],
            ':uniform_fee' => $d['uniform_fee'] ?? 0,
            ':custom_items' => isset($d['custom_items']) ? (is_string($d['custom_items']) ? $d['custom_items'] : self::encodeCustomItems($d['custom_items'])) : '[]',
            ':net_salary' => $d['net_salary'],
            ':note' => $d['note'] ?? '',
            ':director_review' => $d['director_review'] ?? ''
        ]);
    }

    /**
     * Tự động đồng bộ ngày công chuẩn theo lịch thực tế của tháng/năm cho các bản ghi chưa chỉnh tay (std_days_manual = 0).
     * Giải quyết triệt để dữ liệu cũ đã lưu mặc định 26 ngày (VD Tháng 11/2026 có 5 CN -> tự về 25 ngày cho nghỉ CN, 21 ngày cho T2-T6).
     */
    private function syncRowAutoStdDays(array &$r, int $month, int $year): void {
        $customItems = self::parseCustomItems($r['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);
        $r['custom_items'] = $customItems;

        if (($r['salary_type'] ?? '') !== 'FIXED') {
            return;
        }
        $isManual = !empty($r['std_days_manual']);
        $mode = WorkDaysHelper::inferMode($r);
        $currentStd = (float)($r['standard_work_days'] ?? 0);
        $targetStd = $currentStd;

        if (!$isManual && $mode !== WorkDaysHelper::MODE_FIXED) {
            $targetStd = WorkDaysHelper::calculateForEmployee($r, $month, $year, 26.0);
        } elseif ($targetStd <= 0) {
            $targetStd = WorkDaysHelper::calculateForEmployee($r, $month, $year, 26.0);
        }

        $base = (float)($r['base_salary'] ?? 0);
        if ($targetStd <= 0) $targetStd = 26.0;
        $dailyRate = ($base > 0) ? round($base / $targetStd, 2) : 0.0;

        if (abs($currentStd - $targetStd) > 0.01) {
            $r['standard_work_days'] = $targetStd;
            $r['daily_salary_rate'] = $dailyRate;

            $isOnlineOrExempt = (($r['employee_code'] ?? '') === 'NV001')
                             || ((int)($r['employee_id'] ?? 0) === 25)
                             || (stripos($r['full_name'] ?? '', 'Kiều Trân') !== false)
                             || (stripos($r['position'] ?? '', 'online') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'online') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'khoán') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'không chấm') !== false);

            $daysX = (float)($r['total_days_x'] ?? 0);
            if ($isOnlineOrExempt) {
                $daysX = $targetStd;
                $r['total_days_x'] = $daysX;
                $r['salary_by_days'] = $base;
            } elseif ((float)($r['probation_salary'] ?? 0) <= 0) {
                $r['salary_by_days'] = ($daysX == $targetStd) ? $base : round(($base / $targetStd) * $daysX);
            }

            $subDays = ($month === 11) ? (float)($r['substitute_days'] ?? 0) : 0.0;
            $subPay = ($month === 11 && $subDays > 0) ? round($subDays * $dailyRate) : (float)($r['substitute_pay'] ?? 0);
            if ($month !== 11) $subPay = 0.0;
            $r['substitute_pay'] = $subPay;

            $uniformFee = ($month === 11) ? (float)($r['uniform_fee'] ?? 0) : 0.0;
            $totalIncome = (float)$r['salary_by_days']
                         + $subPay
                         + (float)($r['salary_by_slots'] ?? 0)
                         + (float)($r['ot_pay'] ?? 0)
                         + (float)($r['boarding_pay'] ?? 0)
                         + (float)($r['attendance_allowance'] ?? 0)
                         + (float)($r['efficiency_bonus'] ?? 0)
                         + (float)($r['lunch_allowance'] ?? 0)
                         + (float)($r['travel_allowance'] ?? 0)
                         + (float)($r['bonus'] ?? 0)
                         + $uniformFee
                         + $customSums['add'];
            $netSalary = max(0, $totalIncome - (float)($r['deductions'] ?? 0) - $customSums['deduct']);

            $r['total_income'] = $totalIncome;
            $r['net_salary'] = $netSalary;

            // Lưu đồng bộ ngược lại CSDL để lần đọc sau & xuất báo cáo khớp 100%
            if (!empty($r['employee_id'])) {
                try {
                    $upd = $this->db->prepare("
                        UPDATE monthly_payroll SET
                            standard_work_days = :std,
                            daily_salary_rate = :rate,
                            total_days_x = :days_x,
                            salary_by_days = :sal_days,
                            substitute_pay = :sub_pay,
                            total_income = :total_inc,
                            net_salary = :net
                        WHERE employee_id = :emp_id AND month = :m AND year = :y
                    ");
                    $upd->execute([
                        ':std' => $targetStd,
                        ':rate' => $dailyRate,
                        ':days_x' => $r['total_days_x'],
                        ':sal_days' => $r['salary_by_days'],
                        ':sub_pay' => $subPay,
                        ':total_inc' => $totalIncome,
                        ':net' => $netSalary,
                        ':emp_id' => (int)$r['employee_id'],
                        ':m' => $month,
                        ':y' => $year
                    ]);
                } catch (Throwable $e) {}
            }
        } else {
            $r['standard_work_days'] = $targetStd;
            if ($base > 0) {
                $r['daily_salary_rate'] = $dailyRate;
            }
            // Nếu tháng 11 có tiền áo hoàn trả (uniform_fee > 0), đảm bảo total_income & net_salary đã cộng đúng
            $uFee = ($month === 11) ? (float)($r['uniform_fee'] ?? 0) : 0.0;
            if ($uFee > 0) {
                $expTotal = (float)($r['salary_by_days'] ?? 0)
                          + (float)($r['substitute_pay'] ?? 0)
                          + (float)($r['salary_by_slots'] ?? 0)
                          + (float)($r['ot_pay'] ?? 0)
                          + (float)($r['boarding_pay'] ?? 0)
                          + (float)($r['attendance_allowance'] ?? 0)
                          + (float)($r['efficiency_bonus'] ?? 0)
                          + (float)($r['lunch_allowance'] ?? 0)
                          + (float)($r['travel_allowance'] ?? 0)
                          + (float)($r['bonus'] ?? 0)
                          + $uFee
                          + $customSums['add'];
                $expNet = max(0, $expTotal - (float)($r['deductions'] ?? 0) - $customSums['deduct']);
                if (abs((float)($r['total_income'] ?? 0) - $expTotal) > 1 || abs((float)($r['net_salary'] ?? 0) - $expNet) > 1) {
                    $r['total_income'] = $expTotal;
                    $r['net_salary'] = $expNet;
                    if (!empty($r['employee_id'])) {
                        try {
                            $this->db->prepare("UPDATE monthly_payroll SET total_income = :ti, net_salary = :ns WHERE employee_id = :eid AND month = :m AND year = :y")
                                ->execute([':ti' => $expTotal, ':ns' => $expNet, ':eid' => (int)$r['employee_id'], ':m' => $month, ':y' => $year]);
                        } catch (Throwable $e) {}
                    }
                }
            }
        }
    }

    /**
     * Tự động đồng bộ và gắn chi tiết 2 bảng lương Thử việc / Chính thức cho giáo viên LƯƠNG CỨNG (FIXED)
     */
    private function syncRowFixedProbationSplit(array &$r, int $month, int $year): void {
        if (($r['salary_type'] ?? '') !== 'FIXED') {
            return;
        }
        $customItems = self::parseCustomItems($r['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);
        $r['custom_items'] = $customItems;

        $savedProbEnd = trim((string)($r['saved_probation_end_date'] ?? ''));
        $empProbEnd = trim((string)($r['emp_probation_end_date'] ?? ''));
        $preferProfile = ($savedProbEnd === '' || ($empProbEnd !== '' && $savedProbEnd !== $empProbEnd));

        $probCfg = self::resolveFixedProbationConfig($r, [], $month, $year, $preferProfile);
        $r['period_mode'] = $probCfg['period_mode'];
        $r['has_probation_split'] = $probCfg['has_probation_split'];
        $r['probation_end_date'] = $probCfg['probation_end_date'];
        $r['official_start_date'] = $probCfg['official_start_date'];
        $r['probation_period_label'] = $probCfg['probation_period_label'];
        $r['official_period_label'] = $probCfg['official_period_label'];
        $r['probation_salary'] = $probCfg['probation_salary'];
        $r['official_salary'] = $probCfg['official_salary'];
        $r['probation_ot_rate'] = $probCfg['probation_ot_rate'];
        $r['official_ot_rate'] = $probCfg['official_ot_rate'];

        if ($probCfg['period_mode'] === 'NONE') {
            return;
        }

        $empId = (int)($r['employee_id'] ?? $r['id'] ?? 0);
        $stdDays = (float)($r['standard_work_days'] ?? 0);
        if ($stdDays <= 0) {
            $stdDays = WorkDaysHelper::calculateForEmployee($r, $month, $year, 26.0);
        }
        $r['probation_daily_rate'] = $probCfg['probation_salary'] > 0 ? round($probCfg['probation_salary'] / $stdDays, 2) : 0.0;
        $r['official_daily_rate'] = $probCfg['official_salary'] > 0 ? round($probCfg['official_salary'] / $stdDays, 2) : 0.0;

        $savedProbDays = (float)($r['probation_days_x'] ?? 0);
        $savedOffDays = (float)($r['official_days_x'] ?? 0);
        $savedProbOt = (float)($r['probation_ot_count'] ?? 0);
        $savedOffOt = (float)($r['official_ot_count'] ?? 0);
        $isSyncedWithProbEnd = ($savedProbEnd !== '' && $savedProbEnd === $probCfg['probation_end_date']);
        $hasSavedSplit = $isSyncedWithProbEnd
            && ($probCfg['period_mode'] !== 'SPLIT' || $savedProbDays > 0 || $savedOffDays > 0 || $savedProbOt > 0 || $savedOffOt > 0);

        if (!$hasSavedSplit && $empId > 0) {
            $startDate = sprintf('%04d-%02d-01', $year, $month);
            $daysInMonth = (int)date('t', strtotime($startDate));
            $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
            $attStmt = $this->db->prepare("SELECT * FROM daily_attendance WHERE employee_id = :emp_id AND work_date BETWEEN :start AND :end");
            $attStmt->execute([':emp_id' => $empId, ':start' => $startDate, ':end' => $endDate]);
            $attList = $attStmt->fetchAll();

            $cfgStmt = $this->db->prepare("SELECT * FROM system_config WHERE branch_id = :bid LIMIT 1");
            $cfgStmt->execute([':bid' => (int)($r['branch_id'] ?? 1)]);
            $cfg = $cfgStmt->fetch() ?: ['lunch_allowance' => 25000, 'default_ot_rate' => 120000];

            $isOnlineOrExempt = (($r['employee_code'] ?? '') === 'NV001')
                             || ($empId === 25)
                             || (stripos($r['full_name'] ?? '', 'Kiều Trân') !== false)
                             || (stripos($r['position'] ?? '', 'online') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'online') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'khoán') !== false)
                             || (stripos($r['emp_notes'] ?? '', 'không chấm') !== false);

            $bd = self::calculateFixedWorkSplit($attList, $r, $cfg, $month, $year, $stdDays, $isOnlineOrExempt, $preferProfile);

            $r['base_salary'] = $bd['effective_base_salary'];
            $r['daily_salary_rate'] = $bd['daily_salary_rate'];
            $r['total_days_x'] = $bd['total_days_x'];
            $r['probation_days_x'] = $bd['probation_days_x'];
            $r['official_days_x'] = $bd['official_days_x'];
            $r['salary_by_days'] = $bd['salary_by_days'];
            $r['probation_salary_by_days'] = $bd['probation_salary_by_days'];
            $r['official_salary_by_days'] = $bd['official_salary_by_days'];
            $r['ot_count'] = $bd['ot_count'];
            $r['total_ot_hours'] = $bd['total_ot_hours'];
            $r['probation_ot_count'] = $bd['probation_ot_count'];
            $r['official_ot_count'] = $bd['official_ot_count'];
            $r['ot_pay'] = $bd['ot_pay'];
            $r['probation_ot_pay'] = $bd['probation_ot_pay'];
            $r['official_ot_pay'] = $bd['official_ot_pay'];
            $r['lunch_allowance'] = $bd['lunch_allowance'];
            $r['probation_lunch_pay'] = $bd['probation_lunch_pay'];
            $r['official_lunch_pay'] = $bd['official_lunch_pay'];
            $r['probation_subtotal'] = $bd['probation_subtotal'];
            $r['official_subtotal'] = $bd['official_subtotal'];

            $uFee = ($month === 11) ? (float)($r['uniform_fee'] ?? 0) : 0.0;
            $subPay = ($month === 11) ? (float)($r['substitute_pay'] ?? 0) : 0.0;
            $totalIncome = $bd['salary_by_days']
                         + $subPay
                         + (float)($r['salary_by_slots'] ?? 0)
                         + $bd['ot_pay']
                         + (float)($r['boarding_pay'] ?? 0)
                         + (float)($r['attendance_allowance'] ?? 0)
                         + (float)($r['efficiency_bonus'] ?? 0)
                         + $bd['lunch_allowance']
                         + (float)($r['travel_allowance'] ?? 0)
                         + (float)($r['bonus'] ?? 0)
                         + $uFee
                         + $customSums['add'];
            $netSalary = max(0, $totalIncome - (float)($r['deductions'] ?? 0) - $customSums['deduct']);
            $r['total_income'] = $totalIncome;
            $r['net_salary'] = $netSalary;

            if ($bd['has_probation_split']) {
                if (empty($r['note']) || stripos($r['note'], '[2 bảng lương]') !== false || stripos($r['note'], 'thử việc') !== false) {
                    $r['note'] = $bd['split_note'];
                }
                if (empty($r['director_review']) || stripos($r['director_review'], '[2 bảng lương]') !== false || stripos($r['director_review'], 'thử việc') !== false) {
                    $r['director_review'] = $bd['split_note'];
                }
            }

            try {
                $upd = $this->db->prepare("
                    UPDATE monthly_payroll SET
                        base_salary = :base_sal,
                        probation_salary = :p_sal,
                        official_salary = :o_sal,
                        probation_end_date = :p_end,
                        daily_salary_rate = :d_rate,
                        total_days_x = :days_x,
                        probation_days_x = :p_days,
                        official_days_x = :o_days,
                        salary_by_days = :sal_days,
                        ot_count = :ot_cnt,
                        total_ot_hours = :ot_h,
                        probation_ot_count = :p_ot,
                        official_ot_count = :o_ot,
                        ot_pay = :ot_pay,
                        lunch_allowance = :lunch,
                        total_income = :ti,
                        net_salary = :ns,
                        note = :note,
                        director_review = :rev
                    WHERE employee_id = :eid AND month = :m AND year = :y
                ");
                $upd->execute([
                    ':base_sal' => $r['base_salary'],
                    ':p_sal' => $r['probation_salary'],
                    ':o_sal' => $r['official_salary'],
                    ':p_end' => $probCfg['probation_end_date'],
                    ':d_rate' => $r['daily_salary_rate'],
                    ':days_x' => $r['total_days_x'],
                    ':p_days' => $r['probation_days_x'],
                    ':o_days' => $r['official_days_x'],
                    ':sal_days' => $r['salary_by_days'],
                    ':ot_cnt' => $r['ot_count'],
                    ':ot_h' => $r['total_ot_hours'],
                    ':p_ot' => $r['probation_ot_count'],
                    ':o_ot' => $r['official_ot_count'],
                    ':ot_pay' => $r['ot_pay'],
                    ':lunch' => $r['lunch_allowance'],
                    ':ti' => $totalIncome,
                    ':ns' => $netSalary,
                    ':note' => $r['note'],
                    ':rev' => $r['director_review'],
                    ':eid' => $empId,
                    ':m' => $month,
                    ':y' => $year
                ]);
            } catch (Throwable $e) {}
        } elseif ($probCfg['period_mode'] === 'SPLIT') {
            $pSalPay = round(($probCfg['probation_salary'] / $stdDays) * $savedProbDays);
            $oSalPay = round(($probCfg['official_salary'] / $stdDays) * $savedOffDays);
            $pOtPay = round($savedProbOt * $probCfg['probation_ot_rate']);
            $oOtPay = round($savedOffOt * $probCfg['official_ot_rate']);
            $isTanNhut = ((int)($r['branch_id'] ?? 0) === 2);
            $hasLunch = !$isTanNhut && (!isset($r['has_lunch_allowance']) || (int)$r['has_lunch_allowance'] === 1);
            $lunchRate = 25000.0;
            $pLunch = $hasLunch ? round($savedProbDays * $lunchRate) : 0.0;
            $oLunch = $hasLunch ? round($savedOffDays * $lunchRate) : 0.0;

            $r['probation_days_x'] = round($savedProbDays, 1);
            $r['official_days_x'] = round($savedOffDays, 1);
            $r['probation_ot_count'] = round($savedProbOt, 2);
            $r['official_ot_count'] = round($savedOffOt, 2);
            $r['probation_salary_by_days'] = $pSalPay;
            $r['official_salary_by_days'] = $oSalPay;
            $r['probation_ot_pay'] = $pOtPay;
            $r['official_ot_pay'] = $oOtPay;
            $r['probation_lunch_pay'] = $pLunch;
            $r['official_lunch_pay'] = $oLunch;
            $r['probation_subtotal'] = $pSalPay + $pOtPay + $pLunch;
            $r['official_subtotal'] = $oSalPay + $oOtPay + $oLunch;
        }
    }

    /**
     * Tự động đồng bộ và gắn chi tiết 2 bảng lương Thử việc / Chính thức cho giáo viên HOURLY (VD: Cô Kim Hương, Cô Vui...)
     */
    private function syncRowHourlyProbationSplit(array &$r, int $month, int $year): void {
        if (($r['salary_type'] ?? '') !== 'HOURLY') {
            return;
        }
        $customItems = self::parseCustomItems($r['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);
        $r['custom_items'] = $customItems;

        $savedMonthlyRate = (float)($r['saved_hourly_rate'] ?? 0);
        $savedMonthlyBoardRate = (float)($r['saved_boarding_rate'] ?? 0);
        $savedBoardBase = (float)($r['saved_boarding_base_salary'] ?? 0);
        $empBoardBase = (float)($r['emp_boarding_base_salary'] ?? 0);
        $boardingBaseSalary = $savedBoardBase > 0 ? $savedBoardBase : $empBoardBase;
        $savedBoardStd = (float)($r['boarding_std_days'] ?? 0);
        $boardingStdDays = $boardingBaseSalary > 0
            ? self::resolveBoardingStdDays($r, $month, $year, $savedBoardStd)
            : 0.0;
        $r['boarding_base_salary'] = $boardingBaseSalary;
        $r['boarding_std_days'] = $boardingStdDays;

        $savedProbEnd = trim((string)($r['saved_probation_end_date'] ?? ''));
        $empProbEnd = trim((string)($r['emp_probation_end_date'] ?? ''));
        $preferProfile = ($savedProbEnd === '' || ($empProbEnd !== '' && $savedProbEnd !== $empProbEnd));

        $probCfg = self::resolveHourlyProbationConfig($r, [], $month, $year, $preferProfile);
        $r['period_mode'] = $probCfg['period_mode'];
        $r['has_probation_split'] = $probCfg['has_probation_split'];
        $r['probation_end_date'] = $probCfg['probation_end_date'];
        $r['official_start_date'] = $probCfg['official_start_date'];
        $r['probation_period_label'] = $probCfg['probation_period_label'];
        $r['official_period_label'] = $probCfg['official_period_label'];
        $r['probation_hourly_rate'] = $probCfg['probation_hourly_rate'];
        $r['official_hourly_rate'] = $probCfg['official_hourly_rate'];
        $r['probation_boarding_rate'] = $probCfg['probation_boarding_rate'];
        $r['official_boarding_rate'] = $probCfg['official_boarding_rate'];
        $r['effective_boarding_rate'] = ($boardingBaseSalary > 0 && $boardingStdDays > 0)
            ? round($boardingBaseSalary / $boardingStdDays, 2)
            : ($savedMonthlyBoardRate > 0 ? $savedMonthlyBoardRate : $probCfg['effective_boarding_rate']);

        $isSyncedWithProbEnd = ($savedProbEnd !== '' && $savedProbEnd === $probCfg['probation_end_date']);

        if ($probCfg['period_mode'] === 'NONE') {
            $r['effective_hourly_rate'] = $savedMonthlyRate > 0 ? $savedMonthlyRate : $probCfg['effective_hourly_rate'];
            if ($savedMonthlyRate > 0) {
                $r['hourly_rate'] = $savedMonthlyRate;
            }
            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $r['boarding_rate'] = $r['effective_boarding_rate'];
            } elseif ($savedMonthlyBoardRate > 0) {
                $r['boarding_rate'] = $savedMonthlyBoardRate;
            }
            return;
        }

        if ($probCfg['period_mode'] === 'OFFICIAL_ONLY') {
            $useRate = ($isSyncedWithProbEnd && $savedMonthlyRate > 0) ? $savedMonthlyRate : $probCfg['official_hourly_rate'];
            $useBoardRate = ($boardingBaseSalary > 0 && $boardingStdDays > 0)
                ? round($boardingBaseSalary / $boardingStdDays, 2)
                : ($savedMonthlyBoardRate > 0 ? $savedMonthlyBoardRate : $probCfg['official_boarding_rate']);
            $r['effective_hourly_rate'] = $useRate;
            $r['hourly_rate'] = $useRate;
            $r['effective_boarding_rate'] = $useBoardRate;
            $r['boarding_rate'] = $useBoardRate;
            $r['boarding_allowance'] = $useBoardRate;
        } elseif ($probCfg['period_mode'] === 'PROBATION_ONLY') {
            $useRate = ($isSyncedWithProbEnd && $savedMonthlyRate > 0) ? $savedMonthlyRate : $probCfg['probation_hourly_rate'];
            $useBoardRate = ($boardingBaseSalary > 0 && $boardingStdDays > 0)
                ? round($boardingBaseSalary / $boardingStdDays, 2)
                : ($savedMonthlyBoardRate > 0 ? $savedMonthlyBoardRate : $probCfg['probation_boarding_rate']);
            $r['effective_hourly_rate'] = $useRate;
            $r['hourly_rate'] = $useRate;
            $r['effective_boarding_rate'] = $useBoardRate;
            $r['boarding_rate'] = $useBoardRate;
            $r['boarding_allowance'] = $useBoardRate;
        } else {
            $r['effective_hourly_rate'] = $probCfg['effective_hourly_rate'];
            $r['hourly_rate'] = $probCfg['effective_hourly_rate'];
        }

        $empId = (int)($r['employee_id'] ?? $r['id'] ?? 0);
        $savedProbSlots = (float)($r['probation_slots'] ?? 0);
        $savedOffSlots = (float)($r['official_slots'] ?? 0);
        $savedProbBoard = round((float)($r['probation_boarding_days'] ?? 0), 1);
        $savedOffBoard = round((float)($r['official_boarding_days'] ?? 0), 1);
        $hasSavedSplit = $isSyncedWithProbEnd
            && ($probCfg['period_mode'] !== 'SPLIT' || $savedProbSlots > 0 || $savedOffSlots > 0 || $savedProbBoard > 0 || $savedOffBoard > 0);

        if (!$hasSavedSplit && $empId > 0) {
            // Bản ghi cũ chưa đồng bộ theo ngày kết thúc thử việc mới -> tự động tính từ daily_attendance và lưu đồng bộ
            $startDate = sprintf('%04d-%02d-01', $year, $month);
            $daysInMonth = (int)date('t', strtotime($startDate));
            $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
            $attStmt = $this->db->prepare("SELECT * FROM daily_attendance WHERE employee_id = :emp_id AND work_date BETWEEN :start AND :end");
            $attStmt->execute([':emp_id' => $empId, ':start' => $startDate, ':end' => $endDate]);
            $attList = $attStmt->fetchAll();

            $empForCalc = $r;
            if ($preferProfile) {
                $empForCalc['probation_hourly_rate'] = $probCfg['probation_hourly_rate'];
                $empForCalc['official_hourly_rate'] = $probCfg['official_hourly_rate'];
                $empForCalc['probation_boarding_rate'] = $probCfg['probation_boarding_rate'];
                $empForCalc['official_boarding_rate'] = $probCfg['official_boarding_rate'];
                $empForCalc['probation_end_date'] = $probCfg['probation_end_date'];
            }

            $bd = self::calculateHourlySlots($attList, $empForCalc, [], $month, $year);
            $r['probation_slots'] = $bd['probation_slots'];
            $r['official_slots'] = $bd['official_slots'];
            $r['probation_boarding_days'] = $bd['probation_boarding_days'];
            $r['official_boarding_days'] = $bd['official_boarding_days'];
            $r['total_slots'] = $bd['total_slots'];
            $r['total_boarding_days'] = $bd['boarding_days'];
            $r['salary_by_slots'] = $bd['salary_by_slots'];
            $r['boarding_pay'] = $bd['boarding_pay'];
            $r['probation_slot_pay'] = $bd['probation_slot_pay'];
            $r['official_slot_pay'] = $bd['official_slot_pay'];
            $r['probation_boarding_pay'] = $bd['probation_boarding_pay'];
            $r['official_boarding_pay'] = $bd['official_boarding_pay'];
            $r['probation_subtotal'] = $bd['probation_subtotal'];
            $r['official_subtotal'] = $bd['official_subtotal'];
            $r['hourly_rate'] = $bd['effective_hourly_rate'];
            $r['effective_hourly_rate'] = $bd['effective_hourly_rate'];
            $r['effective_boarding_rate'] = $bd['effective_boarding_rate'];
            $r['boarding_rate'] = $bd['effective_boarding_rate'];
            $r['boarding_base_salary'] = $bd['boarding_base_salary'];
            $r['boarding_std_days'] = $bd['boarding_std_days'];

            $totalIncome = $bd['salary_by_slots']
                         + $bd['boarding_pay']
                         + (float)($r['attendance_allowance'] ?? 0)
                         + (float)($r['efficiency_bonus'] ?? 0)
                         + (float)($r['travel_allowance'] ?? 0)
                         + (float)($r['bonus'] ?? 0)
                         + $customSums['add'];
            $netSalary = max(0, $totalIncome - (float)($r['deductions'] ?? 0) - $customSums['deduct']);
            $r['total_income'] = $totalIncome;
            $r['net_salary'] = $netSalary;

            if ($bd['has_probation_split']) {
                if (empty($r['note']) || stripos($r['note'], '[2 bảng lương]') !== false || stripos($r['note'], 'thử việc') !== false || stripos($r['note'], '9.67 ca') !== false) {
                    $r['note'] = $bd['split_note'];
                }
                if (empty($r['director_review']) || stripos($r['director_review'], '[2 bảng lương]') !== false || stripos($r['director_review'], 'thử việc') !== false || stripos($r['director_review'], '9.67 ca') !== false) {
                    $r['director_review'] = $bd['split_note'];
                }
            }

            try {
                $upd = $this->db->prepare("
                    UPDATE monthly_payroll SET
                        total_slots = :total_slots,
                        probation_slots = :p_slots,
                        official_slots = :o_slots,
                        total_boarding_days = :b_days,
                        probation_boarding_days = :p_bdays,
                        official_boarding_days = :o_bdays,
                        hourly_rate = :hr,
                        boarding_rate = :br,
                        boarding_base_salary = :b_base,
                        boarding_std_days = :b_std,
                        probation_hourly_rate = :p_hr,
                        official_hourly_rate = :o_hr,
                        probation_boarding_rate = :p_br,
                        official_boarding_rate = :o_br,
                        probation_end_date = :p_end,
                        salary_by_slots = :sal_slots,
                        boarding_pay = :b_pay,
                        total_income = :ti,
                        net_salary = :ns,
                        note = :note,
                        director_review = :rev
                    WHERE employee_id = :eid AND month = :m AND year = :y
                ");
                $upd->execute([
                    ':total_slots' => $r['total_slots'],
                    ':p_slots' => $r['probation_slots'],
                    ':o_slots' => $r['official_slots'],
                    ':b_days' => $r['total_boarding_days'],
                    ':p_bdays' => $r['probation_boarding_days'],
                    ':o_bdays' => $r['official_boarding_days'],
                    ':hr' => $r['hourly_rate'],
                    ':br' => $r['boarding_rate'],
                    ':b_base' => $r['boarding_base_salary'],
                    ':b_std' => $r['boarding_std_days'],
                    ':p_hr' => $r['probation_hourly_rate'],
                    ':o_hr' => $r['official_hourly_rate'],
                    ':p_br' => $r['probation_boarding_rate'],
                    ':o_br' => $r['official_boarding_rate'],
                    ':p_end' => $probCfg['probation_end_date'],
                    ':sal_slots' => $r['salary_by_slots'],
                    ':b_pay' => $r['boarding_pay'],
                    ':ti' => $totalIncome,
                    ':ns' => $netSalary,
                    ':note' => $r['note'],
                    ':rev' => $r['director_review'],
                    ':eid' => $empId,
                    ':m' => $month,
                    ':y' => $year
                ]);
            } catch (Throwable $e) {}
        } elseif ($probCfg['period_mode'] === 'SPLIT') {
            // Đã có dữ liệu tách lưu trong CSDL -> tính các trường subtotal để hiển thị
            $pRate = (float)$r['probation_hourly_rate'];
            $oRate = (float)$r['official_hourly_rate'];
            $pBRate = (float)$r['probation_boarding_rate'];
            $oBRate = (float)$r['official_boarding_rate'];

            $pSlotPay = round($savedProbSlots * $pRate);
            $oSlotPay = round($savedOffSlots * $oRate);
            if ($boardingBaseSalary > 0 && $boardingStdDays > 0) {
                $pBoardPay = round(($boardingBaseSalary / $boardingStdDays) * $savedProbBoard);
                $totBoardSaved = round($savedProbBoard + $savedOffBoard, 1);
                $oBoardPay = ($totBoardSaved > 0 && abs($totBoardSaved - $boardingStdDays) < 0.01)
                    ? max(0.0, $boardingBaseSalary - $pBoardPay)
                    : round(($boardingBaseSalary / $boardingStdDays) * $savedOffBoard);
            } else {
                $pBoardPay = round($savedProbBoard * $pBRate);
                $oBoardPay = round($savedOffBoard * $oBRate);
            }

            $r['probation_slots'] = round($savedProbSlots, 2);
            $r['official_slots'] = round($savedOffSlots, 2);
            $r['probation_boarding_days'] = $savedProbBoard;
            $r['official_boarding_days'] = $savedOffBoard;
            $r['probation_slot_pay'] = $pSlotPay;
            $r['official_slot_pay'] = $oSlotPay;
            $r['probation_boarding_pay'] = $pBoardPay;
            $r['official_boarding_pay'] = $oBoardPay;
            $r['probation_subtotal'] = $pSlotPay + $pBoardPay;
            $r['official_subtotal'] = $oSlotPay + $oBoardPay;
        }
    }

    /**
     * Đồng bộ thông số tách Ca Sáng / Ca Chiều-Tối cho giáo viên lương theo giờ (VD: Cô Ngọc hoặc GV tự bật tách ca)
     * Ưu tiên số liệu đã chỉnh tay lưu trong monthly_payroll, chỉ fallback sang daily_attendance nếu chưa lưu.
     */
    private function syncRowHourlyDiffRates(array &$r, int $month, int $year): void {
        if (($r['salary_type'] ?? '') !== 'HOURLY') {
            return;
        }

        $isCoNgoc = self::isCoNgoc($r);
        $hasSavedM = array_key_exists('morning_slots', $r) && $r['morning_slots'] !== null && $r['morning_slots'] !== '';
        $hasSavedE = array_key_exists('evening_slots', $r) && $r['evening_slots'] !== null && $r['evening_slots'] !== '';
        $savedMRate = (float)($r['morning_rate'] ?? 0);
        $savedERate = (float)($r['evening_rate'] ?? 0);
        $empMRate = (float)($r['emp_morning_rate'] ?? 0);
        $empERate = (float)($r['emp_evening_rate'] ?? 0);
        $useMRate = $savedMRate > 0 ? $savedMRate : $empMRate;
        $useERate = $savedERate > 0 ? $savedERate : $empERate;

        $hasDiffRates = $isCoNgoc || $hasSavedM || $hasSavedE || ($useMRate > 0 && $useERate > 0 && abs($useMRate - $useERate) > 0.01);
        if (!$hasDiffRates) {
            $r['has_diff_rates'] = false;
            return;
        }

        $mRate = $useMRate > 0 ? $useMRate : 120000.0;
        $eRate = $useERate > 0 ? $useERate : 100000.0;

        if ($hasSavedM || $hasSavedE) {
            $mSlots = round((float)($r['morning_slots'] ?? 0), 2);
            $eSlots = round((float)($r['evening_slots'] ?? 0), 2);
        } else {
            // Bản ghi cũ chưa lưu morning_slots/evening_slots -> tính từ chấm công tháng
            $empId = (int)($r['employee_id'] ?? $r['id'] ?? 0);
            $mSlots = 0.0;
            $eSlots = 0.0;
            if ($empId > 0) {
                $startDate = sprintf('%04d-%02d-01', $year, $month);
                $daysInMonth = (int)date('t', strtotime($startDate));
                $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);
                $attStmt = $this->db->prepare("SELECT * FROM daily_attendance WHERE employee_id = :emp_id AND work_date BETWEEN :start AND :end");
                $attStmt->execute([':emp_id' => $empId, ':start' => $startDate, ':end' => $endDate]);
                $attList = $attStmt->fetchAll();
                $bd = self::calculateHourlySlots($attList, $r, [], $month, $year);
                $mSlots = $bd['morning_slots'];
                $eSlots = $bd['evening_slots'];
            }
            // Dự phòng giải hệ phương trình nếu chấm công trống nhưng đã có tổng ca & tiền ca
            $totSlots = (float)($r['total_slots'] ?? 0);
            $salSlots = (float)($r['salary_by_slots'] ?? 0);
            if ($mSlots == 0 && $eSlots == 0 && $totSlots > 0 && $salSlots > 0 && abs($mRate - $eRate) > 1) {
                $computedM = round(($salSlots - $eRate * $totSlots) / ($mRate - $eRate), 2);
                if ($computedM >= 0 && $computedM <= $totSlots) {
                    $mSlots = $computedM;
                    $eSlots = round($totSlots - $computedM, 2);
                } else {
                    $eSlots = $totSlots;
                }
            }
        }

        $r['has_diff_rates'] = true;
        $r['morning_slots'] = $mSlots;
        $r['evening_slots'] = $eSlots;
        $r['morning_rate'] = $mRate;
        $r['evening_rate'] = $eRate;
        $r['morning_pay'] = round($mSlots * $mRate);
        $r['evening_pay'] = round($eSlots * $eRate);
    }

    public function getMonthlyList(int $branchId, string $salaryType, int $month, int $year, bool $forceRecalculate = false): array {
        if ($forceRecalculate) {
            return $this->calculateMonth($branchId, $salaryType, $month, $year);
        }
        $sql = "SELECT p.*, e.branch_id, e.employee_code, e.full_name, e.position, e.salary_type,
                       e.has_hourly_work,
                       e.has_extended_shifts,
                       e.start_date,
                       p.probation_end_date AS saved_probation_end_date,
                       COALESCE(p.probation_end_date, e.probation_end_date) AS probation_end_date,
                       e.probation_end_date AS emp_probation_end_date,
                       e.base_salary AS emp_base_salary,
                       COALESCE(NULLIF(p.base_salary, 0), e.base_salary, 0) AS base_salary,
                       e.probation_salary AS emp_probation_salary,
                       e.official_salary AS emp_official_salary,
                       COALESCE(NULLIF(p.probation_salary, 0), e.probation_salary, 0) AS probation_salary,
                       COALESCE(NULLIF(p.official_salary, 0), e.official_salary, e.base_salary, 0) AS official_salary,
                       e.probation_hourly_rate AS emp_probation_hourly_rate,
                       e.official_hourly_rate AS emp_official_hourly_rate,
                       COALESCE(NULLIF(p.probation_hourly_rate, 0), e.probation_hourly_rate, 0) AS probation_hourly_rate,
                       COALESCE(NULLIF(p.official_hourly_rate, 0), e.official_hourly_rate, e.hourly_rate, 0) AS official_hourly_rate,
                       e.probation_boarding_rate AS emp_probation_boarding_rate,
                       e.official_boarding_rate AS emp_official_boarding_rate,
                       COALESCE(NULLIF(p.probation_boarding_rate, 0), e.probation_boarding_rate, e.boarding_allowance, 0) AS probation_boarding_rate,
                       COALESCE(NULLIF(p.official_boarding_rate, 0), e.official_boarding_rate, e.boarding_allowance, 0) AS official_boarding_rate,
                       p.boarding_rate AS saved_boarding_rate,
                       COALESCE(NULLIF(p.boarding_rate, 0), e.boarding_allowance, 0) AS boarding_rate,
                       p.boarding_base_salary AS saved_boarding_base_salary,
                       COALESCE(NULLIF(p.boarding_base_salary, 0), e.boarding_base_salary, 0) AS boarding_base_salary,
                       e.boarding_base_salary AS emp_boarding_base_salary,
                       p.boarding_std_days AS boarding_std_days,
                       e.boarding_allowance AS boarding_allowance,
                       e.boarding_allowance AS emp_boarding_allowance,
                       e.morning_rate AS emp_morning_rate,
                       e.evening_rate AS emp_evening_rate,
                       e.notes AS emp_notes,
                       COALESCE(p.efficiency_bonus, 0) AS efficiency_bonus,
                       p.hourly_rate AS saved_hourly_rate,
                       COALESCE(NULLIF(p.hourly_rate, 0), e.hourly_rate, 0) AS hourly_rate,
                       e.hourly_rate AS emp_hourly_rate,
                       e.overtime_rate AS emp_overtime_rate,
                       e.attendance_allowance AS emp_att_allowance,
                       e.travel_allowance AS emp_travel_allowance,
                       e.has_lunch_allowance,
                       e.std_days_mode,
                       e.work_schedule,
                       e.standard_work_days AS emp_std_days,
                       COALESCE(NULLIF(p.standard_work_days, 0), e.standard_work_days) AS standard_work_days
                FROM monthly_payroll p
                JOIN employees e ON p.employee_id = e.id
                WHERE e.branch_id = :branch_id 
                  AND e.salary_type = :salary_type
                  AND p.month = :month 
                  AND p.year = :year
                ORDER BY e.employee_code ASC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            ':branch_id' => $branchId,
            ':salary_type' => $salaryType,
            ':month' => $month,
            ':year' => $year
        ]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $this->syncRowAutoStdDays($r, $month, $year);
            $this->syncRowFixedProbationSplit($r, $month, $year);
            $this->syncRowHourlyProbationSplit($r, $month, $year);
            $this->syncRowHourlyDiffRates($r, $month, $year);
        }
        return $rows;
    }

    public function saveManualPayroll(array $d): bool {
        $empId = (int)($d['employee_id'] ?? 0);
        $month = (int)($d['month'] ?? 0);
        $year = (int)($d['year'] ?? 0);

        if (!$empId || !$month || !$year) {
            throw new Exception("Thiếu thông tin bắt buộc: employee_id, month, year");
        }

        $empModel = new Employee();
        $emp = $empModel->getById($empId);
        if (!$emp) {
            throw new Exception("Không tìm thấy giáo viên ID $empId");
        }

        $salaryType = $d['salary_type'] ?? $emp['salary_type'];

        // Lấy bản ghi cũ (nếu có) để bảo toàn custom_items nếu caller không truyền lên
        $existingStmt = $this->db->prepare("SELECT custom_items FROM monthly_payroll WHERE employee_id = :eid AND month = :m AND year = :y LIMIT 1");
        $existingStmt->execute([':eid' => $empId, ':m' => $month, ':y' => $year]);
        $existingRow = $existingStmt->fetch() ?: [];

        $customItems = array_key_exists('custom_items', $d)
            ? self::parseCustomItems($d['custom_items'])
            : self::parseCustomItems($existingRow['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);
        $customItemsJson = self::encodeCustomItems($customItems);

        // Lấy config chi nhánh để lấy đơn giá cơm và ngày chuẩn nếu cần
        $cfgStmt = $this->db->prepare("SELECT * FROM system_config WHERE branch_id = :branch_id LIMIT 1");
        $cfgStmt->execute([':branch_id' => (int)$emp['branch_id']]);
        $config = $cfgStmt->fetch() ?: ['standard_work_days' => 26, 'lunch_allowance' => 25000, 'default_ot_rate' => 150000];
        $branchStdDays = (float)($config['standard_work_days'] ?: 26);
        $lunchRate = (float)($config['lunch_allowance'] ?: 25000);

        if ($salaryType === 'FIXED') {
            $probCfg = self::resolveFixedProbationConfig($emp, $config, $month, $year);
            $probSalary = isset($d['probation_salary']) && (float)$d['probation_salary'] > 0
                ? (float)$d['probation_salary']
                : (float)$probCfg['probation_salary'];
            $offSalary = isset($d['official_salary']) && (float)$d['official_salary'] > 0
                ? (float)$d['official_salary']
                : (float)($probCfg['official_salary'] ?: ($d['base_salary'] ?? $emp['base_salary']));
            $probEndDate = !empty($d['probation_end_date']) ? $d['probation_end_date'] : $probCfg['probation_end_date'];

            $baseSalary = isset($d['base_salary']) ? (float)$d['base_salary'] : (float)$probCfg['effective_base_salary'];
            $autoStdDays = WorkDaysHelper::calculateForEmployee($emp, $month, $year, $branchStdDays);
            $empStdDays = (isset($d['standard_work_days']) && (float)$d['standard_work_days'] > 0)
                ? (float)$d['standard_work_days']
                : $autoStdDays;
            if ($empStdDays <= 0) $empStdDays = 26.0;
            $stdDaysManual = (abs($empStdDays - $autoStdDays) > 0.01) ? 1 : 0;

            $dailySalaryRate = round($baseSalary / $empStdDays, 2);
            $hasFixedSplitPayload = array_key_exists('probation_days_x', $d)
                                 || array_key_exists('official_days_x', $d)
                                 || array_key_exists('probation_ot_count', $d)
                                 || array_key_exists('official_ot_count', $d);

            $probDaysX = 0.0;
            $offDaysX = 0.0;
            $probOtCount = 0.0;
            $offOtCount = 0.0;

            if ($probCfg['has_probation_split'] && $hasFixedSplitPayload) {
                $probDaysX = max(0.0, round((float)($d['probation_days_x'] ?? 0), 1));
                $offDaysX = max(0.0, round((float)($d['official_days_x'] ?? 0), 1));
                $probOtCount = max(0.0, round((float)($d['probation_ot_count'] ?? 0), 2));
                $offOtCount = max(0.0, round((float)($d['official_ot_count'] ?? 0), 2));

                $totalDaysX = round($probDaysX + $offDaysX, 1);
                $otCount = round($probOtCount + $offOtCount, 2);
                $otHours = round($otCount * 1.5, 2);

                $calcSalByDays = round(($probSalary / $empStdDays) * $probDaysX) + round(($offSalary / $empStdDays) * $offDaysX);
                $salaryByDays = (isset($d['salary_by_days']) && (float)$d['salary_by_days'] > 0 && abs((float)$d['salary_by_days'] - $calcSalByDays) > 1)
                    ? (float)$d['salary_by_days']
                    : $calcSalByDays;

                $calcOtPay = round($probOtCount * $probCfg['probation_ot_rate']) + round($offOtCount * $probCfg['official_ot_rate']);
                $otPay = (isset($d['ot_pay']) && abs((float)$d['ot_pay'] - $calcOtPay) > 1)
                    ? (float)$d['ot_pay']
                    : $calcOtPay;
            } else {
                $totalDaysX = isset($d['total_days_x']) ? (float)$d['total_days_x'] : 0.0;
                $otHours = isset($d['total_ot_hours']) ? (float)$d['total_ot_hours'] : 0.0;
                $otCount = isset($d['ot_count']) ? (float)$d['ot_count'] : ($otHours > 0 ? round($otHours / 1.5, 1) : 0);
                $otPay = isset($d['ot_pay']) ? (float)$d['ot_pay'] : 0.0;
                $salaryByDays = isset($d['salary_by_days'])
                    ? (float)$d['salary_by_days']
                    : (($totalDaysX == $empStdDays) ? $baseSalary : round($dailySalaryRate * $totalDaysX));
                if ($probCfg['period_mode'] === 'PROBATION_ONLY') {
                    $probDaysX = $totalDaysX;
                    $probOtCount = $otCount;
                } elseif ($probCfg['period_mode'] === 'OFFICIAL_ONLY') {
                    $offDaysX = $totalDaysX;
                    $offOtCount = $otCount;
                }
            }

            $boardPay = isset($d['boarding_pay']) ? (float)$d['boarding_pay'] : 0.0;
            // Chuyên cần nhận từ form sửa/đánh giá cuối tháng; nếu không truyền -> giữ 0.0
            $attAllowance = isset($d['attendance_allowance']) ? (float)$d['attendance_allowance'] : 0.0;
            $travelAllowance = isset($d['travel_allowance']) ? (float)$d['travel_allowance'] : (float)($emp['travel_allowance'] ?? 0);
            $effBonus = isset($d['efficiency_bonus']) ? (float)$d['efficiency_bonus'] : 0.0;

            $isTanNhut = ((int)($emp['branch_id'] ?? 0) === 2);
            $hasLunch = !$isTanNhut && (!isset($emp['has_lunch_allowance']) || (int)$emp['has_lunch_allowance'] === 1);
            $lunchPay = $isTanNhut ? 0.0 : (isset($d['lunch_allowance']) ? (float)$d['lunch_allowance'] : ($hasLunch ? round($totalDaysX * $lunchRate) : 0));

            $bonus = isset($d['bonus']) ? (float)$d['bonus'] : 0.0;
            $deductions = isset($d['deductions']) ? (float)$d['deductions'] : 0.0;
            $uniformFee = ($month === 11 && isset($d['uniform_fee'])) ? max(0.0, (float)$d['uniform_fee']) : 0.0;
            $substituteDays = ($month === 11 && isset($d['substitute_days'])) ? max(0.0, (float)$d['substitute_days']) : 0.0;
            $substitutePay = ($month === 11)
                ? (isset($d['substitute_pay']) ? max(0.0, (float)$d['substitute_pay']) : ($substituteDays > 0 ? round($dailySalaryRate * $substituteDays) : 0.0))
                : 0.0;
            $note = $d['note'] ?? '';
            $directorReview = $d['director_review'] ?? '';

            // Phần Lương Giờ (90p/ca) cho nhân sự vừa Lương cứng vừa Lương giờ
            $isDual = !empty($emp['has_hourly_work'])
                   || (isset($d['total_slots']) && (float)str_replace(',', '.', (string)$d['total_slots']) > 0)
                   || (isset($d['salary_by_slots']) && (float)$d['salary_by_slots'] > 0);
            $totalSlots = 0.0;
            $hourlyRate = 0.0;
            $salaryBySlots = 0.0;
            if ($isDual) {
                $rawSlots = isset($d['total_slots']) ? str_replace(',', '.', (string)$d['total_slots']) : '0';
                $totalSlots = max(0.0, round((float)$rawSlots, 2));
                $hourlyRate = (isset($d['hourly_rate']) && (float)$d['hourly_rate'] > 0)
                    ? (float)$d['hourly_rate']
                    : ((float)($emp['hourly_rate'] ?? 0) > 0 ? (float)$emp['hourly_rate'] : 150000.0);
                $salaryBySlots = isset($d['salary_by_slots'])
                    ? max(0.0, (float)$d['salary_by_slots'])
                    : round($totalSlots * $hourlyRate);
            }

            $totalIncome = $salaryByDays + $substitutePay + $salaryBySlots + $otPay + $boardPay + $attAllowance + $effBonus + $lunchPay + $travelAllowance + $bonus + $uniformFee + $customSums['add'];
            $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

            $this->savePayrollRecord([
                'employee_id' => $empId,
                'month' => $month,
                'year' => $year,
                'total_days_x' => $totalDaysX,
                'probation_days_x' => $probDaysX,
                'official_days_x' => $offDaysX,
                'substitute_days' => $substituteDays,
                'total_ot_hours' => $otHours,
                'ot_count' => $otCount,
                'probation_ot_count' => $probOtCount,
                'official_ot_count' => $offOtCount,
                'total_slots' => $totalSlots,
                'total_boarding_days' => 0,
                'late_count' => isset($d['late_count']) ? (int)$d['late_count'] : 0,
                'total_late_minutes' => isset($d['total_late_minutes']) ? (int)$d['total_late_minutes'] : 0,
                'standard_work_days' => $empStdDays,
                'std_days_manual' => $stdDaysManual,
                'base_salary' => $baseSalary,
                'probation_salary' => $probSalary,
                'official_salary' => $offSalary,
                'probation_hourly_rate' => isset($d['probation_hourly_rate']) ? (float)$d['probation_hourly_rate'] : (float)($emp['probation_hourly_rate'] ?? 0),
                'official_hourly_rate' => isset($d['official_hourly_rate']) ? (float)$d['official_hourly_rate'] : (float)($emp['official_hourly_rate'] ?? 0),
                'probation_end_date' => $probEndDate,
                'hourly_rate' => $hourlyRate,
                'salary_by_days' => $salaryByDays,
                'substitute_pay' => $substitutePay,
                'daily_salary_rate' => $dailySalaryRate,
                'salary_by_slots' => $salaryBySlots,
                'ot_pay' => $otPay,
                'boarding_pay' => $boardPay,
                'attendance_allowance' => $attAllowance,
                'efficiency_bonus' => $effBonus,
                'lunch_allowance' => $lunchPay,
                'travel_allowance' => $travelAllowance,
                'bonus' => $bonus,
                'total_income' => $totalIncome,
                'deductions' => $deductions,
                'uniform_fee' => $uniformFee,
                'custom_items' => $customItemsJson,
                'net_salary' => $netSalary,
                'note' => $note,
                'director_review' => $directorReview
            ]);
        } else {
            // HOURLY
            $probCfg = self::resolveHourlyProbationConfig($emp, $config, $month, $year);
            $probHourlyRate = isset($d['probation_hourly_rate']) && (float)$d['probation_hourly_rate'] > 0
                ? (float)$d['probation_hourly_rate']
                : (float)$probCfg['probation_hourly_rate'];
            $offHourlyRate = isset($d['official_hourly_rate']) && (float)$d['official_hourly_rate'] > 0
                ? (float)$d['official_hourly_rate']
                : (float)$probCfg['official_hourly_rate'];
            $probBoardRate = isset($d['probation_boarding_rate']) && (float)$d['probation_boarding_rate'] > 0
                ? (float)$d['probation_boarding_rate']
                : (float)$probCfg['probation_boarding_rate'];
            $offBoardRate = isset($d['official_boarding_rate']) && (float)$d['official_boarding_rate'] > 0
                ? (float)$d['official_boarding_rate']
                : (float)$probCfg['official_boarding_rate'];
            $probEndDate = !empty($d['probation_end_date']) ? $d['probation_end_date'] : $probCfg['probation_end_date'];

            $hasSplitPayload = array_key_exists('probation_slots', $d)
                            || array_key_exists('official_slots', $d)
                            || array_key_exists('probation_boarding_days', $d)
                            || array_key_exists('official_boarding_days', $d);

            $hasDiffPayload = !empty($d['has_diff_rates'])
                           || (array_key_exists('morning_slots', $d) && $d['morning_slots'] !== null && $d['morning_slots'] !== '')
                           || (array_key_exists('evening_slots', $d) && $d['evening_slots'] !== null && $d['evening_slots'] !== '');
            if (array_key_exists('has_diff_rates', $d) && $d['has_diff_rates'] === false) {
                $hasDiffPayload = false;
            }

            $probSlots = 0.0;
            $offSlots = 0.0;
            $probBoardDays = 0.0;
            $offBoardDays = 0.0;
            $morningSlots = null;
            $eveningSlots = null;
            $morningRate = 0.0;
            $eveningRate = 0.0;
            $hourlyRate = 0.0;
            $boardingBaseSalary = array_key_exists('boarding_base_salary', $d) && $d['boarding_base_salary'] !== null && $d['boarding_base_salary'] !== ''
                ? max(0.0, round((float)$d['boarding_base_salary']))
                : max(0.0, round((float)($emp['boarding_base_salary'] ?? 0)));
            $boardingStdDays = 0.0;
            if ($boardingBaseSalary > 0) {
                $explicitBoardStd = isset($d['boarding_std_days']) && (float)$d['boarding_std_days'] > 0
                    ? (float)$d['boarding_std_days']
                    : 0.0;
                $boardingStdDays = self::resolveBoardingStdDays($emp, $month, $year, $explicitBoardStd, $branchStdDays);
                $boardingRate = round($boardingBaseSalary / $boardingStdDays, 2);
            } else {
                $boardingRate = isset($d['boarding_rate']) && (float)$d['boarding_rate'] > 0
                    ? (float)$d['boarding_rate']
                    : (float)($probCfg['effective_boarding_rate'] ?: ($emp['boarding_allowance'] ?? 0));
            }

            if ($hasDiffPayload) {
                $morningSlots = round((float)str_replace(',', '.', (string)($d['morning_slots'] ?? '0')), 2);
                $eveningSlots = round((float)str_replace(',', '.', (string)($d['evening_slots'] ?? '0')), 2);
                $morningRate = isset($d['morning_rate']) && (float)$d['morning_rate'] > 0 ? (float)$d['morning_rate'] : 120000.0;
                $eveningRate = isset($d['evening_rate']) && (float)$d['evening_rate'] > 0 ? (float)$d['evening_rate'] : 100000.0;
                $totalSlots = round($morningSlots + $eveningSlots, 2);
                $calcSlotPay = round($morningSlots * $morningRate) + round($eveningSlots * $eveningRate);
                $salaryBySlots = (isset($d['salary_by_slots']) && $d['salary_by_slots'] !== '' && abs((float)$d['salary_by_slots'] - $calcSlotPay) > 1)
                    ? (float)$d['salary_by_slots']
                    : $calcSlotPay;
                $hourlyRate = $eveningRate;
                $boardingDays = isset($d['total_boarding_days']) ? max(0.0, round((float)str_replace(',', '.', (string)$d['total_boarding_days']), 1)) : 0.0;
                $defaultBPay = self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, $boardingRate)['boarding_pay'];
                $boardingPay = isset($d['boarding_pay']) && $d['boarding_pay'] !== '' ? (float)$d['boarding_pay'] : $defaultBPay;
            } elseif ($probCfg['has_probation_split'] && $hasSplitPayload) {
                $probSlots = round((float)str_replace(',', '.', (string)($d['probation_slots'] ?? '0')), 2);
                $offSlots = round((float)str_replace(',', '.', (string)($d['official_slots'] ?? '0')), 2);
                $probBoardDays = max(0.0, round((float)str_replace(',', '.', (string)($d['probation_boarding_days'] ?? '0')), 1));
                $offBoardDays = max(0.0, round((float)str_replace(',', '.', (string)($d['official_boarding_days'] ?? '0')), 1));

                $totalSlots = round($probSlots + $offSlots, 2);
                $boardingDays = round($probBoardDays + $offBoardDays, 1);
                $hourlyRate = $offHourlyRate;
                $salaryBySlots = isset($d['salary_by_slots']) && (float)$d['salary_by_slots'] > 0 && abs((float)$d['salary_by_slots'] - (round($probSlots * $probHourlyRate) + round($offSlots * $offHourlyRate))) > 1
                    ? (float)$d['salary_by_slots']
                    : (round($probSlots * $probHourlyRate) + round($offSlots * $offHourlyRate));
                $calcSplitBoardPay = ($boardingBaseSalary > 0 && $boardingStdDays > 0)
                    ? self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, 0.0)['boarding_pay']
                    : (round($probBoardDays * $probBoardRate) + round($offBoardDays * $offBoardRate));
                $boardingPay = isset($d['boarding_pay']) && (float)$d['boarding_pay'] > 0 && abs((float)$d['boarding_pay'] - $calcSplitBoardPay) > 1
                    ? (float)$d['boarding_pay']
                    : $calcSplitBoardPay;
            } else {
                $rawSlots = isset($d['total_slots']) ? str_replace(',', '.', (string)$d['total_slots']) : '0';
                $totalSlots = round((float)$rawSlots, 2);
                $hourlyRate = isset($d['hourly_rate']) && (float)$d['hourly_rate'] > 0
                    ? (float)$d['hourly_rate']
                    : (float)($probCfg['effective_hourly_rate'] ?: ($emp['hourly_rate'] ?: 120000));
                $salaryBySlots = isset($d['salary_by_slots']) ? (float)$d['salary_by_slots'] : round($totalSlots * $hourlyRate);
                $boardingDays = isset($d['total_boarding_days']) ? max(0.0, round((float)str_replace(',', '.', (string)$d['total_boarding_days']), 1)) : 0.0;
                $defaultBPay = self::computeBoardingPay($boardingDays, $boardingBaseSalary, $boardingStdDays, $boardingRate)['boarding_pay'];
                $boardingPay = isset($d['boarding_pay']) && $d['boarding_pay'] !== '' ? (float)$d['boarding_pay'] : $defaultBPay;
                if ($probCfg['period_mode'] === 'PROBATION_ONLY') {
                    $probSlots = $totalSlots;
                    $probBoardDays = $boardingDays;
                } elseif ($probCfg['period_mode'] === 'OFFICIAL_ONLY') {
                    $offSlots = $totalSlots;
                    $offBoardDays = $boardingDays;
                }
            }

            $attAllowance = isset($d['attendance_allowance']) ? (float)$d['attendance_allowance'] : 0.0;
            $effBonus = isset($d['efficiency_bonus']) ? (float)$d['efficiency_bonus'] : 0.0;
            $travelAllowance = isset($d['travel_allowance']) ? (float)$d['travel_allowance'] : 0.0;
            $bonus = isset($d['bonus']) ? (float)$d['bonus'] : 0.0;
            $deductions = isset($d['deductions']) ? (float)$d['deductions'] : 0.0;
            $note = $d['note'] ?? '';
            $directorReview = $d['director_review'] ?? '';

            $totalIncome = $salaryBySlots + $boardingPay + $attAllowance + $effBonus + $travelAllowance + $bonus + $customSums['add'];
            $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

            $this->savePayrollRecord([
                'employee_id' => $empId,
                'month' => $month,
                'year' => $year,
                'total_days_x' => 0,
                'total_ot_hours' => 0,
                'ot_count' => 0,
                'total_slots' => $totalSlots,
                'probation_slots' => $probSlots,
                'official_slots' => $offSlots,
                'morning_slots' => $morningSlots,
                'evening_slots' => $eveningSlots,
                'total_boarding_days' => $boardingDays,
                'probation_boarding_days' => $probBoardDays,
                'official_boarding_days' => $offBoardDays,
                'late_count' => 0,
                'total_late_minutes' => 0,
                'standard_work_days' => 26.0,
                'base_salary' => 0,
                'probation_salary' => 0,
                'official_salary' => 0,
                'probation_hourly_rate' => $probHourlyRate,
                'official_hourly_rate' => $offHourlyRate,
                'hourly_rate' => $hourlyRate,
                'morning_rate' => $morningRate,
                'evening_rate' => $eveningRate,
                'boarding_rate' => $boardingRate,
                'boarding_base_salary' => $boardingBaseSalary,
                'boarding_std_days' => $boardingStdDays,
                'probation_boarding_rate' => $probBoardRate,
                'official_boarding_rate' => $offBoardRate,
                'probation_end_date' => $probEndDate,
                'salary_by_days' => 0,
                'daily_salary_rate' => 0,
                'salary_by_slots' => $salaryBySlots,
                'ot_pay' => 0,
                'boarding_pay' => $boardingPay,
                'attendance_allowance' => $attAllowance,
                'efficiency_bonus' => $effBonus,
                'lunch_allowance' => 0,
                'travel_allowance' => $travelAllowance,
                'bonus' => $bonus,
                'total_income' => $totalIncome,
                'deductions' => $deductions,
                'custom_items' => $customItemsJson,
                'net_salary' => $netSalary,
                'note' => $note,
                'director_review' => $directorReview
            ]);
        }

        return true;
    }

    /**
     * Điều chỉnh nhanh từng phần (chuyên cần, hiệu quả, thưởng, khấu trừ, thành phần phát sinh) mà không ghi đè mất các trường khác
     */
    public function adjustPayroll(array $data): bool {
        $empId = (int)($data['employee_id'] ?? 0);
        $month = (int)($data['month'] ?? 0);
        $year = (int)($data['year'] ?? 0);
        if ($empId <= 0 || $month <= 0 || $year <= 0) {
            throw new Exception("Thiếu thông tin employee_id, month, year");
        }

        $stmt = $this->db->prepare("SELECT * FROM monthly_payroll WHERE employee_id = :eid AND month = :m AND year = :y LIMIT 1");
        $stmt->execute([':eid' => $empId, ':m' => $month, ':y' => $year]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new Exception("Không tìm thấy bản ghi bảng lương để điều chỉnh");
        }

        $att = array_key_exists('attendance_allowance', $data) && $data['attendance_allowance'] !== null
            ? (float)$data['attendance_allowance']
            : (float)($row['attendance_allowance'] ?? 0);
        $eff = array_key_exists('efficiency_bonus', $data) && $data['efficiency_bonus'] !== null
            ? (float)$data['efficiency_bonus']
            : (float)($row['efficiency_bonus'] ?? 0);
        $bonus = array_key_exists('bonus', $data) && $data['bonus'] !== null
            ? (float)$data['bonus']
            : (float)($row['bonus'] ?? 0);
        $deductions = array_key_exists('deductions', $data) && $data['deductions'] !== null
            ? (float)$data['deductions']
            : (float)($row['deductions'] ?? 0);
        $note = array_key_exists('note', $data) && $data['note'] !== null
            ? (string)$data['note']
            : (string)($row['note'] ?? '');

        $customItems = array_key_exists('custom_items', $data)
            ? self::parseCustomItems($data['custom_items'])
            : self::parseCustomItems($row['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);

        $totalIncome = (float)($row['salary_by_days'] ?? 0)
                     + (float)($row['substitute_pay'] ?? 0)
                     + (float)($row['salary_by_slots'] ?? 0)
                     + (float)($row['ot_pay'] ?? 0)
                     + (float)($row['boarding_pay'] ?? 0)
                     + $att
                     + $eff
                     + (float)($row['lunch_allowance'] ?? 0)
                     + (float)($row['travel_allowance'] ?? 0)
                     + (float)($row['uniform_fee'] ?? 0)
                     + $bonus
                     + $customSums['add'];
        $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

        $upd = $this->db->prepare("
            UPDATE monthly_payroll SET
                attendance_allowance = :att,
                efficiency_bonus = :eff,
                bonus = :bonus,
                deductions = :deductions,
                note = :note,
                custom_items = :custom_items,
                total_income = :total_income,
                net_salary = :net_salary
            WHERE employee_id = :eid AND month = :m AND year = :y
        ");
        return $upd->execute([
            ':att' => $att,
            ':eff' => $eff,
            ':bonus' => $bonus,
            ':deductions' => $deductions,
            ':note' => $note,
            ':custom_items' => self::encodeCustomItems($customItems),
            ':total_income' => $totalIncome,
            ':net_salary' => $netSalary,
            ':eid' => $empId,
            ':m' => $month,
            ':y' => $year
        ]);
    }

    /**
     * Cập nhật hoặc thêm nhanh 1 thành phần tùy chỉnh (VD: Phát sinh) cho 1 giáo viên trong tháng
     */
    public function upsertCustomItem(int $empId, int $month, int $year, string $name, string $type, float $amount, bool $removeIfZero = false): array {
        $name = trim($name);
        if ($empId <= 0 || $month <= 0 || $year <= 0 || $name === '') {
            throw new Exception("Thiếu thông tin thành phần lương cần lưu");
        }
        $type = ($type === 'deduct') ? 'deduct' : 'add';
        $amount = max(0.0, round($amount));

        $stmt = $this->db->prepare("SELECT custom_items FROM monthly_payroll WHERE employee_id = :eid AND month = :m AND year = :y LIMIT 1");
        $stmt->execute([':eid' => $empId, ':m' => $month, ':y' => $year]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new Exception("Chưa có dòng lương tháng này cho giáo viên");
        }

        $items = self::parseCustomItems($row['custom_items'] ?? '[]');
        $foundIdx = -1;
        $targetKey = mb_strtolower($name, 'UTF-8');
        foreach ($items as $idx => $it) {
            if (mb_strtolower($it['name'], 'UTF-8') === $targetKey) {
                $foundIdx = $idx;
                break;
            }
        }

        if ($amount <= 0 && $removeIfZero) {
            if ($foundIdx >= 0) {
                array_splice($items, $foundIdx, 1);
            }
        } else {
            $newEntry = ['name' => $name, 'type' => $type, 'amount' => $amount];
            if ($foundIdx >= 0) {
                $items[$foundIdx] = $newEntry;
            } else {
                $items[] = $newEntry;
            }
        }

        $this->adjustPayroll([
            'employee_id' => $empId,
            'month' => $month,
            'year' => $year,
            'custom_items' => $items
        ]);

        return $items;
    }

    public function deletePayrollRecord(int $id = 0, int $empId = 0, int $month = 0, int $year = 0): bool {
        if ($id > 0) {
            $stmt = $this->db->prepare("DELETE FROM monthly_payroll WHERE id = :id");
            return $stmt->execute([':id' => $id]);
        }
        $stmt = $this->db->prepare("DELETE FROM monthly_payroll WHERE employee_id = :id AND month = :m AND year = :y");
        return $stmt->execute([
            ':id' => $empId,
            ':m' => $month,
            ':y' => $year
        ]);
    }

    public function getPayslip(int $empId, int $month, int $year): ?array {
        $stmt = $this->db->prepare("
            SELECT p.*, 
                   e.branch_id, e.employee_code, e.full_name, e.position, e.salary_type, e.has_hourly_work, e.has_extended_shifts, e.phone, e.bank_name, e.bank_account, e.bank_owner, e.bank_qr_image, e.time_frame,
                   e.start_date,
                   p.probation_end_date AS saved_probation_end_date,
                   COALESCE(p.probation_end_date, e.probation_end_date) AS probation_end_date,
                   e.probation_end_date AS emp_probation_end_date,
                   e.base_salary AS emp_base_salary,
                   COALESCE(NULLIF(p.base_salary, 0), e.base_salary, 0) AS base_salary,
                   e.probation_salary AS emp_probation_salary,
                   e.official_salary AS emp_official_salary,
                   COALESCE(NULLIF(p.probation_salary, 0), e.probation_salary, 0) AS probation_salary,
                   COALESCE(NULLIF(p.official_salary, 0), e.official_salary, e.base_salary, 0) AS official_salary,
                   e.probation_hourly_rate AS emp_probation_hourly_rate,
                   e.official_hourly_rate AS emp_official_hourly_rate,
                   COALESCE(NULLIF(p.probation_hourly_rate, 0), e.probation_hourly_rate, 0) AS probation_hourly_rate,
                   COALESCE(NULLIF(p.official_hourly_rate, 0), e.official_hourly_rate, e.hourly_rate, 0) AS official_hourly_rate,
                   e.probation_boarding_rate AS emp_probation_boarding_rate,
                   e.official_boarding_rate AS emp_official_boarding_rate,
                   COALESCE(NULLIF(p.probation_boarding_rate, 0), e.probation_boarding_rate, e.boarding_allowance, 0) AS probation_boarding_rate,
                   COALESCE(NULLIF(p.official_boarding_rate, 0), e.official_boarding_rate, e.boarding_allowance, 0) AS official_boarding_rate,
                   p.boarding_rate AS saved_boarding_rate,
                   COALESCE(NULLIF(p.boarding_rate, 0), e.boarding_allowance, 0) AS boarding_rate,
                   p.boarding_base_salary AS saved_boarding_base_salary,
                   COALESCE(NULLIF(p.boarding_base_salary, 0), e.boarding_base_salary, 0) AS boarding_base_salary,
                   e.boarding_base_salary AS emp_boarding_base_salary,
                   p.boarding_std_days AS boarding_std_days,
                   e.boarding_allowance AS boarding_allowance,
                   e.boarding_allowance AS emp_boarding_allowance,
                   e.morning_rate AS emp_morning_rate,
                   e.evening_rate AS emp_evening_rate,
                   e.notes AS emp_notes,
                   p.hourly_rate AS saved_hourly_rate,
                   COALESCE(NULLIF(p.hourly_rate, 0), e.hourly_rate, 0) AS hourly_rate,
                   e.hourly_rate AS emp_hourly_rate,
                   e.overtime_rate AS emp_overtime_rate,
                   e.std_days_mode,
                   e.work_schedule,
                   e.standard_work_days AS emp_std_days,
                   COALESCE(NULLIF(p.standard_work_days, 0), e.standard_work_days) AS standard_work_days,
                   e.travel_allowance AS emp_travel_allowance,
                   e.has_lunch_allowance,
                   b.name AS branch_name, b.code AS branch_code
            FROM monthly_payroll p
            JOIN employees e ON p.employee_id = e.id
            JOIN branches b ON e.branch_id = b.id
            WHERE p.employee_id = :emp_id AND p.month = :month AND p.year = :year
            LIMIT 1
        ");
        $stmt->execute([
            ':emp_id' => $empId,
            ':month' => $month,
            ':year' => $year
        ]);
        $res = $stmt->fetch();
        if ($res) {
            $this->syncRowAutoStdDays($res, $month, $year);
            $this->syncRowFixedProbationSplit($res, $month, $year);
            $this->syncRowHourlyProbationSplit($res, $month, $year);
            $this->syncRowHourlyDiffRates($res, $month, $year);
        }
        return $res ?: null;
    }

    /**
     * Đồng bộ lại toàn bộ các tháng đã lưu trong monthly_payroll của 1 nhân viên sau khi cập nhật
     * Ngày vào làm / Lương thử việc / Lương chính thức / Lương chuẩn & Đơn giá Bán trú trong hồ sơ nhân sự.
     */
    public function syncEmployeeExistingMonths(
        int $employeeId,
        ?float $oldBoardingRate = null,
        ?float $newBoardingRate = null,
        ?float $oldBoardingBase = null,
        ?float $newBoardingBase = null
    ): void {
        $empModel = new Employee();
        $emp = $empModel->getById($employeeId);
        if (!$emp) return;

        $stmt = $this->db->prepare("SELECT month, year FROM monthly_payroll WHERE employee_id = :eid ORDER BY year ASC, month ASC");
        $stmt->execute([':eid' => $employeeId]);
        $periods = $stmt->fetchAll();
        if (empty($periods)) return;

        // Xóa cờ probation_end_date cũ để lần đồng bộ kế tiếp tính mới theo hồ sơ vừa lưu
        $this->db->prepare("UPDATE monthly_payroll SET probation_end_date = NULL WHERE employee_id = :eid")
            ->execute([':eid' => $employeeId]);

        // Nếu đơn giá bán trú thay đổi trong hồ sơ -> cập nhật các tháng chưa chỉnh tay riêng (hoặc trùng giá cũ)
        if ($newBoardingRate !== null && $oldBoardingRate !== null && abs($newBoardingRate - $oldBoardingRate) > 0.01) {
            $updBr = $this->db->prepare("
                UPDATE monthly_payroll
                SET boarding_rate = :new_br
                WHERE employee_id = :eid
                  AND (COALESCE(boarding_rate, 0) = 0 OR ABS(boarding_rate - :old_br) < 0.01)
            ");
            $updBr->execute([
                ':new_br' => max(0.0, round($newBoardingRate)),
                ':old_br' => $oldBoardingRate,
                ':eid' => $employeeId
            ]);
        }

        // Nếu Lương chuẩn Bán trú tháng thay đổi trong hồ sơ -> đồng bộ các tháng chưa chỉnh tay riêng
        if ($newBoardingBase !== null && $oldBoardingBase !== null && abs($newBoardingBase - $oldBoardingBase) > 0.01) {
            $updBb = $this->db->prepare("
                UPDATE monthly_payroll
                SET boarding_base_salary = :new_bb,
                    boarding_std_days = 0
                WHERE employee_id = :eid
                  AND (COALESCE(boarding_base_salary, 0) = 0 OR ABS(boarding_base_salary - :old_bb) < 0.01)
            ");
            $updBb->execute([
                ':new_bb' => max(0.0, round($newBoardingBase)),
                ':old_bb' => $oldBoardingBase,
                ':eid' => $employeeId
            ]);
        }

        require_once __DIR__ . '/Attendance.php';
        $attModel = new Attendance();
        foreach ($periods as $p) {
            $m = (int)$p['month'];
            $y = (int)$p['year'];
            if ($m >= 1 && $m <= 12 && $y >= 2000) {
                $attModel->syncMonthlyPayroll($employeeId, sprintf('%04d-%02d-01', $y, $m));
            }
        }
    }

    /**
     * Cấu hình nhanh Lương chuẩn Bán trú tháng (tự chia ngày công chuẩn) HOẶC Đơn giá Bán trú/buổi & Mở rộng ca cho 1 giáo viên trong tháng
     * (Tự động cập nhật vào hồ sơ nếu save_to_profile = true và tính lại chính xác Tiền Bán Trú, Tổng thu, Thực lĩnh)
     */
    public function updateBoardingForMonth(
        int $empId,
        int $month,
        int $year,
        float $boardingRate,
        ?float $boardingDays = null,
        bool $saveToProfile = true,
        ?int $hasExtendedShifts = null,
        ?float $boardingBaseSalary = null,
        ?float $boardingStdDays = null,
        ?string $stdDaysMode = null
    ): array {
        if ($empId <= 0 || $month <= 0 || $year <= 0) {
            throw new Exception("Thiếu thông tin employee_id, month, year");
        }
        $boardingRate = max(0.0, round($boardingRate, 2));
        $boardBase = $boardingBaseSalary !== null ? max(0.0, round($boardingBaseSalary)) : 0.0;

        $empModel = new Employee();
        $emp = $empModel->getById($empId);
        if (!$emp) {
            throw new Exception("Không tìm thấy giáo viên ID $empId");
        }

        $empForStd = $emp;
        if ($stdDaysMode !== null && in_array($stdDaysMode, WorkDaysHelper::validModes(), true)) {
            $empForStd['std_days_mode'] = $stdDaysMode;
        }

        $useStdDays = 0.0;
        if ($boardBase > 0) {
            $explicitStd = ($boardingStdDays !== null && $boardingStdDays > 0) ? (float)$boardingStdDays : 0.0;
            $useStdDays = self::resolveBoardingStdDays($empForStd, $month, $year, $explicitStd);
        }

        $effectiveProfileExt = $hasExtendedShifts !== null
            ? $hasExtendedShifts
            : (($boardBase > 0 || $boardingRate > 0) ? 1 : null);

        if ($saveToProfile || $hasExtendedShifts !== null) {
            $empModel->updateBoardingConfig(
                $empId,
                $saveToProfile ? ($boardBase > 0 ? 0.0 : $boardingRate) : null,
                $effectiveProfileExt,
                $saveToProfile ? $boardBase : null,
                $saveToProfile ? $stdDaysMode : null,
                ($saveToProfile && $stdDaysMode === WorkDaysHelper::MODE_FIXED && $useStdDays > 0) ? $useStdDays : null
            );
        }

        // Kiểm tra bản ghi monthly_payroll đã tồn tại chưa
        $stmt = $this->db->prepare("SELECT * FROM monthly_payroll WHERE employee_id = :eid AND month = :m AND year = :y LIMIT 1");
        $stmt->execute([':eid' => $empId, ':m' => $month, ':y' => $year]);
        $row = $stmt->fetch();

        if (!$row) {
            require_once __DIR__ . '/Attendance.php';
            $attModel = new Attendance();
            $attModel->syncMonthlyPayroll($empId, sprintf('%04d-%02d-01', $year, $month));
            $stmt->execute([':eid' => $empId, ':m' => $month, ':y' => $year]);
            $row = $stmt->fetch();
        }

        if (!$row) {
            throw new Exception("Không thể tạo hoặc đồng bộ bảng lương tháng này cho giáo viên");
        }

        $useDays = ($boardingDays !== null)
            ? max(0.0, round($boardingDays, 1))
            : round((float)($row['total_boarding_days'] ?? 0), 1);

        $calc = self::computeBoardingPay($useDays, $boardBase, $useStdDays, $boardingRate);
        $effectiveRate = $calc['effective_boarding_rate'];
        $boardingPay = $calc['boarding_pay'];

        $customItems = self::parseCustomItems($row['custom_items'] ?? '[]');
        $customSums = self::sumCustomItems($customItems);

        $totalIncome = (float)($row['salary_by_days'] ?? 0)
                     + (float)($row['substitute_pay'] ?? 0)
                     + (float)($row['salary_by_slots'] ?? 0)
                     + (float)($row['ot_pay'] ?? 0)
                     + $boardingPay
                     + (float)($row['attendance_allowance'] ?? 0)
                     + (float)($row['efficiency_bonus'] ?? 0)
                     + (float)($row['lunch_allowance'] ?? 0)
                     + (float)($row['travel_allowance'] ?? 0)
                     + (float)($row['uniform_fee'] ?? 0)
                     + (float)($row['bonus'] ?? 0)
                     + $customSums['add'];
        $netSalary = max(0, $totalIncome - (float)($row['deductions'] ?? 0) - $customSums['deduct']);

        $upd = $this->db->prepare("
            UPDATE monthly_payroll SET
                total_boarding_days = :b_days,
                boarding_rate = :b_rate,
                boarding_base_salary = :b_base,
                boarding_std_days = :b_std,
                boarding_pay = :b_pay,
                total_income = :ti,
                net_salary = :ns
            WHERE employee_id = :eid AND month = :m AND year = :y
        ");
        $upd->execute([
            ':b_days' => $useDays,
            ':b_rate' => $effectiveRate,
            ':b_base' => $boardBase,
            ':b_std' => $useStdDays,
            ':b_pay' => $boardingPay,
            ':ti' => $totalIncome,
            ':ns' => $netSalary,
            ':eid' => $empId,
            ':m' => $month,
            ':y' => $year
        ]);

        return [
            'employee_id' => $empId,
            'total_boarding_days' => $useDays,
            'boarding_rate' => $effectiveRate,
            'boarding_base_salary' => $boardBase,
            'boarding_std_days' => $useStdDays,
            'boarding_pay' => $boardingPay,
            'total_income' => $totalIncome,
            'net_salary' => $netSalary
        ];
    }

    /**
     * Thống kê quỹ lương thực lãnh theo tháng (6 tháng gần nhất) cho Biểu đồ Dashboard
     */
    public function getMonthlyTrend(int $branchId, int $months = 6): array {
        $months = max(3, min(12, $months));
        $stmt = $this->db->prepare("
            SELECT p.year, p.month,
                   SUM(CASE WHEN e.salary_type = 'FIXED' THEN COALESCE(p.net_salary, 0) ELSE 0 END) AS fixed_total,
                   SUM(CASE WHEN e.salary_type = 'HOURLY' THEN COALESCE(p.net_salary, 0) ELSE 0 END) AS hourly_total,
                   SUM(COALESCE(p.net_salary, 0)) AS total_net,
                   COUNT(DISTINCT p.employee_id) AS emp_count
            FROM monthly_payroll p
            INNER JOIN employees e ON e.id = p.employee_id
            WHERE e.branch_id = :branch_id
            GROUP BY p.year, p.month
            ORDER BY p.year DESC, p.month DESC
            LIMIT 12
        ");
        $stmt->execute([':branch_id' => $branchId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $byKey = [];
        foreach ($rows as $r) {
            $k = sprintf('%04d-%02d', (int)$r['year'], (int)$r['month']);
            $byKey[$k] = [
                'year'         => (int)$r['year'],
                'month'        => (int)$r['month'],
                'fixed_total'  => round((float)$r['fixed_total']),
                'hourly_total' => round((float)$r['hourly_total']),
                'total_net'    => round((float)$r['total_net']),
                'emp_count'    => (int)$r['emp_count'],
            ];
        }

        // Xây dãy N tháng liên tục kết thúc tại tháng hiện tại
        $curY = (int)date('Y');
        $curM = (int)date('n');
        $series = [];
        for ($i = $months - 1; $i >= 0; $i--) {
            $ts = mktime(0, 0, 0, $curM - $i, 1, $curY);
            $y = (int)date('Y', $ts);
            $m = (int)date('n', $ts);
            $k = sprintf('%04d-%02d', $y, $m);
            $series[] = $byKey[$k] ?? [
                'year'         => $y,
                'month'        => $m,
                'fixed_total'  => 0,
                'hourly_total' => 0,
                'total_net'    => 0,
                'emp_count'    => 0,
            ];
        }

        return [
            'branch_id' => $branchId,
            'months'    => $months,
            'series'    => $series,
        ];
    }

    /**
     * Kiểm tra trạng thái khóa sổ kỳ lương của cơ sở trong tháng/năm
     */
    public function getPeriodLockInfo(int $branchId, int $month, int $year): array {
        try {
            $stmt = $this->db->prepare("
                SELECT is_locked, locked_by, locked_at
                FROM payroll_period_locks
                WHERE branch_id = :bid AND month = :m AND year = :y
                LIMIT 1
            ");
            $stmt->execute([':bid' => $branchId, ':m' => $month, ':y' => $year]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && (int)$row['is_locked'] === 1) {
                return [
                    'is_locked' => true,
                    'locked_by' => (string)($row['locked_by'] ?? ''),
                    'locked_at' => (string)($row['locked_at'] ?? ''),
                ];
            }
        } catch (Throwable $e) {
            // Bảng chưa tồn tại -> mặc định mở
        }
        return ['is_locked' => false, 'locked_by' => '', 'locked_at' => ''];
    }

    public function assertPeriodNotLocked(int $branchId, int $month, int $year): void {
        $lock = $this->getPeriodLockInfo($branchId, $month, $year);
        if ($lock['is_locked']) {
            $by = $lock['locked_by'] !== '' ? " (khóa bởi {$lock['locked_by']})" : '';
            throw new Exception("Kỳ lương Tháng {$month}/{$year} đã được KHÓA SỔ{$by}. Vui lòng mở khóa ở trang Bảng Lương trước khi chỉnh sửa.");
        }
    }

    /**
     * Khóa hoặc mở khóa kỳ lương cho một cơ sở
     */
    public function setPeriodLock(int $branchId, int $month, int $year, bool $lock, string $actorName = ''): array {
        $stmt = $this->db->prepare("
            INSERT INTO payroll_period_locks (branch_id, month, year, is_locked, locked_by, locked_at)
            VALUES (:bid, :m, :y, :locked, :by, :at)
            ON DUPLICATE KEY UPDATE
                is_locked = VALUES(is_locked),
                locked_by = VALUES(locked_by),
                locked_at = VALUES(locked_at)
        ");
        $now = date('Y-m-d H:i:s');
        $stmt->execute([
            ':bid'    => $branchId,
            ':m'      => $month,
            ':y'      => $year,
            ':locked' => $lock ? 1 : 0,
            ':by'     => $lock ? ($actorName ?: 'Quản trị viên') : null,
            ':at'     => $lock ? $now : null,
        ]);

        // Khi khóa sổ, chuyển các phiếu lương DRAFT của kỳ đó sang CONFIRMED (giữ nguyên PAID)
        if ($lock) {
            $upd = $this->db->prepare("
                UPDATE monthly_payroll p
                INNER JOIN employees e ON e.id = p.employee_id
                SET p.status = 'CONFIRMED'
                WHERE e.branch_id = :bid AND p.month = :m AND p.year = :y AND p.status = 'DRAFT'
            ");
            $upd->execute([':bid' => $branchId, ':m' => $month, ':y' => $year]);
        }

        return $this->getPeriodLockInfo($branchId, $month, $year);
    }

    /**
     * Đánh dấu trạng thái Đã chuyển khoản (PAID) / Chờ chi (CONFIRMED/DRAFT) cho 1 giáo viên
     */
    public function setPaymentStatus(int $employeeId, int $month, int $year, bool $isPaid): array {
        $status = $isPaid ? 'PAID' : 'DRAFT';
        $paidAt = $isPaid ? date('Y-m-d H:i:s') : null;

        // Đảm bảo có bản ghi monthly_payroll trước khi cập nhật
        $chk = $this->db->prepare("SELECT id FROM monthly_payroll WHERE employee_id = :eid AND month = :m AND year = :y LIMIT 1");
        $chk->execute([':eid' => $employeeId, ':m' => $month, ':y' => $year]);
        if (!$chk->fetch()) {
            $empModel = new Employee();
            $emp = $empModel->getById($employeeId);
            if ($emp) {
                $this->calculateMonth((int)$emp['branch_id'], (string)$emp['salary_type'], $month, $year);
            }
        }

        $upd = $this->db->prepare("
            UPDATE monthly_payroll
            SET status = :status, paid_at = :paid_at
            WHERE employee_id = :eid AND month = :m AND year = :y
        ");
        $upd->execute([
            ':status'  => $status,
            ':paid_at' => $paidAt,
            ':eid'     => $employeeId,
            ':m'       => $month,
            ':y'       => $year,
        ]);

        return [
            'employee_id' => $employeeId,
            'month'       => $month,
            'year'        => $year,
            'status'      => $status,
            'paid_at'     => $paidAt,
        ];
    }
}
