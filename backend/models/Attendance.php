<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/work_days.php';
require_once __DIR__ . '/Employee.php';

class Attendance {
    private PDO $db;

    public function __construct() {
        $this->db = Database::getConnection();
        $this->ensureSchema();
    }

    private function ensureSchema(): void {
        static $checked = false;
        if ($checked) return;
        $checked = true;

        try {
            $cols = $this->db->query("SHOW COLUMNS FROM daily_attendance")->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array('boarding_unit', $cols)) {
                $this->db->exec("ALTER TABLE daily_attendance ADD COLUMN boarding_unit DECIMAL(3,1) DEFAULT 0.0 COMMENT 'Số buổi bán trú trong ngày (0, 0.5, 1.0)' AFTER has_boarding");
            }
        } catch (Throwable $e) {}
    }

    /**
     * Lấy dữ liệu chấm công chi tiết theo 1 ngày cụ thể (Bảng chi tiết giờ vào/ra chuẩn như file Excel)
     */
    public function getDayAttendance(int $branchId, string $salaryType, string $workDate): array {
        $empModel = new Employee();
        $dObj = strtotime($workDate);
        $m = (int)date('n', $dObj);
        $y = (int)date('Y', $dObj);
        $employees = $empModel->getList($branchId, $salaryType, '', $m, $y);

        // Nếu đang xem tab Lương Theo Giờ: bổ sung các nhân sự Lương Cứng kiêm làm thêm giờ (has_hourly_work = 1, VD: Nguyễn Huỳnh Kỹ Thuật)
        if ($salaryType === 'HOURLY') {
            $fixedList = $empModel->getList($branchId, 'FIXED', '', $m, $y);
            foreach ($fixedList as $fe) {
                if (!empty($fe['has_hourly_work'])) {
                    $employees[] = $fe;
                }
            }
        }

        // Lọc bỏ nhân sự quản lý / kỹ thuật làm online hoặc lương khoán không cần chấm công hành chính ban ngày (chỉ áp dụng ở tab FIXED)
        // VÀ lọc bỏ nhân sự đã nghỉ việc trước ngày này hoặc chưa đến ngày bắt đầu làm việc
        $employees = array_values(array_filter($employees, function($emp) use ($workDate, $salaryType) {
            if ($salaryType === 'FIXED') {
                $isOnline = ($emp['employee_code'] === 'NV001')
                         || ((int)$emp['id'] === 25)
                         || (stripos($emp['full_name'] ?? '', 'Kiều Trân') !== false)
                         || (stripos($emp['position'] ?? '', 'online') !== false)
                         || (stripos($emp['notes'] ?? '', 'online') !== false)
                         || (stripos($emp['notes'] ?? '', 'khoán') !== false)
                         || (stripos($emp['notes'] ?? '', 'không chấm') !== false);
                if ($isOnline) return false;
            }

            // Đã có trạng thái nghỉ việc:
            if ($emp['status'] === 'RESIGNED') {
                if (empty($emp['resigned_date']) || $workDate > $emp['resigned_date']) {
                    return false;
                }
            }

            // Chưa đến ngày vào làm:
            if (!empty($emp['start_date']) && $workDate < $emp['start_date']) {
                return false;
            }

            return true;
        }));

        if (empty($employees)) {
            return [];
        }

        if ($salaryType === 'HOURLY') {
            $sql = "SELECT a.* 
                    FROM daily_attendance a
                    JOIN employees e ON a.employee_id = e.id
                    WHERE e.branch_id = :branch_id 
                      AND (e.salary_type = 'HOURLY' OR (e.salary_type = 'FIXED' AND e.has_hourly_work = 1))
                      AND a.work_date = :work_date";
            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':branch_id' => $branchId,
                ':work_date' => $workDate
            ]);
        } else {
            $sql = "SELECT a.* 
                    FROM daily_attendance a
                    JOIN employees e ON a.employee_id = e.id
                    WHERE e.branch_id = :branch_id 
                      AND e.salary_type = :salary_type
                      AND a.work_date = :work_date";
            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':branch_id' => $branchId,
                ':salary_type' => $salaryType,
                ':work_date' => $workDate
            ]);
        }
        $records = $stmt->fetchAll();

        // Index by employee_id
        $attMap = [];
        foreach ($records as $r) {
            $attMap[$r['employee_id']] = $r;
        }

        // Merge with employee master list
        $result = [];
        foreach ($employees as $emp) {
            $empId = $emp['id'];
            $att = $attMap[$empId] ?? null;
            $emp['attendance'] = $att;
            $result[] = $emp;
        }

        return $result;
    }

    /**
     * Lấy dữ liệu chấm công cả tháng của 1 chi nhánh (Ma trận ngày 1 -> 31)
     */
    public function getMonthMatrix(int $branchId, string $salaryType, int $month, int $year): array {
        $empModel = new Employee();
        $employees = $empModel->getList($branchId, $salaryType, '', $month, $year);

        // Nếu đang xem tab Lương Theo Giờ: bổ sung các nhân sự Lương Cứng kiêm làm thêm giờ (has_hourly_work = 1)
        if ($salaryType === 'HOURLY') {
            $fixedList = $empModel->getList($branchId, 'FIXED', '', $month, $year);
            foreach ($fixedList as $fe) {
                if (!empty($fe['has_hourly_work'])) {
                    $employees[] = $fe;
                }
            }
        }

        $startDate = sprintf('%04d-%02d-01', $year, $month);
        $daysInMonth = (int)date('t', strtotime($startDate));
        $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);

        // Lọc bỏ nhân sự quản lý / kỹ thuật làm online hoặc lương khoán không cần chấm công hành chính ban ngày (chỉ áp dụng ở tab FIXED)
        // VÀ lọc bỏ nhân sự đã nghỉ việc trước tháng này hoặc chưa đến ngày vào làm
        $employees = array_values(array_filter($employees, function($emp) use ($startDate, $endDate, $salaryType) {
            if ($salaryType === 'FIXED') {
                $isOnline = ($emp['employee_code'] === 'NV001')
                         || ((int)$emp['id'] === 25)
                         || (stripos($emp['full_name'] ?? '', 'Kiều Trân') !== false)
                         || (stripos($emp['position'] ?? '', 'online') !== false)
                         || (stripos($emp['notes'] ?? '', 'online') !== false)
                         || (stripos($emp['notes'] ?? '', 'khoán') !== false)
                         || (stripos($emp['notes'] ?? '', 'không chấm') !== false);
                if ($isOnline) return false;
            }

            // Đã có trạng thái nghỉ việc:
            if ($emp['status'] === 'RESIGNED') {
                // Đã nghỉ trước tháng này hoặc không có ngày nghỉ việc -> LOẠI KHỎI MA TRẬN
                if (empty($emp['resigned_date']) || $emp['resigned_date'] < $startDate) {
                    return false;
                }
            }

            // Chưa đến ngày vào làm trong tháng này:
            if (!empty($emp['start_date']) && $emp['start_date'] > $endDate) {
                return false;
            }

            return true;
        }));

        if (empty($employees)) {
            return [];
        }

        // Lấy toàn bộ record chấm công trong tháng của chi nhánh
        if ($salaryType === 'HOURLY') {
            $sql = "SELECT a.* 
                    FROM daily_attendance a
                    JOIN employees e ON a.employee_id = e.id
                    WHERE e.branch_id = :branch_id 
                      AND (e.salary_type = 'HOURLY' OR (e.salary_type = 'FIXED' AND e.has_hourly_work = 1))
                      AND a.work_date BETWEEN :start_date AND :end_date";
            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':branch_id' => $branchId,
                ':start_date' => $startDate,
                ':end_date' => $endDate
            ]);
        } else {
            $sql = "SELECT a.* 
                    FROM daily_attendance a
                    JOIN employees e ON a.employee_id = e.id
                    WHERE e.branch_id = :branch_id 
                      AND e.salary_type = :salary_type
                      AND a.work_date BETWEEN :start_date AND :end_date";
            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':branch_id' => $branchId,
                ':salary_type' => $salaryType,
                ':start_date' => $startDate,
                ':end_date' => $endDate
            ]);
        }
        $records = $stmt->fetchAll();

        // Gom nhóm theo employee_id và day
        $matrix = [];
        foreach ($records as $r) {
            $empId = $r['employee_id'];
            $day = (int)date('j', strtotime($r['work_date']));
            $matrix[$empId][$day] = $r;
        }

        // Ghép vào danh sách nhân viên
        $result = [];
        foreach ($employees as $emp) {
            $empId = $emp['id'];
            $emp['attendance_days'] = $matrix[$empId] ?? [];
            $result[] = $emp;
        }

        return $result;
    }

    /**
     * Lưu hoặc cập nhật chấm công của 1 nhân viên trong 1 ngày cụ thể
     * Tự động tính toán số phút trễ, số giờ tăng ca hoặc quy đổi số ca dạy 90 phút
     */
    public function saveDailyRecord(array $data): array {
        $employeeId = (int)$data['employee_id'];
        $workDate = trim($data['work_date']);

        $empModel = new Employee();
        $emp = $empModel->getById($employeeId);
        if (!$emp) {
            throw new Exception("Không tìm thấy hồ sơ giáo viên ID $employeeId");
        }

        // Chặn chỉnh sửa chấm công nếu kỳ lương tháng đó đã được khóa sổ
        if (preg_match('/^(\d{4})-(\d{2})-\d{2}$/', $workDate, $dm)) {
            $this->assertAttendancePeriodUnlocked((int)$emp['branch_id'], (int)$dm[2], (int)$dm[1]);
        }

        $salaryType = $emp['salary_type'];
        $isDual = ($salaryType === 'FIXED' && !empty($emp['has_hourly_work']));
        $saveAsHourly = ($salaryType === 'HOURLY')
            || ($isDual && (
                strtoupper((string)($data['attendance_mode'] ?? '')) === 'HOURLY'
                || array_key_exists('evening_in', $data)
                || array_key_exists('morning_in', $data)
                || array_key_exists('afternoon_in', $data)
                || array_key_exists('actual_slots', $data)
            ));

        if (!$saveAsHourly) {
            // XỬ LÝ LƯƠNG CỨNG
            $timeIn = !empty($data['time_in']) ? $data['time_in'] : null;
            $timeOut = !empty($data['time_out']) ? $data['time_out'] : null;
            $workSymbol = !empty($data['work_symbol']) ? trim($data['work_symbol']) : '-';
            $isOt = !empty($data['is_overtime']) ? 1 : 0;
            $notes = $data['notes'] ?? '';

            // Tính thời gian làm và phút trễ (theo nguyên tắc BÙ QUA SỚT LẠI:
            // Nếu vào trễ nhưng về muộn hơn và tổng thời gian làm việc >= ca quy định thì KHÔNG tính trễ).
            $lateMinutes = 0;
            $workedHours = 0.0;
            $diffMins = 0;

            if ($timeIn && $timeOut) {
                $secIn = strtotime("1970-01-01 $timeIn");
                $secOut = strtotime("1970-01-01 $timeOut");
                if ($secOut < $secIn) {
                    $secOut += 86400; // Qua đêm
                }
                $diffMins = (int)round(($secOut - $secIn) / 60);
                $workedHours = $diffMins / 60.0;

                // Xác định thời lượng ca quy định (phút)
                $reqMins = 0;
                if (!empty($emp['default_time_in']) && !empty($emp['default_time_out'])) {
                    $secDefIn = strtotime("1970-01-01 " . $emp['default_time_in']);
                    $secDefOut = strtotime("1970-01-01 " . $emp['default_time_out']);
                    if ($secDefOut < $secDefIn) $secDefOut += 86400;
                    $reqMins = (int)round(($secDefOut - $secDefIn) / 60);
                } elseif (!empty($emp['standard_hours']) && (float)$emp['standard_hours'] > 0) {
                    $reqMins = (int)round((float)$emp['standard_hours'] * 60);
                } else {
                    $reqMins = 480; // Mặc định 8h
                }

                // Nếu tổng thời gian làm >= ca quy định thì = 0p (bù trừ thỏa đáng)
                // Chỉ tính trễ khi tổng thời gian làm bị THIẾU so với ca quy định
                if ($diffMins < $reqMins) {
                    $lateMinutes = $reqMins - $diffMins;
                } else {
                    $lateMinutes = 0;
                }
            } elseif ($timeIn && !empty($emp['default_time_in'])) {
                // Chỉ mới quẹt giờ vào, chưa có giờ ra: tạm so với giờ vào quy định
                $secIn = strtotime("1970-01-01 $timeIn");
                $secDefIn = strtotime("1970-01-01 " . $emp['default_time_in']);
                if ($secIn > $secDefIn) {
                    $lateMinutes = (int)round(($secIn - $secDefIn) / 60);
                }
            }

            // Tính tăng ca
            $otHours = 0.0;
            $stdHours = (float)($emp['standard_hours'] ?: 8.0);

            // NGHIỆP VỤ BẮT BUỘC: Không tự động xác định tăng ca chỉ từ giờ vào/ra hay làm quá giờ chuẩn.
            // Chỉ tính tăng ca khi người quản lý chủ động xác nhận ($isOt = 1) hoặc nhập số ca/giờ tăng ca.
            if ($isOt) {
                $rawOt = isset($data['ot_hours']) ? trim(str_replace(',', '.', (string)$data['ot_hours'])) : '';
                if ($rawOt !== '' && is_numeric($rawOt) && (float)$rawOt > 0) {
                    $otHours = round((float)$rawOt, 2);
                } else {
                    $otHours = 1.50; // Mặc định 1 ca = 1.50h khi bật Có tăng ca
                }
            } else {
                $otHours = 0.0;
                $isOt = 0;
            }

            if ($isOt && $otHours > 0) {
                if ($workSymbol === '-' || empty($workSymbol)) {
                    $workSymbol = ($timeIn && $timeOut) ? 'X + CT' : 'CT';
                } elseif ($workSymbol === 'X') {
                    $workSymbol = 'X + CT';
                } elseif ($workSymbol === '0.5') {
                    $workSymbol = '0.5 + CT';
                } elseif ($workSymbol === 'P') {
                    $workSymbol = 'P + CT';
                } elseif ($workSymbol === 'L') {
                    $workSymbol = 'L + CT';
                }
            } else {
                if (in_array($workSymbol, ['X + TC', 'X+TC', 'X + CT', 'X+CT'])) {
                    $workSymbol = 'X';
                } elseif (in_array($workSymbol, ['0.5 + TC', '0.5+TC', '0.5 + CT', '0.5+CT'])) {
                    $workSymbol = '0.5';
                } elseif (in_array($workSymbol, ['P + TC', 'P+TC', 'P + CT', 'P+CT'])) {
                    $workSymbol = 'P';
                } elseif (in_array($workSymbol, ['L + TC', 'L+TC', 'L + CT', 'L+CT'])) {
                    $workSymbol = 'L';
                } elseif (in_array($workSymbol, ['CT', 'TC'])) {
                    $workSymbol = '-';
                } elseif ($timeIn && $timeOut && ($workSymbol === '-' || empty($workSymbol))) {
                    $workSymbol = 'X';
                }
            }

            $salarySymbol = $workSymbol;
            $otSalaryHours = ($isOt && $otHours > 0) ? $otHours : 0.0;
            $confirmStatus = (($timeIn && $timeOut) || ($isOt && $otHours > 0) || !in_array($workSymbol, ['-', ''])) ? 'Đã xác nhận' : 'Chưa nhập';

            $sql = "INSERT INTO daily_attendance (
                employee_id, work_date, time_in, time_out, late_minutes, is_overtime,
                ot_hours, work_symbol, salary_symbol, ot_salary_hours, confirmation_status, notes
            ) VALUES (
                :employee_id, :work_date, :time_in, :time_out, :late_minutes, :is_overtime,
                :ot_hours, :work_symbol, :salary_symbol, :ot_salary_hours, :confirmation_status, :notes
            ) ON DUPLICATE KEY UPDATE
                time_in = VALUES(time_in),
                time_out = VALUES(time_out),
                late_minutes = VALUES(late_minutes),
                is_overtime = VALUES(is_overtime),
                ot_hours = VALUES(ot_hours),
                work_symbol = VALUES(work_symbol),
                salary_symbol = VALUES(salary_symbol),
                ot_salary_hours = VALUES(ot_salary_hours),
                confirmation_status = VALUES(confirmation_status),
                notes = VALUES(notes)";

            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':employee_id' => $employeeId,
                ':work_date' => $workDate,
                ':time_in' => $timeIn,
                ':time_out' => $timeOut,
                ':late_minutes' => $lateMinutes,
                ':is_overtime' => $isOt,
                ':ot_hours' => $otHours,
                ':work_symbol' => $workSymbol,
                ':salary_symbol' => $salarySymbol,
                ':ot_salary_hours' => $otSalaryHours,
                ':confirmation_status' => $confirmStatus,
                ':notes' => $notes
            ]);

            // Tự động đồng bộ ngay sang bảng tổng hợp lương tháng
            $this->syncMonthlyPayroll($employeeId, $workDate);

            return [
                'employee_id' => $employeeId,
                'work_date' => $workDate,
                'work_symbol' => $workSymbol,
                'late_minutes' => $lateMinutes,
                'ot_hours' => $otHours,
                'is_overtime' => $isOt,
                'status' => $confirmStatus
            ];
        } else {
            // XỬ LÝ LƯƠNG THEO GIỜ (3 CA)
            $mIn = !empty($data['morning_in']) ? $data['morning_in'] : null;
            $mOut = !empty($data['morning_out']) ? $data['morning_out'] : null;
            $aIn = !empty($data['afternoon_in']) ? $data['afternoon_in'] : null;
            $aOut = !empty($data['afternoon_out']) ? $data['afternoon_out'] : null;
            $eIn = !empty($data['evening_in']) ? $data['evening_in'] : null;
            $eOut = !empty($data['evening_out']) ? $data['evening_out'] : null;
            if (array_key_exists('boarding_unit', $data) && $data['boarding_unit'] !== null && $data['boarding_unit'] !== '') {
                $boardingUnit = max(0.0, round((float)str_replace(',', '.', (string)$data['boarding_unit']), 1));
                $hasBoarding = $boardingUnit > 0 ? 1 : 0;
            } else {
                $hasBoarding = !empty($data['has_boarding']) ? 1 : 0;
                $boardingUnit = $hasBoarding ? 1.0 : 0.0;
            }
            $notes = $data['notes'] ?? '';

            // Tính phút từng ca (hỗ trợ qua đêm)
            $calcMins = function($in, $out) {
                if (!$in || !$out) return 0;
                $secIn = strtotime("1970-01-01 $in");
                $secOut = strtotime("1970-01-01 $out");
                if ($secOut < $secIn) $secOut += 86400;
                $diff = ($secOut - $secIn) / 60;
                return max(0, (int)round($diff));
            };

            $mMins = $calcMins($mIn, $mOut);
            $aMins = $calcMins($aIn, $aOut);
            $eMins = $calcMins($eIn, $eOut);
            $totMins = $mMins + $aMins + $eMins;

            // SỐ CA THỰC TẾ ĐƯỢC TÍNH LƯƠNG: Căn cứ vào số ca thực tế do người quản lý xác nhận (hỗ trợ cả số thập phân như 0.5, 0.67, 1.5)
            $rawActual = isset($data['actual_slots']) ? trim(str_replace(',', '.', (string)$data['actual_slots'])) : '';
            $actualSlots = ($rawActual !== '' && is_numeric($rawActual))
                ? max(0.0, round((float)$rawActual, 2))
                : null;
            if ($actualSlots !== null && $actualSlots <= 0 && $totMins <= 0) {
                $actualSlots = null;
            }

            // Nếu người quản lý đã nhập số ca thực tế thì Tổng ca ưu tiên lấy theo số ca thực tế; nếu chưa thì tính theo phút / 90
            if ($actualSlots !== null) {
                $totSlots = $actualSlots;
            } else {
                $totSlots = round($totMins / 90.0, 2);
            }
            $confirmStatus = ($totMins > 0 || $hasBoarding || ($actualSlots !== null && $actualSlots > 0)) ? 'Đã xác nhận' : 'Chưa nhập';

            $workSymbol = !empty($data['work_symbol']) ? trim($data['work_symbol']) : '-';
            if ($totSlots <= 0 && $workSymbol !== '-' && preg_match('/^[0-9.]+\s*[SCT](\s*\+\s*[0-9.]+\s*[SCT])*$/i', $workSymbol)) {
                $workSymbol = '-';
            }
            $salarySymbol = !empty($data['salary_symbol']) ? trim($data['salary_symbol']) : $workSymbol;

            // Nếu là nhân sự vừa Lương cứng vừa Lương giờ ($isDual), không ghi đè ký hiệu công ngày hành chính (X/P/...) khi lưu chấm công giờ
            $symbolUpdateSql = $isDual
                ? ''
                : "work_symbol = VALUES(work_symbol),\n                salary_symbol = VALUES(salary_symbol),\n                ";

            $sql = "INSERT INTO daily_attendance (
                employee_id, work_date, work_symbol, salary_symbol, morning_in, morning_out, morning_minutes,
                afternoon_in, afternoon_out, afternoon_minutes, evening_in, evening_out, evening_minutes,
                total_minutes, total_slots, has_boarding, boarding_unit, actual_slots, confirmation_status, notes
            ) VALUES (
                :employee_id, :work_date, :work_symbol, :salary_symbol, :morning_in, :morning_out, :morning_minutes,
                :afternoon_in, :afternoon_out, :afternoon_minutes, :evening_in, :evening_out, :evening_minutes,
                :total_minutes, :total_slots, :has_boarding, :boarding_unit, :actual_slots, :confirmation_status, :notes
            ) ON DUPLICATE KEY UPDATE
                {$symbolUpdateSql}morning_in = VALUES(morning_in),
                morning_out = VALUES(morning_out),
                morning_minutes = VALUES(morning_minutes),
                afternoon_in = VALUES(afternoon_in),
                afternoon_out = VALUES(afternoon_out),
                afternoon_minutes = VALUES(afternoon_minutes),
                evening_in = VALUES(evening_in),
                evening_out = VALUES(evening_out),
                evening_minutes = VALUES(evening_minutes),
                total_minutes = VALUES(total_minutes),
                total_slots = VALUES(total_slots),
                has_boarding = VALUES(has_boarding),
                boarding_unit = VALUES(boarding_unit),
                actual_slots = VALUES(actual_slots),
                confirmation_status = VALUES(confirmation_status),
                notes = VALUES(notes)";

            $stmt = $this->db->prepare($sql);
            $stmt->execute([
                ':employee_id' => $employeeId,
                ':work_date' => $workDate,
                ':work_symbol' => $workSymbol,
                ':salary_symbol' => $salarySymbol,
                ':morning_in' => $mIn,
                ':morning_out' => $mOut,
                ':morning_minutes' => $mMins,
                ':afternoon_in' => $aIn,
                ':afternoon_out' => $aOut,
                ':afternoon_minutes' => $aMins,
                ':evening_in' => $eIn,
                ':evening_out' => $eOut,
                ':evening_minutes' => $eMins,
                ':total_minutes' => $totMins,
                ':total_slots' => $totSlots,
                ':has_boarding' => $hasBoarding,
                ':boarding_unit' => $boardingUnit,
                ':actual_slots' => $actualSlots,
                ':confirmation_status' => $confirmStatus,
                ':notes' => $notes
            ]);

            // Tự động đồng bộ ngay sang bảng tổng hợp lương tháng
            $this->syncMonthlyPayroll($employeeId, $workDate);

            return [
                'employee_id' => $employeeId,
                'work_date' => $workDate,
                'total_minutes' => $totMins,
                'total_slots' => $totSlots,
                'has_boarding' => $hasBoarding,
                'boarding_unit' => $boardingUnit,
                'actual_slots' => $actualSlots,
                'status' => $confirmStatus
            ];
        }
    }

    /**
     * Đồng bộ tức thì chấm công tháng của nhân viên sang bảng monthly_payroll
     * Đảm bảo Tổng ca được tính chính xác từ số ca thực tế đã xác nhận (actual_slots)
     *
     * @param bool  $preferProfileRates Khi true (gọi sau khi sửa Hồ sơ giáo viên), ưu tiên lấy đơn giá / lương mới nhất từ bảng employees thay vì giữ đơn giá cũ trong monthly_payroll.
     * @param array $changedFields      Danh sách tên cột vừa thay đổi trong hồ sơ (dùng để biết có đồng bộ efficiency_bonus không).
     */
    public function syncMonthlyPayroll(int $employeeId, string $workDate, bool $preferProfileRates = false, array $changedFields = []): void {
        try {
            $month = (int)date('n', strtotime($workDate));
            $year = (int)date('Y', strtotime($workDate));
            $startDate = sprintf('%04d-%02d-01', $year, $month);
            $daysInMonth = (int)date('t', strtotime($startDate));
            $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);

            $empModel = new Employee();
            $emp = $empModel->getById($employeeId);
            if (!$emp) return;

            $branchId = (int)$emp['branch_id'];
            $salaryType = $emp['salary_type'];

            // Lấy config chi nhánh
            $cfgStmt = $this->db->prepare("SELECT * FROM system_config WHERE branch_id = :branch_id LIMIT 1");
            $cfgStmt->execute([':branch_id' => $branchId]);
            $config = $cfgStmt->fetch() ?: [
                'standard_work_days' => 26,
                'lunch_allowance' => 25000,
                'default_ot_rate' => 120000,
                'default_slot_rate' => 120000
            ];
            $branchStdDays = (float)($config['standard_work_days'] ?: 26);
            $lunchRate = (float)($config['lunch_allowance'] ?: 25000);

            // Đảm bảo schema bảng monthly_payroll đã cập nhật đầy đủ cột mới (uniform_fee, substitute_days, substitute_pay)
            require_once __DIR__ . '/Payroll.php';
            new Payroll();

            // Lấy điều chỉnh nếu đã lưu trước đó trong monthly_payroll
            $prevStmt = $this->db->prepare("SELECT bonus, deductions, uniform_fee, substitute_days, efficiency_bonus, note, director_review, attendance_allowance, hourly_rate, morning_rate, evening_rate, boarding_rate, boarding_base_salary, boarding_std_days, custom_items FROM monthly_payroll WHERE employee_id = :emp_id AND month = :m AND year = :y");
            $prevStmt->execute([':emp_id' => $employeeId, ':m' => $month, ':y' => $year]);
            $prevPayroll = $prevStmt->fetch() ?: ['bonus' => 0, 'deductions' => 0, 'uniform_fee' => 0, 'substitute_days' => 0, 'efficiency_bonus' => null, 'note' => '', 'director_review' => '', 'attendance_allowance' => null, 'hourly_rate' => 0, 'morning_rate' => 0, 'evening_rate' => 0, 'boarding_rate' => 0, 'boarding_base_salary' => 0, 'boarding_std_days' => 0, 'custom_items' => '[]'];
            $customItems = Payroll::parseCustomItems($prevPayroll['custom_items'] ?? '[]');
            $customSums = Payroll::sumCustomItems($customItems);

            $bonus = (float)($prevPayroll['bonus'] ?? 0);
            $deductions = (float)($prevPayroll['deductions'] ?? 0);
            $uniformFee = ($month === 11) ? (float)($prevPayroll['uniform_fee'] ?? 0) : 0.0;
            $substituteDays = ($month === 11) ? (float)($prevPayroll['substitute_days'] ?? 0) : 0.0;
            $empEffBonus = (float)($emp['efficiency_bonus'] ?? 0.0);
            if ($preferProfileRates && (in_array('efficiency_bonus', $changedFields, true) || $empEffBonus > 0)) {
                $effBonus = $empEffBonus;
            } else {
                $effBonus = (isset($prevPayroll['efficiency_bonus']) && $prevPayroll['efficiency_bonus'] !== null)
                    ? (float)$prevPayroll['efficiency_bonus']
                    : $empEffBonus;
            }
            $note = $prevPayroll['note'] ?? '';
            $directorReview = $prevPayroll['director_review'] ?? ($emp['notes'] ?? '');
            $attAllowance = (isset($prevPayroll['attendance_allowance']) && $prevPayroll['attendance_allowance'] !== null && (float)$prevPayroll['attendance_allowance'] > 0)
                ? (float)$prevPayroll['attendance_allowance']
                : (float)($emp['attendance_allowance'] ?? 0.0);

            if ($salaryType === 'HOURLY') {
                $attStmt = $this->db->prepare("SELECT * FROM daily_attendance WHERE employee_id = :emp_id AND work_date BETWEEN :start AND :end");
                $attStmt->execute([':emp_id' => $employeeId, ':start' => $startDate, ':end' => $endDate]);
                $attList = $attStmt->fetchAll();

                require_once __DIR__ . '/Payroll.php';
                $empCalc = $emp;
                $preProbCfg = Payroll::resolveHourlyProbationConfig($emp, $config, $month, $year, true);
                if (!$preferProfileRates) {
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
                }

                $slotBreakdown = Payroll::calculateHourlySlots($attList, $empCalc, $config, $month, $year);
                $totalSlots = $slotBreakdown['total_slots'];
                $salaryBySlots = $slotBreakdown['salary_by_slots'];
                $boardingDays = $slotBreakdown['boarding_days'];
                $boardPay = $slotBreakdown['boarding_pay'];

                if ($slotBreakdown['has_probation_split']) {
                    $splitNote = $slotBreakdown['split_note'];
                    if (empty($note) || stripos($note, '[2 bảng lương]') !== false || stripos($note, 'thử việc') !== false || stripos($note, '9.67 ca') !== false) {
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

                $saveSql = "INSERT INTO monthly_payroll (
                    employee_id, month, year, total_days_x, total_ot_hours, ot_count,
                    total_slots, probation_slots, official_slots, morning_slots, evening_slots, total_boarding_days, probation_boarding_days, official_boarding_days, late_count, total_late_minutes,
                    standard_work_days, base_salary, hourly_rate, morning_rate, evening_rate, boarding_rate, boarding_base_salary, boarding_std_days, probation_hourly_rate, official_hourly_rate, probation_boarding_rate, official_boarding_rate, probation_end_date,
                    salary_by_days, daily_salary_rate, salary_by_slots, ot_pay, boarding_pay,
                    attendance_allowance, efficiency_bonus, lunch_allowance, travel_allowance, bonus, total_income, deductions, net_salary, note, director_review
                ) VALUES (
                    :employee_id, :month, :year, 0, 0, 0,
                    :total_slots, :probation_slots, :official_slots, :morning_slots, :evening_slots, :total_boarding_days, :probation_boarding_days, :official_boarding_days, 0, 0,
                    26.0, 0, :hourly_rate, :morning_rate, :evening_rate, :boarding_rate, :boarding_base_salary, :boarding_std_days, :probation_hourly_rate, :official_hourly_rate, :probation_boarding_rate, :official_boarding_rate, :probation_end_date,
                    0, 0, :salary_by_slots, 0, :boarding_pay,
                    :attendance_allowance, :efficiency_bonus, 0, :travel_allowance, :bonus, :total_income, :deductions, :net_salary, :note, :director_review
                ) ON DUPLICATE KEY UPDATE
                    total_slots = VALUES(total_slots),
                    probation_slots = VALUES(probation_slots),
                    official_slots = VALUES(official_slots),
                    morning_slots = VALUES(morning_slots),
                    evening_slots = VALUES(evening_slots),
                    total_boarding_days = VALUES(total_boarding_days),
                    probation_boarding_days = VALUES(probation_boarding_days),
                    official_boarding_days = VALUES(official_boarding_days),
                    hourly_rate = VALUES(hourly_rate),
                    morning_rate = VALUES(morning_rate),
                    evening_rate = VALUES(evening_rate),
                    boarding_rate = VALUES(boarding_rate),
                    boarding_base_salary = VALUES(boarding_base_salary),
                    boarding_std_days = VALUES(boarding_std_days),
                    probation_hourly_rate = VALUES(probation_hourly_rate),
                    official_hourly_rate = VALUES(official_hourly_rate),
                    probation_boarding_rate = VALUES(probation_boarding_rate),
                    official_boarding_rate = VALUES(official_boarding_rate),
                    probation_end_date = VALUES(probation_end_date),
                    salary_by_slots = VALUES(salary_by_slots),
                    boarding_pay = VALUES(boarding_pay),
                    efficiency_bonus = VALUES(efficiency_bonus),
                    travel_allowance = VALUES(travel_allowance),
                    base_salary = 0,
                    daily_salary_rate = 0,
                    salary_by_days = 0,
                    ot_pay = 0,
                    lunch_allowance = 0,
                    total_days_x = 0,
                    total_income = VALUES(total_income),
                    net_salary = VALUES(net_salary),
                    note = VALUES(note),
                    director_review = VALUES(director_review)";

                $stmt = $this->db->prepare($saveSql);
                $stmt->execute([
                    ':employee_id' => $employeeId,
                    ':month' => $month,
                    ':year' => $year,
                    ':total_slots' => $totalSlots,
                    ':probation_slots' => $slotBreakdown['probation_slots'],
                    ':official_slots' => $slotBreakdown['official_slots'],
                    ':morning_slots' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['morning_slots'] : null,
                    ':evening_slots' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['evening_slots'] : null,
                    ':total_boarding_days' => $boardingDays,
                    ':probation_boarding_days' => $slotBreakdown['probation_boarding_days'],
                    ':official_boarding_days' => $slotBreakdown['official_boarding_days'],
                    ':hourly_rate' => $slotBreakdown['effective_hourly_rate'],
                    ':morning_rate' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['morning_rate'] : 0,
                    ':evening_rate' => $slotBreakdown['has_diff_rates'] ? $slotBreakdown['evening_rate'] : 0,
                    ':boarding_rate' => $slotBreakdown['effective_boarding_rate'],
                    ':boarding_base_salary' => $slotBreakdown['boarding_base_salary'],
                    ':boarding_std_days' => $slotBreakdown['boarding_std_days'],
                    ':probation_hourly_rate' => $slotBreakdown['probation_hourly_rate'],
                    ':official_hourly_rate' => $slotBreakdown['official_hourly_rate'],
                    ':probation_boarding_rate' => $slotBreakdown['probation_boarding_rate'],
                    ':official_boarding_rate' => $slotBreakdown['official_boarding_rate'],
                    ':probation_end_date' => $slotBreakdown['probation_end_date'],
                    ':salary_by_slots' => $salaryBySlots,
                    ':boarding_pay' => $boardPay,
                    ':attendance_allowance' => $attAllowance,
                    ':efficiency_bonus' => $effBonus,
                    ':travel_allowance' => $travelAllowance,
                    ':bonus' => $bonus,
                    ':total_income' => $totalIncome,
                    ':deductions' => $deductions,
                    ':net_salary' => $netSalary,
                    ':note' => $note,
                    ':director_review' => $directorReview
                ]);
            } else {
                // TÍNH LƯƠNG CỨNG (Hỗ trợ tự động tách 2 bảng lương Thử việc / Chính thức & kiêm lương giờ 90p/ca)
                $attRows = $this->db->prepare("
                    SELECT work_date, work_symbol, salary_symbol, is_overtime, ot_hours, ot_salary_hours, late_minutes,
                           total_minutes, total_slots, actual_slots
                    FROM daily_attendance
                    WHERE employee_id = :emp_id AND work_date BETWEEN :start AND :end
                ");
                $attRows->execute([':emp_id' => $employeeId, ':start' => $startDate, ':end' => $endDate]);
                $list = $attRows->fetchAll();

                $isOnlineOrExempt = ($emp['employee_code'] === 'NV001')
                                 || ((int)$emp['id'] === 25)
                                 || (stripos($emp['full_name'] ?? '', 'Kiều Trân') !== false)
                                 || (stripos($emp['position'] ?? '', 'online') !== false)
                                 || (stripos($emp['notes'] ?? '', 'online') !== false)
                                 || (stripos($emp['notes'] ?? '', 'khoán') !== false)
                                 || (stripos($emp['notes'] ?? '', 'không chấm') !== false);
                $isDual = !empty($emp['has_hourly_work']);

                $empStdDays = WorkDaysHelper::calculateForEmployee($emp, $month, $year, $branchStdDays);
                if ($empStdDays <= 0) $empStdDays = 26.0;

                $fixedBd = Payroll::calculateFixedWorkSplit($list, $emp, $config, $month, $year, $empStdDays, $isOnlineOrExempt, true);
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

                if ($fixedBd['has_probation_split']) {
                    $splitNote = $fixedBd['split_note'];
                    if (empty($note) || stripos($note, '[2 bảng lương]') !== false || stripos($note, 'thử việc') !== false) {
                        $note = $splitNote;
                    }
                    if (empty($directorReview) || stripos($directorReview, '[2 bảng lương]') !== false || stripos($directorReview, 'thử việc') !== false) {
                        $directorReview = $splitNote;
                    }
                }

                $totalSlots = 0.0;
                $hourlyRate = 0.0;
                $salaryBySlots = 0.0;

                // Nếu nhân sự vừa Lương cứng vừa Lương giờ (has_hourly_work = 1): tổng hợp thêm số ca giờ (90p/ca)
                if ($isDual) {
                    foreach ($list as $a) {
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
                    $savedRate = $preferProfileRates ? 0.0 : (float)($prevPayroll['hourly_rate'] ?? 0);
                    $hourlyRate = $savedRate > 0 ? $savedRate : ((float)($emp['hourly_rate'] ?? 0) > 0 ? (float)$emp['hourly_rate'] : 150000.0);
                    $salaryBySlots = round($totalSlots * $hourlyRate);
                }

                $travelAllowance = (float)($emp['travel_allowance'] ?? 0);
                $boardPay = (float)($emp['boarding_allowance'] ?? 0);
                $substitutePay = ($month === 11 && $substituteDays > 0) ? round($substituteDays * $dailySalaryRate) : 0.0;

                $totalIncome = $salaryByDays + $substitutePay + $salaryBySlots + $otPay + $boardPay + $attAllowance + $effBonus + $lunchPay + $travelAllowance + $bonus + $uniformFee + $customSums['add'];
                $netSalary = max(0, $totalIncome - $deductions - $customSums['deduct']);

                $saveSql = "INSERT INTO monthly_payroll (
                    employee_id, month, year, total_days_x, probation_days_x, official_days_x, substitute_days, total_ot_hours, ot_count, probation_ot_count, official_ot_count,
                    total_slots, total_boarding_days, late_count, total_late_minutes,
                    standard_work_days, base_salary, probation_salary, official_salary, probation_end_date, hourly_rate, salary_by_days, substitute_pay, daily_salary_rate, salary_by_slots, ot_pay, boarding_pay,
                    attendance_allowance, efficiency_bonus, lunch_allowance, travel_allowance, bonus, total_income, deductions, uniform_fee, net_salary, note, director_review
                ) VALUES (
                    :employee_id, :month, :year, :total_days_x, :probation_days_x, :official_days_x, :substitute_days, :total_ot_hours, :ot_count, :probation_ot_count, :official_ot_count,
                    :total_slots, 0, :late_count, :total_late_minutes,
                    :standard_work_days, :base_salary, :probation_salary, :official_salary, :probation_end_date, :hourly_rate, :salary_by_days, :substitute_pay, :daily_salary_rate, :salary_by_slots, :ot_pay, :boarding_pay,
                    :attendance_allowance, :efficiency_bonus, :lunch_allowance, :travel_allowance, :bonus, :total_income, :deductions, :uniform_fee, :net_salary, :note, :director_review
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
                    base_salary = VALUES(base_salary),
                    probation_salary = VALUES(probation_salary),
                    official_salary = VALUES(official_salary),
                    probation_end_date = VALUES(probation_end_date),
                    hourly_rate = VALUES(hourly_rate),
                    late_count = VALUES(late_count),
                    total_late_minutes = VALUES(total_late_minutes),
                    standard_work_days = VALUES(standard_work_days),
                    daily_salary_rate = VALUES(daily_salary_rate),
                    salary_by_days = VALUES(salary_by_days),
                    substitute_pay = VALUES(substitute_pay),
                    salary_by_slots = VALUES(salary_by_slots),
                    ot_pay = VALUES(ot_pay),
                    boarding_pay = VALUES(boarding_pay),
                    efficiency_bonus = VALUES(efficiency_bonus),
                    lunch_allowance = VALUES(lunch_allowance),
                    travel_allowance = VALUES(travel_allowance),
                    total_income = VALUES(total_income),
                    net_salary = VALUES(net_salary),
                    note = VALUES(note),
                    director_review = VALUES(director_review)";

                $stmt = $this->db->prepare($saveSql);
                $stmt->execute([
                    ':employee_id' => $employeeId,
                    ':month' => $month,
                    ':year' => $year,
                    ':total_days_x' => $totalDaysX,
                    ':probation_days_x' => $fixedBd['probation_days_x'],
                    ':official_days_x' => $fixedBd['official_days_x'],
                    ':substitute_days' => $substituteDays,
                    ':total_ot_hours' => $totalOtHours,
                    ':ot_count' => $otCount,
                    ':probation_ot_count' => $fixedBd['probation_ot_count'],
                    ':official_ot_count' => $fixedBd['official_ot_count'],
                    ':total_slots' => $totalSlots,
                    ':late_count' => $lateCount,
                    ':total_late_minutes' => $totalLateMinutes,
                    ':standard_work_days' => $empStdDays,
                    ':base_salary' => $baseSalary,
                    ':probation_salary' => $fixedBd['probation_salary'],
                    ':official_salary' => $fixedBd['official_salary'],
                    ':probation_end_date' => $fixedBd['probation_end_date'],
                    ':hourly_rate' => $hourlyRate,
                    ':salary_by_days' => $salaryByDays,
                    ':substitute_pay' => $substitutePay,
                    ':daily_salary_rate' => $dailySalaryRate,
                    ':salary_by_slots' => $salaryBySlots,
                    ':ot_pay' => $otPay,
                    ':boarding_pay' => $boardPay,
                    ':attendance_allowance' => $attAllowance,
                    ':efficiency_bonus' => $effBonus,
                    ':lunch_allowance' => $lunchPay,
                    ':travel_allowance' => $travelAllowance,
                    ':bonus' => $bonus,
                    ':total_income' => $totalIncome,
                    ':deductions' => $deductions,
                    ':uniform_fee' => $uniformFee,
                    ':net_salary' => $netSalary,
                    ':note' => $note,
                    ':director_review' => $directorReview
                ]);
            }
        } catch (Throwable $e) {
            error_log("Error in syncMonthlyPayroll: " . $e->getMessage());
        }
    }

    /**
     * Xóa sạch chấm công của 1 nhân sự trong 1 ngày (khi chấm nhầm hoặc không phát sinh công ngày đó)
     * - Hỗ trợ tách chế độ cho nhân sự kiêm nhiệm (FIXED + HOURLY) để không xóa nhầm phần kia
     * - Tự động đồng bộ lại bảng lương tháng ngay sau khi xóa
     */
    public function deleteDailyRecord(int $employeeId, string $workDate, string $mode = 'ALL'): array {
        $workDate = trim($workDate);
        if ($employeeId <= 0 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $workDate)) {
            throw new Exception('Thông tin ngày cần xóa chấm công không hợp lệ');
        }

        $empModel = new Employee();
        $emp = $empModel->getById($employeeId);
        if (!$emp) {
            throw new Exception("Không tìm thấy hồ sơ giáo viên ID $employeeId");
        }

        // Chặn chỉnh sửa chấm công nếu kỳ lương tháng đó đã được khóa sổ
        if (preg_match('/^(\d{4})-(\d{2})-\d{2}$/', $workDate, $dm)) {
            $this->assertAttendancePeriodUnlocked((int)$emp['branch_id'], (int)$dm[2], (int)$dm[1]);
        }

        $stmt = $this->db->prepare("SELECT * FROM daily_attendance WHERE employee_id = :eid AND work_date = :d LIMIT 1");
        $stmt->execute([':eid' => $employeeId, ':d' => $workDate]);
        $existing = $stmt->fetch();

        $deleted = false;
        if ($existing) {
            $isDual = (($emp['salary_type'] ?? 'FIXED') === 'FIXED' && !empty($emp['has_hourly_work']));
            $modeUpper = strtoupper(trim($mode));

            $hasHourlyData = ((float)($existing['slots_count'] ?? 0) > 0)
                || ((int)($existing['has_boarding'] ?? 0) === 1)
                || ((float)($existing['boarding_unit'] ?? 0) > 0);
            $sym = strtoupper(trim((string)($existing['work_symbol'] ?? '')));
            $hasFixedData = ($sym !== '' && $sym !== '-' && !preg_match('/^\d+(\.\d+)?\s*(CA|S|C|T)/i', $sym))
                || ((int)($existing['is_overtime'] ?? 0) === 1)
                || ((float)($existing['ot_hours'] ?? 0) > 0);

            if ($isDual && $modeUpper === 'FIXED' && $hasHourlyData) {
                $upd = $this->db->prepare("
                    UPDATE daily_attendance
                    SET work_symbol = '-', time_in = NULL, time_out = NULL,
                        is_overtime = 0, ot_hours = 0, late_minutes = 0
                    WHERE id = :id
                ");
                $upd->execute([':id' => $existing['id']]);
                $deleted = true;
            } elseif ($isDual && $modeUpper === 'HOURLY' && $hasFixedData) {
                $upd = $this->db->prepare("
                    UPDATE daily_attendance
                    SET slots_count = 0, has_boarding = 0, boarding_unit = 0,
                        morning_in = NULL, morning_out = NULL,
                        afternoon_in = NULL, afternoon_out = NULL,
                        evening_in = NULL, evening_out = NULL
                    WHERE id = :id
                ");
                $upd->execute([':id' => $existing['id']]);
                $deleted = true;
            } else {
                $del = $this->db->prepare("DELETE FROM daily_attendance WHERE id = :id");
                $del->execute([':id' => $existing['id']]);
                $deleted = true;
            }
        }

        // Đồng bộ lại bảng lương tháng ngay sau khi xóa công
        $month = (int)date('n', strtotime($workDate));
        $year  = (int)date('Y', strtotime($workDate));
        $this->syncMonthlyPayroll($employeeId, $month, $year);

        return [
            'employee_id' => $employeeId,
            'work_date'   => $workDate,
            'deleted'     => $deleted,
        ];
    }

    private function assertAttendancePeriodUnlocked(int $branchId, int $month, int $year): void {
        try {
            $stmt = $this->db->prepare("
                SELECT is_locked, locked_by
                FROM payroll_period_locks
                WHERE branch_id = :bid AND month = :m AND year = :y
                LIMIT 1
            ");
            $stmt->execute([':bid' => $branchId, ':m' => $month, ':y' => $year]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && (int)$row['is_locked'] === 1) {
                $by = !empty($row['locked_by']) ? " (khóa bởi {$row['locked_by']})" : '';
                throw new Exception("Kỳ lương Tháng {$month}/{$year} đã được KHÓA SỔ{$by}. Vui lòng mở khóa ở trang Bảng Lương trước khi sửa chấm công.");
            }
        } catch (PDOException $e) {
            // Bảng payroll_period_locks chưa tạo -> kỳ đang mở
        }
    }
}
