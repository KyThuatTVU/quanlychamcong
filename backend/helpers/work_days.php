<?php
/**
 * Helper tính Ngày Công Chuẩn tự động theo lịch từng tháng
 * Quy tắc (Cách A - theo Luật Lao Động):
 * - Ngày lễ nghỉ vẫn hưởng nguyên lương -> KHÔNG trừ ngày lễ khỏi ngày chuẩn.
 * - Ngày chuẩn phụ thuộc vào số ngày trong tháng & chế độ ngày nghỉ hàng tuần của nhân sự:
 *   + AUTO_OFF_SUN     : Nghỉ Chủ Nhật (Làm T2 - T7) => Tổng ngày tháng - số Chủ Nhật (24-27 ngày)
 *   + AUTO_OFF_SAT_SUN : Nghỉ Thứ 7 & CN (Làm T2 - T6) => Tổng ngày tháng - số T7 - số CN (20-23 ngày)
 *   + AUTO_HALF_SAT    : Nghỉ CN & nửa Thứ 7 => Tổng ngày tháng - số CN - 0.5 * số T7
 *   + FIXED            : Cố định theo hợp đồng (lấy đúng standard_work_days nhập tay)
 */

class WorkDaysHelper {
    public const MODE_AUTO_OFF_SUN     = 'AUTO_OFF_SUN';
    public const MODE_AUTO_OFF_SAT_SUN = 'AUTO_OFF_SAT_SUN';
    public const MODE_AUTO_HALF_SAT    = 'AUTO_HALF_SAT';
    public const MODE_FIXED            = 'FIXED';

    public static function validModes(): array {
        return [
            self::MODE_AUTO_OFF_SUN,
            self::MODE_AUTO_OFF_SAT_SUN,
            self::MODE_AUTO_HALF_SAT,
            self::MODE_FIXED,
        ];
    }

    /**
     * Thống kê lịch của một tháng/năm bất kỳ
     */
    public static function getMonthCalendarStats(int $month, int $year): array {
        if ($month < 1 || $month > 12) $month = (int)date('n');
        if ($year < 2000 || $year > 2100) $year = (int)date('Y');

        $firstDayTs = mktime(0, 0, 0, $month, 1, $year);
        $daysInMonth = (int)date('t', $firstDayTs);
        $sundays = 0;
        $saturdays = 0;

        for ($d = 1; $d <= $daysInMonth; $d++) {
            $dow = (int)date('N', mktime(0, 0, 0, $month, $d, $year)); // 1=Mon ... 6=Sat, 7=Sun
            if ($dow === 7) {
                $sundays++;
            } elseif ($dow === 6) {
                $saturdays++;
            }
        }

        return [
            'month' => $month,
            'year' => $year,
            'days_in_month' => $daysInMonth,
            'sundays' => $sundays,
            'saturdays' => $saturdays,
            'off_sun_days' => (float)($daysInMonth - $sundays),
            'off_sat_sun_days' => (float)($daysInMonth - $sundays - $saturdays),
            'half_sat_days' => (float)($daysInMonth - $sundays - ($saturdays * 0.5)),
        ];
    }

    /**
     * Suy luận chế độ ngày chuẩn hợp lý cho dữ liệu nhân viên cũ (nếu chưa cấu hình std_days_mode)
     */
    public static function inferMode(array $emp): string {
        $rawMode = trim((string)($emp['std_days_mode'] ?? ''));
        if (in_array($rawMode, self::validModes(), true)) {
            return $rawMode;
        }

        $schedule = mb_strtolower(trim((string)($emp['work_schedule'] ?? '')), 'UTF-8');
        $notes = mb_strtolower(trim((string)($emp['notes'] ?? '')), 'UTF-8');
        $stdDays = isset($emp['standard_work_days']) ? (float)$emp['standard_work_days'] : 0.0;

        // Nhận diện lịch làm Thứ 2 - Thứ 6 (nghỉ T7 & CN)
        if (
            strpos($schedule, 'thứ 6') !== false ||
            strpos($schedule, 't6') !== false ||
            strpos($notes, 'thứ 2 đến thứ 6') !== false ||
            ($stdDays >= 20.0 && $stdDays <= 23.0)
        ) {
            return self::MODE_AUTO_OFF_SAT_SUN;
        }

        // Các mức ngày chuẩn đặc thù theo hợp đồng riêng (VD: 13 ngày, 15 ngày...) -> giữ cố định
        if ($stdDays > 0 && ($stdDays < 20.0 || $stdDays > 28.0)) {
            return self::MODE_FIXED;
        }

        // Mặc định cho toàn bộ giáo viên bán trú làm T2-T7 nghỉ Chủ Nhật
        return self::MODE_AUTO_OFF_SUN;
    }

    /**
     * Tính ngày công chuẩn áp dụng cho 1 nhân viên trong tháng/năm cụ thể
     */
    public static function calculateForEmployee(array $emp, int $month, int $year, float $fallback = 26.0): float {
        $mode = self::inferMode($emp);
        $savedStd = isset($emp['standard_work_days']) ? (float)$emp['standard_work_days'] : 0.0;

        if ($mode === self::MODE_FIXED) {
            return $savedStd > 0 ? $savedStd : ($fallback > 0 ? $fallback : 26.0);
        }

        $stats = self::getMonthCalendarStats($month, $year);
        switch ($mode) {
            case self::MODE_AUTO_OFF_SAT_SUN:
                return $stats['off_sat_sun_days'];
            case self::MODE_AUTO_HALF_SAT:
                return $stats['half_sat_days'];
            case self::MODE_AUTO_OFF_SUN:
            default:
                return $stats['off_sun_days'];
        }
    }

    /**
     * Kiểm tra ký hiệu chấm công được tính 1.0 công lương
     * Bao gồm ngày đi làm (X) và ngày nghỉ lễ hưởng nguyên lương (L) theo Cách A
     */
    public static function isFullWorkSymbol(string $sym): bool {
        $s = strtoupper(trim($sym));
        return in_array($s, [
            'X', 'X + TC', 'X+TC', 'X + CT', 'X+CT',
            'L', 'L + TC', 'L+TC', 'L + CT', 'L+CT',
            'NL', 'LE', 'LỄ'
        ], true);
    }

    /**
     * Kiểm tra ký hiệu chấm công được tính 0.5 công lương
     */
    public static function isHalfWorkSymbol(string $sym): bool {
        $s = strtoupper(trim($sym));
        return in_array($s, [
            '0.5', '0.5X',
            '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC',
            '0.5 + CT', '0.5+CT', '0.5X+CT', '0.5X + CT'
        ], true);
    }

    /**
     * Cộng thêm đúng 1 tháng vào ngày YYYY-MM-DD (giữ nguyên số ngày, kẹp về cuối tháng nếu tháng sau ngắn hơn).
     * VD: 2026-10-19 -> 2026-11-19; 2026-01-31 -> 2026-02-28
     */
    public static function addOneMonth(string $dateStr): ?string {
        $dateStr = trim($dateStr);
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $dateStr, $m)) {
            return null;
        }
        $y = (int)$m[1];
        $mo = (int)$m[2] + 1;
        $d = (int)$m[3];
        if ($mo > 12) {
            $mo = 1;
            $y++;
        }
        $maxDay = (int)date('t', mktime(0, 0, 0, $mo, 1, $y));
        return sprintf('%04d-%02d-%02d', $y, $mo, min($d, $maxDay));
    }

    /**
     * Đếm số ngày làm việc theo lịch trong khoảng [fromDate .. toDate] cho nhân viên (dùng khi nhân sự online/khoán có tách thử việc -> chính thức)
     */
    public static function countWorkDaysInRange(array $emp, string $fromDate, string $toDate): float {
        $tsFrom = strtotime($fromDate);
        $tsTo = strtotime($toDate);
        if ($tsFrom === false || $tsTo === false || $tsTo < $tsFrom) {
            return 0.0;
        }
        $mode = self::inferMode($emp);
        $count = 0.0;
        for ($ts = $tsFrom; $ts <= $tsTo; $ts += 86400) {
            $dow = (int)date('N', $ts); // 1=Mon ... 6=Sat, 7=Sun
            if ($dow === 7) {
                continue;
            }
            if ($dow === 6) {
                if ($mode === self::MODE_AUTO_OFF_SAT_SUN) continue;
                if ($mode === self::MODE_AUTO_HALF_SAT) {
                    $count += 0.5;
                    continue;
                }
            }
            $count += 1.0;
        }
        return round($count, 1);
    }

    /**
     * Kiểm tra ký hiệu có kèm tăng ca / ca tối
     */
    public static function hasOtSymbol(string $sym): bool {
        $s = strtoupper(trim($sym));
        return in_array($s, [
            'X + TC', 'X+TC', 'TC', 'P + TC', 'P+TC',
            '0.5 + TC', '0.5+TC', '0.5X+TC', '0.5X + TC',
            'X + CT', 'X+CT', 'CT', 'P + CT', 'P+CT',
            '0.5 + CT', '0.5+CT', '0.5X+CT', '0.5X + CT',
            'L + TC', 'L+TC', 'L + CT', 'L+CT'
        ], true);
    }
}
