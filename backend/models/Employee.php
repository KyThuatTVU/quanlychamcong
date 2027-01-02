<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/work_days.php';

class Employee {
    private PDO $db;

    public function __construct() {
        $this->db = Database::getConnection();
        $this->ensureSchema();
    }

    /**
     * Tự động bổ sung các trường cấu hình đãi ngộ mới nếu CSDL chưa có
     */
    private function ensureSchema(): void {
        static $checked = false;
        if ($checked) return;
        $checked = true;

        try {
            $cols = $this->db->query("SHOW COLUMNS FROM employees")->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array('standard_work_days', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN standard_work_days DECIMAL(4,1) DEFAULT 26.0 COMMENT 'Ngày công chuẩn riêng' AFTER standard_hours");
            }
            if (!in_array('std_days_mode', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN std_days_mode VARCHAR(30) DEFAULT 'AUTO_OFF_SUN' COMMENT 'Chế độ tính ngày chuẩn: AUTO_OFF_SUN, AUTO_OFF_SAT_SUN, AUTO_HALF_SAT, FIXED' AFTER standard_work_days");
                // Tự động phân loại chế độ phù hợp cho hồ sơ cũ 1 lần duy nhất
                $this->db->exec("
                    UPDATE employees SET std_days_mode = CASE
                        WHEN LOWER(COALESCE(work_schedule, '')) LIKE '%thứ 6%'
                          OR LOWER(COALESCE(work_schedule, '')) LIKE '%t6%'
                          OR LOWER(COALESCE(notes, '')) LIKE '%thứ 2 đến thứ 6%'
                          OR (standard_work_days >= 20.0 AND standard_work_days <= 23.0)
                            THEN 'AUTO_OFF_SAT_SUN'
                        WHEN standard_work_days > 0 AND (standard_work_days < 20.0 OR standard_work_days > 28.0)
                            THEN 'FIXED'
                        ELSE 'AUTO_OFF_SUN'
                    END
                ");
            }
            if (!in_array('travel_allowance', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN travel_allowance DECIMAL(12,2) DEFAULT 0 COMMENT 'Thưởng đi lại / Phụ cấp xăng xe' AFTER boarding_allowance");
            }
            if (!in_array('has_lunch_allowance', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN has_lunch_allowance TINYINT(1) DEFAULT 1 COMMENT '1 = Nhận cơm 25k/ngày, 0 = Không nhận' AFTER travel_allowance");
            }
            if (!in_array('probation_salary', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN probation_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương thử việc' AFTER base_salary");
            }
            if (!in_array('official_salary', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN official_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chính thức' AFTER probation_salary");
            }
            if (!in_array('efficiency_bonus', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN efficiency_bonus DECIMAL(12,2) DEFAULT 0 COMMENT 'Thưởng hiệu quả công việc' AFTER attendance_allowance");
            }
            if (!in_array('probation_hourly_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN probation_hourly_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca thử việc' AFTER official_salary");
            }
            if (!in_array('official_hourly_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN official_hourly_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chính thức' AFTER probation_hourly_rate");
            }
            if (!in_array('probation_boarding_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN probation_boarding_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú thử việc' AFTER boarding_allowance");
            }
            if (!in_array('official_boarding_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN official_boarding_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá bán trú chính thức' AFTER probation_boarding_rate");
            }
            if (!in_array('probation_end_date', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN probation_end_date DATE NULL COMMENT 'Ngày kết thúc thử việc (chính thức từ ngày hôm sau)' AFTER start_date");
            }
            if (!in_array('has_hourly_work', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN has_hourly_work TINYINT(1) DEFAULT 0 COMMENT '1 = Vừa làm lương cứng vừa làm lương theo giờ (90p/ca)' AFTER salary_type");
                // Tự động cấu hình cho Nguyễn Huỳnh Kỹ Thuật (NV001): vừa lương cứng vừa lương giờ (1 ca 90p = 150.000đ, khung 17:30 - 19:00)
                $this->db->exec("
                    UPDATE employees
                    SET has_hourly_work = 1,
                        hourly_rate = CASE WHEN COALESCE(hourly_rate, 0) > 0 THEN hourly_rate ELSE 150000.00 END,
                        official_hourly_rate = CASE WHEN COALESCE(official_hourly_rate, 0) > 0 THEN official_hourly_rate ELSE 150000.00 END,
                        overtime_rate = 150000.00,
                        time_frame = COALESCE(NULLIF(time_frame, ''), '17:30 - 19:00 (1 ca 90p)'),
                        default_time_in = COALESCE(default_time_in, '17:30:00'),
                        default_time_out = COALESCE(default_time_out, '19:00:00')
                    WHERE id = 24
                       OR employee_code = 'NV001'
                       OR LOWER(full_name) LIKE '%nguyễn huỳnh kỹ thuật%'
                ");
            }
            if (!in_array('has_extended_shifts', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN has_extended_shifts TINYINT(1) DEFAULT 0 COMMENT '1 = Mở rộng ca (Làm thêm bán trú & luân chuyển ca Sáng/Chiều/Tối)' AFTER has_hourly_work");
            }
            if (!in_array('boarding_base_salary', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN boarding_base_salary DECIMAL(12,2) DEFAULT 0 COMMENT 'Lương chuẩn Bán trú theo tháng (tự chia ngày công chuẩn từng tháng)' AFTER boarding_allowance");
            }
            if (!in_array('morning_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN morning_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca sáng riêng khi luân chuyển ca (0 = dùng đơn giá mặc định)' AFTER hourly_rate");
            }
            if (!in_array('evening_rate', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN evening_rate DECIMAL(12,2) DEFAULT 0 COMMENT 'Đơn giá ca chiều/tối riêng khi luân chuyển ca (0 = dùng đơn giá mặc định)' AFTER morning_rate");
            }
            if (!in_array('bank_name', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN bank_name VARCHAR(100) NULL COMMENT 'Mã/Tên ngân hàng nhận lương (VietQR)' AFTER phone");
            }
            if (!in_array('bank_account', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN bank_account VARCHAR(50) NULL COMMENT 'Số tài khoản ngân hàng nhận lương' AFTER bank_name");
            }
            if (!in_array('bank_owner', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN bank_owner VARCHAR(120) NULL COMMENT 'Tên chủ tài khoản ngân hàng' AFTER bank_account");
            }
            if (!in_array('bank_qr_image', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN bank_qr_image MEDIUMTEXT NULL COMMENT 'Ảnh mã QR ngân hàng của nhân viên (Data URI hoặc đường dẫn)' AFTER bank_owner");
            } else {
                // Tự động nâng cấp từ VARCHAR(255) -> MEDIUMTEXT để lưu trực tiếp ảnh QR đã cắt gọn vào CSDL (không bao giờ lỗi mất file trên shared host)
                try {
                    $colInfo = $this->db->query("SHOW COLUMNS FROM employees LIKE 'bank_qr_image'")->fetch(PDO::FETCH_ASSOC);
                    $colType = strtolower((string)($colInfo['Type'] ?? ''));
                    if ($colType !== '' && str_contains($colType, 'varchar')) {
                        $this->db->exec("ALTER TABLE employees MODIFY COLUMN bank_qr_image MEDIUMTEXT NULL COMMENT 'Ảnh mã QR ngân hàng của nhân viên (Data URI hoặc đường dẫn)'");
                    }
                } catch (Throwable $e) {}
            }
            if (!in_array('birth_date', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN birth_date DATE NULL COMMENT 'Ngày tháng năm sinh' AFTER full_name");
            }
            if (!in_array('gender', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN gender VARCHAR(20) NULL COMMENT 'Giới tính' AFTER birth_date");
            }
            if (!in_array('cccd_number', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN cccd_number VARCHAR(30) NULL COMMENT 'Số CCCD' AFTER gender");
            }
            if (!in_array('personal_email', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN personal_email VARCHAR(150) NULL COMMENT 'Email cá nhân' AFTER phone");
            }
            if (!in_array('department', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN department VARCHAR(100) NULL COMMENT 'Bộ phận công tác' AFTER position");
            }
            if (!in_array('hr_profile', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN hr_profile LONGTEXT NULL COMMENT 'JSON thông tin hồ sơ nhân sự mở rộng (Nhóm 1-6)' AFTER notes");
            }
            if (!in_array('hr_documents', $cols)) {
                $this->db->exec("ALTER TABLE employees ADD COLUMN hr_documents LONGTEXT NULL COMMENT 'JSON danh sách tệp hồ sơ đính kèm (Nhóm 7)' AFTER hr_profile");
            }

            // Đồng bộ thông số thử việc -> chính thức cho Cô Vui (vào làm 21/10/2026, thử việc đến hết 21/11/2026, chính thức từ 22/11/2026: 150k/ca, 350k/bán trú)
            $this->db->exec("
                UPDATE employees
                SET start_date = COALESCE(start_date, '2026-10-21'),
                    probation_end_date = COALESCE(probation_end_date, '2026-11-21'),
                    probation_hourly_rate = CASE WHEN COALESCE(probation_hourly_rate, 0) > 0 THEN probation_hourly_rate ELSE 120000.00 END,
                    official_hourly_rate = CASE WHEN COALESCE(official_hourly_rate, 0) > 0 THEN official_hourly_rate ELSE 150000.00 END,
                    probation_boarding_rate = CASE WHEN COALESCE(probation_boarding_rate, 0) > 0 THEN probation_boarding_rate ELSE 270000.00 END,
                    official_boarding_rate = CASE WHEN COALESCE(official_boarding_rate, 0) > 0 THEN official_boarding_rate ELSE 350000.00 END,
                    boarding_allowance = CASE WHEN COALESCE(boarding_allowance, 0) > 0 THEN boarding_allowance ELSE 270000.00 END
                WHERE (id = 22 OR (branch_id = 2 AND employee_code = 'GV007') OR LOWER(full_name) LIKE '%bùi thị vui%')
                  AND (probation_end_date IS NULL OR COALESCE(official_boarding_rate, 0) = 0 OR COALESCE(probation_boarding_rate, 0) = 0)
            ");

            // Đồng bộ thông số thử việc -> chính thức cho Cô Kim Hương (vào làm 19/10/2026, thử việc 1/11-19/11: 100k/ca, chính thức từ 20/11: 120k/ca)
            // Chỉ cập nhật khi hồ sơ chưa có start_date & probation_end_date để không bao giờ ghi đè chỉnh sửa tay của quản lý
            $this->db->exec("
                UPDATE employees
                SET start_date = '2026-10-19',
                    probation_end_date = '2026-11-19',
                    probation_hourly_rate = CASE WHEN COALESCE(probation_hourly_rate, 0) > 0 THEN probation_hourly_rate ELSE 100000.00 END,
                    official_hourly_rate = CASE WHEN COALESCE(official_hourly_rate, 0) > 0 THEN official_hourly_rate ELSE 120000.00 END
                WHERE (id = 15 OR employee_code = 'GV014_GIO' OR LOWER(full_name) LIKE '%kim hương%')
                  AND start_date IS NULL
                  AND probation_end_date IS NULL
            ");
        } catch (Throwable $e) {
            // Bỏ qua lỗi nếu đã tồn tại
        }
    }

    /**
     * Tự động tính ngày kết thúc thử việc (+1 tháng từ ngày vào làm, VD: 25/12 -> 25/01)
     * Nếu quản lý chọn tay probation_end_date thì ưu tiên giá trị chọn tay; ngược lại tự suy ra từ start_date
     */
    private function resolveAutoProbationEndDate(array $data): ?string {
        $explicit = trim((string)($data['probation_end_date'] ?? ''));
        if ($explicit !== '') {
            return $explicit;
        }
        $startDate = trim((string)($data['start_date'] ?? ''));
        if ($startDate === '') {
            return null;
        }
        return WorkDaysHelper::addOneMonth($startDate);
    }

    /**
     * Đồng bộ hồ sơ lương định mức cho 8 giáo viên Càng Long từ dữ liệu mẫu Tháng 9
     * QUY TẮC CỐ ĐỊNH & PHÁT SINH:
     * - Dữ liệu cố định theo hợp đồng: Mã GV, Họ tên, Chức vụ, Lương cơ bản, Ngày chuẩn, Lương/ngày, Thưởng đi lại, Chế độ cơm.
     * - Chuyên cần (attendance_allowance): Là dữ liệu PHÁT SINH cuối tháng do Giám đốc đánh giá và cho trên bảng lương,
     *   KHÔNG lưu số tiền cứng vào hồ sơ nhân viên (đặt = 0).
     */
    public function syncSeptemberSampleProfiles(): void {
        static $synced = false;
        if ($synced) return;
        $synced = true;

        $samples = [
            'GV002' => [
                'full_name' => 'NGUYỄN THỊ THÙY LINH',
                'position' => 'Giáo viên bán trú',
                'base_salary' => 3200000,
                'standard_work_days' => 21.0,
                'attendance_allowance' => 0, // Phát sinh cuối tháng
                'travel_allowance' => 200000,
                'has_lunch_allowance' => 0,
                'notes' => 'Cô cần học thêm chuyên môn luyện chữ đẹp để dạy bé TTH'
            ],
            'GV001' => [
                'full_name' => 'NGUYỄN THỊ KHÁNH VY',
                'position' => 'GV Bán Trú & Ca Tối',
                'base_salary' => 5175000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 0,
                'has_lunch_allowance' => 1,
                'notes' => 'Hoàn thành xuất sắc nhiệm vụ giảng dạy'
            ],
            'GV003' => [
                'full_name' => 'NGUYỄN THỊ NGỌC TRÂM',
                'position' => 'Giáo viên Bán Trú',
                'base_salary' => 6800000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 150000,
                'has_lunch_allowance' => 0,
                'notes' => 'Nhiệt tình, chu đáo với học sinh'
            ],
            'GV004' => [
                'full_name' => 'TRẦN THỊ NHƯ Ý',
                'position' => 'GV Bán Trú & Ca Tối',
                'base_salary' => 7200000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 200000,
                'has_lunch_allowance' => 1,
                'notes' => 'Tích cực hỗ trợ dạy kèm ca tối'
            ],
            'GV005' => [
                'full_name' => 'NGUYỄN HUYỀN PHƯƠNG TUYỀN',
                'position' => 'Giáo viên Bán Trú',
                'base_salary' => 7500000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 200000,
                'has_lunch_allowance' => 1,
                'notes' => 'Tận tâm, có chuyên môn tốt'
            ],
            'GV006' => [
                'full_name' => 'TÔ THỊ CẨM TÚ',
                'position' => 'Giáo viên Bán Trú',
                'base_salary' => 7500000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 200000,
                'has_lunch_allowance' => 1,
                'notes' => 'Quản lý lớp bán trú nền nếp'
            ],
            'GV007' => [
                'full_name' => 'NGUYỄN TƯỜNG VI',
                'position' => 'Giáo viên Bán Trú',
                'base_salary' => 7000000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 150000,
                'has_lunch_allowance' => 1,
                'notes' => 'Chăm sóc và dạy bé tiến bộ'
            ],
            'GV008' => [
                'full_name' => 'HỒ THỊ ANH THƯ',
                'position' => 'Giáo viên Bán Trú',
                'base_salary' => 6800000,
                'standard_work_days' => 26.0,
                'attendance_allowance' => 0,
                'travel_allowance' => 150000,
                'has_lunch_allowance' => 1,
                'notes' => 'Dạy thứ 2 đến thứ 6 tốt'
            ]
        ];

        try {
            $upd = $this->db->prepare("
                UPDATE employees SET
                    position = :pos,
                    base_salary = :sal,
                    standard_work_days = :std_days,
                    attendance_allowance = 0,
                    travel_allowance = :travel,
                    has_lunch_allowance = :lunch,
                    notes = :notes
                WHERE branch_id = 1 AND employee_code = :code AND salary_type = 'FIXED'
            ");

            foreach ($samples as $code => $d) {
                $upd->execute([
                    ':pos' => $d['position'],
                    ':sal' => $d['base_salary'],
                    ':std_days' => $d['standard_work_days'],
                    ':travel' => $d['travel_allowance'],
                    ':lunch' => $d['has_lunch_allowance'],
                    ':notes' => $d['notes'],
                    ':code' => $code
                ]);
            }

            // Sync Chi nhánh Tân Nhựt (branch_id = 2) theo phân loại hồ sơ:
            // - Cô Hiền, Cô My: Lương Cố Định (FIXED)
            // - Cô Vi, Cô Loan, Cô Hồng, Cô Nhi: Giáo viên dạy ca tối / theo giờ (HOURLY)
            $tanNhutSamples = [
                ['pattern' => '%Hiền%', 'code' => 'GV001', 'name' => 'CÔ HIỀN', 'pos' => 'Giáo viên bán trú & Ca tối', 'type' => 'FIXED',  'sal' => 6000000, 'rate' => 120000, 'ot_rate' => 100000, 'std' => 26.0, 'travel' => 200000, 'lunch' => 1, 'att' => 1000000],
                ['pattern' => '%My%',   'code' => 'GV002', 'name' => 'CÔ MY',   'pos' => 'Giáo viên bán trú',           'type' => 'FIXED',  'sal' => 7000000, 'rate' => 0,      'ot_rate' => 120000, 'std' => 26.0, 'travel' => 500000, 'lunch' => 1],
                ['pattern' => '%Vi%',   'code' => 'GV003', 'name' => 'CÔ VI',   'pos' => 'Giáo viên ca tối',            'type' => 'HOURLY', 'sal' => 1560000, 'rate' => 120000, 'ot_rate' => 120000, 'std' => 13.0, 'travel' => 100000, 'lunch' => 0],
                ['pattern' => '%Loan%', 'code' => 'GV004', 'name' => 'CÔ LOAN', 'pos' => 'Giáo viên ca tối',            'type' => 'HOURLY', 'sal' => 1560000, 'rate' => 120000, 'ot_rate' => 120000, 'std' => 13.0, 'travel' => 100000, 'lunch' => 0],
                ['pattern' => '%Hồng%', 'code' => 'GV005', 'name' => 'CÔ HỒNG', 'pos' => 'Giáo viên ca tối',            'type' => 'HOURLY', 'sal' => 3120000, 'rate' => 120000, 'ot_rate' => 120000, 'std' => 13.0, 'travel' => 150000, 'lunch' => 0],
                ['pattern' => '%Nhi%',  'code' => 'GV006', 'name' => 'CÔ NHI',  'pos' => 'Giáo viên ca chiều - tối',    'type' => 'HOURLY', 'sal' => 3900000, 'rate' => 150000, 'ot_rate' => 120000, 'std' => 26.0, 'travel' => 200000, 'lunch' => 0],
            ];

            foreach ($tanNhutSamples as $t) {
                $stmt = $this->db->prepare("SELECT id FROM employees WHERE branch_id = 2 AND full_name LIKE :pat LIMIT 1");
                $stmt->execute([':pat' => $t['pattern']]);
                $empId = $stmt->fetchColumn();

                if ($empId) {
                    $updTN = $this->db->prepare("
                        UPDATE employees SET
                            employee_code = :code,
                            full_name = :name,
                            position = :pos,
                            salary_type = :type,
                            base_salary = :sal,
                            hourly_rate = :rate,
                            overtime_rate = :ot_rate,
                            standard_work_days = :std,
                            attendance_allowance = :att,
                            travel_allowance = :travel,
                            has_lunch_allowance = :lunch
                        WHERE id = :id
                    ");
                    $updTN->execute([
                        ':code' => $t['code'],
                        ':name' => $t['name'],
                        ':pos' => $t['pos'],
                        ':type' => $t['type'],
                        ':sal' => $t['sal'],
                        ':rate' => $t['rate'],
                        ':ot_rate' => $t['ot_rate'] ?? 120000,
                        ':std' => $t['std'],
                        ':att' => $t['att'] ?? 0,
                        ':travel' => $t['travel'],
                        ':lunch' => $t['lunch'],
                        ':id' => $empId
                    ]);
                }
            }
        } catch (Throwable $e) {}
    }

    public function getList(int $branchId = 0, string $salaryType = '', string $status = 'ACTIVE', int $month = 0, int $year = 0): array {
        $sql = "SELECT e.*, b.name as branch_name, b.code as branch_code,
                       u.id as user_id, u.username as user_username, u.email as user_email,
                       u.role as user_role, u.status as user_status,
                       (CASE WHEN u.id IS NOT NULL THEN 1 ELSE 0 END) as has_account
                FROM employees e
                JOIN branches b ON e.branch_id = b.id
                LEFT JOIN users u ON (u.employee_id = e.id OR (u.username = e.employee_code AND u.branch_id = e.branch_id))
                WHERE 1=1";
        $params = [];

        if ($branchId > 0) {
            $sql .= " AND e.branch_id = :branch_id";
            $params[':branch_id'] = $branchId;
        }
        if (!empty($salaryType)) {
            $sql .= " AND e.salary_type = :salary_type";
            $params[':salary_type'] = $salaryType;
        }

        if ($status === 'ALL') {
            // Lấy tất cả, không lọc status
        } elseif ($month > 0 && $year > 0) {
            // LỌC THÔNG MINH THEO KỲ:
            $startDate = sprintf('%04d-%02d-01', $year, $month);
            $daysInM = (int)date('t', strtotime($startDate));
            $endDate = sprintf('%04d-%02d-%02d', $year, $month, $daysInM);
            $endDateTime = sprintf('%04d-%02d-%02d 23:59:59', $year, $month, $daysInM);

            $sql .= " AND (
                (
                    e.status = 'ACTIVE'
                    AND (e.created_at IS NULL OR e.created_at <= :p_end_time)
                    AND (e.start_date IS NULL OR e.start_date <= :p_end1)
                    AND (e.resigned_date IS NULL OR e.resigned_date >= :p_start1)
                )
                OR (
                    e.status = 'RESIGNED'
                    AND e.resigned_date IS NOT NULL
                    AND e.resigned_date >= :p_start2
                    AND (e.start_date IS NULL OR e.start_date <= :p_end2)
                )
                OR EXISTS (
                    SELECT 1 FROM daily_attendance a 
                    WHERE a.employee_id = e.id 
                      AND a.work_date BETWEEN :p_start3 AND :p_end3
                      AND (a.work_symbol NOT IN ('-', '', '0') OR a.total_slots > 0 OR a.has_boarding > 0 OR a.time_in IS NOT NULL)
                )
            )
            AND NOT (e.status = 'RESIGNED' AND e.resigned_date IS NOT NULL AND e.resigned_date < :p_start_hard)";

            $params[':p_start1'] = $startDate;
            $params[':p_start2'] = $startDate;
            $params[':p_start3'] = $startDate;
            $params[':p_start_hard'] = $startDate;
            $params[':p_end1'] = $endDate;
            $params[':p_end2'] = $endDate;
            $params[':p_end3'] = $endDate;
            $params[':p_end_time'] = $endDateTime;
        } elseif (!empty($status)) {
            $sql .= " AND e.status = :status";
            $params[':status'] = $status;
        }

        $sql .= " ORDER BY e.branch_id ASC, e.salary_type ASC, LEFT(e.employee_code, 2) ASC, LENGTH(e.employee_code) ASC, e.employee_code ASC";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    public function getById(int $id): ?array {
        $stmt = $this->db->prepare("
            SELECT e.*, b.name as branch_name, b.code as branch_code,
                   u.id as user_id, u.username as user_username, u.email as user_email,
                   u.role as user_role, u.status as user_status,
                   (CASE WHEN u.id IS NOT NULL THEN 1 ELSE 0 END) as has_account
            FROM employees e
            JOIN branches b ON e.branch_id = b.id
            LEFT JOIN users u ON (u.employee_id = e.id OR (u.username = e.employee_code AND u.branch_id = e.branch_id))
            WHERE e.id = :id LIMIT 1
        ");
        $stmt->execute([':id' => $id]);
        $res = $stmt->fetch();
        return $res ?: null;
    }

    /**
    /**
     * Suy luận tiền tố mã nhân sự chuẩn (GV = Giáo viên, NV = Nhân viên / Quản lý)
     */
    public static function inferCodePrefix(string $position = '', string $department = '', string $currentCode = ''): string {
        $cleanCode = strtoupper(trim($currentCode));
        if (preg_match('/^NV\d*/', $cleanCode)) return 'NV';
        if (preg_match('/^GV\d*/', $cleanCode)) return 'GV';

        $haystack = mb_strtolower(trim($position . ' ' . $department), 'UTF-8');
        if ($haystack !== '') {
            $nvKeywords = [
                'nhân viên', 'nhan vien', 'quản lý', 'quan ly', 'kế toán', 'ke toan',
                'hành chính', 'hanh chinh', 'nhân sự', 'nhan su', 'tư vấn', 'tu van',
                'tuyển sinh', 'tuyen sinh', 'chăm sóc', 'cham soc', 'cskh',
                'văn phòng', 'van phong', 'giám đốc', 'giam doc', 'kỹ thuật', 'ky thuat',
                'bảo vệ', 'bao ve', 'tạp vụ', 'tap vu', 'lễ tân', 'le tan'
            ];
            foreach ($nvKeywords as $kw) {
                if (mb_strpos($haystack, $kw) !== false) {
                    return 'NV';
                }
            }
        }
        return 'GV';
    }

    /**
     * Tự động sinh mã nhân sự tiếp theo (GV001..GV999 hoặc NV001..NV999) theo từng cơ sở
     * - Kiểm tra tất cả hồ sơ (kể cả Đang làm, Tạm nghỉ, Đã nghỉ việc, Lương cứng & Lương giờ) của cơ sở
     * - Đảm bảo không bao giờ trùng mã trong cùng cơ sở
     */
    public function generateNextEmployeeCode(int $branchId = 1, string $prefix = 'GV'): array {
        $prefix = strtoupper(preg_replace('/[^A-Za-z]/', '', $prefix) ?: 'GV');
        if (!in_array($prefix, ['GV', 'NV'], true)) {
            $prefix = 'GV';
        }

        // Lấy toàn bộ mã nhân sự hiện có của chi nhánh (mọi trạng thái & hình thức lương)
        $stmt = $this->db->prepare("SELECT employee_code FROM employees WHERE branch_id = :branch_id");
        $stmt->execute([':branch_id' => $branchId]);
        $branchCodesRaw = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];

        $branchExistingSet = [];
        $maxNum = 0;
        $lastMatchedCode = '';
        $pattern = '/^' . preg_quote($prefix, '/') . '0*(\d+)(?:_.*)?$/i';

        foreach ($branchCodesRaw as $code) {
            $clean = strtoupper(trim((string)$code));
            if ($clean === '') continue;
            $branchExistingSet[$clean] = true;

            if (preg_match($pattern, $clean, $m)) {
                $num = (int)$m[1];
                if ($num > $maxNum) {
                    $maxNum = $num;
                    $lastMatchedCode = $clean;
                }
            }
        }

        // Tìm số tiếp theo liên tục chưa tồn tại trong chi nhánh
        $nextNum = $maxNum + 1;
        $candidate = sprintf('%s%03d', $prefix, $nextNum);
        while (isset($branchExistingSet[$candidate])) {
            $nextNum++;
            $candidate = sprintf('%s%03d', $prefix, $nextNum);
        }

        return [
            'next_code' => $candidate,
            'prefix' => $prefix,
            'last_code' => $lastMatchedCode ?: null,
            'branch_total_codes' => count($branchExistingSet),
            'branch_id' => $branchId
        ];
    }

    /**
     * Sắp xếp & chuẩn hóa lại mã nhân sự theo từng cơ sở, tách tiền tố GV / NV
     * - Giữ nguyên thứ tự hồ sơ cũ từ trước đến nay (khóa các mã hợp lệ liên tục từ 001..)
     * - Chỉ đánh lại các mã bị trùng, sai định dạng (VD: _GIO) hoặc nhảy cóc (VD: GV032) nối tiếp vào cuối dãy theo thứ tự ID cũ
     * - Thực hiện cập nhật 2 pha trong transaction để không bao giờ vướng lỗi trùng UNIQUE KEY
     */
    public function reorderEmployeeCodes(int $branchId = 0, bool $dryRun = false): array {
        $branchRows = [];
        if ($branchId > 0) {
            $st = $this->db->prepare("SELECT id, name FROM branches WHERE id = :id");
            $st->execute([':id' => $branchId]);
            $branchRows = $st->fetchAll(PDO::FETCH_ASSOC);
        } else {
            $branchRows = $this->db->query("SELECT id, name FROM branches ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
        }

        $allChanges = [];
        $totalChecked = 0;
        $branchSummaries = [];

        foreach ($branchRows as $br) {
            $bid = (int)$br['id'];
            $bName = (string)$br['name'];

            $empStmt = $this->db->prepare("
                SELECT id, branch_id, employee_code, full_name, position, department, salary_type, status, start_date
                FROM employees
                WHERE branch_id = :branch_id
                ORDER BY id ASC
            ");
            $empStmt->execute([':branch_id' => $bid]);
            $emps = $empStmt->fetchAll(PDO::FETCH_ASSOC);
            $totalChecked += count($emps);

            // Phân nhóm theo tiền tố GV / NV
            $buckets = ['GV' => [], 'NV' => []];
            foreach ($emps as $e) {
                $pref = self::inferCodePrefix(
                    (string)($e['position'] ?? ''),
                    (string)($e['department'] ?? ''),
                    (string)($e['employee_code'] ?? '')
                );
                $buckets[$pref][] = $e;
            }

            $branchChanged = 0;
            $nextAfter = [];

            foreach (['GV', 'NV'] as $pref) {
                $list = $buckets[$pref];
                if (empty($list)) {
                    $nextAfter[$pref] = sprintf('%s%03d', $pref, 1);
                    continue;
                }

                // Lập bản đồ các mã chuẩn (VD: GV001 -> số 1) để nhận diện trùng mã / sai định dạng / nhảy cóc
                $cleanByNum = [];
                $codeFreq = [];
                foreach ($list as $e) {
                    $upper = strtoupper(trim((string)$e['employee_code']));
                    $codeFreq[$upper] = ($codeFreq[$upper] ?? 0) + 1;
                    if (preg_match('/^' . $pref . '0*(\d+)$/i', $upper, $m)) {
                        $num = (int)$m[1];
                        if ($num > 0) {
                            $cleanByNum[$num][] = $e;
                        }
                    }
                }

                // Bước 1: Khóa dãy liên tục hợp lệ từ 001..k (ưu tiên giữ hồ sơ ID nhỏ nhất ở mỗi số)
                $lockedIds = [];
                $n = 1;
                while (isset($cleanByNum[$n])) {
                    $owner = $cleanByNum[$n][0]; // đã sort theo id ASC
                    $ownerId = (int)$owner['id'];
                    $lockedIds[$ownerId] = true;

                    $targetCode = sprintf('%s%03d', $pref, $n);
                    $oldCode = trim((string)$owner['employee_code']);
                    if ($oldCode !== $targetCode) {
                        $allChanges[] = [
                            'id' => $ownerId,
                            'branch_id' => $bid,
                            'branch_name' => $bName,
                            'full_name' => (string)$owner['full_name'],
                            'position' => (string)($owner['position'] ?? ''),
                            'status' => (string)($owner['status'] ?? 'ACTIVE'),
                            'old_code' => $oldCode,
                            'new_code' => $targetCode,
                            'reason' => 'Chuẩn hóa định dạng'
                        ];
                        $branchChanged++;
                    }
                    $n++;
                }

                // Bước 2: Gán nối tiếp cho các hồ sơ còn lại (trùng mã, có hậu tố _GIO, hoặc nhảy cóc) theo đúng thứ tự ID cũ
                foreach ($list as $e) {
                    $eid = (int)$e['id'];
                    if (isset($lockedIds[$eid])) continue;

                    $oldCode = trim((string)$e['employee_code']);
                    $upper = strtoupper($oldCode);
                    $targetCode = sprintf('%s%03d', $pref, $n);
                    $n++;

                    if ($oldCode !== $targetCode) {
                        $reason = 'Chuẩn hóa nối tiếp';
                        if (($codeFreq[$upper] ?? 0) > 1) {
                            $reason = 'Trùng mã số';
                        } elseif (!preg_match('/^' . $pref . '\d{3,}$/i', $upper)) {
                            $reason = 'Sai định dạng mã';
                        } elseif (preg_match('/^' . $pref . '0*(\d+)$/i', $upper, $m) && (int)$m[1] > ($n - 1)) {
                            $reason = 'Nhảy cóc mã số';
                        }

                        $allChanges[] = [
                            'id' => $eid,
                            'branch_id' => $bid,
                            'branch_name' => $bName,
                            'full_name' => (string)$e['full_name'],
                            'position' => (string)($e['position'] ?? ''),
                            'status' => (string)($e['status'] ?? 'ACTIVE'),
                            'old_code' => $oldCode,
                            'new_code' => $targetCode,
                            'reason' => $reason
                        ];
                        $branchChanged++;
                    }
                }

                $nextAfter[$pref] = sprintf('%s%03d', $pref, $n);
            }

            $branchSummaries[] = [
                'branch_id' => $bid,
                'branch_name' => $bName,
                'total_employees' => count($emps),
                'changed_count' => $branchChanged,
                'next_gv' => $nextAfter['GV'] ?? 'GV001',
                'next_nv' => $nextAfter['NV'] ?? 'NV001'
            ];
        }

        if (!$dryRun && !empty($allChanges)) {
            $this->db->beginTransaction();
            try {
                $tmpStmt = $this->db->prepare("UPDATE employees SET employee_code = :tmp WHERE id = :id");
                foreach ($allChanges as $ch) {
                    $tmpStmt->execute([
                        ':tmp' => '__TMP_CODE_' . $ch['id'] . '__',
                        ':id' => $ch['id']
                    ]);
                }

                $finalStmt = $this->db->prepare("UPDATE employees SET employee_code = :code WHERE id = :id");
                foreach ($allChanges as $ch) {
                    $finalStmt->execute([
                        ':code' => $ch['new_code'],
                        ':id' => $ch['id']
                    ]);
                }
                $this->db->commit();
            } catch (Throwable $e) {
                if ($this->db->inTransaction()) {
                    $this->db->rollBack();
                }
                throw $e;
            }
        }

        return [
            'dry_run' => $dryRun,
            'total_checked' => $totalChecked,
            'changed_count' => count($allChanges),
            'branches' => $branchSummaries,
            'changes' => $allChanges
        ];
    }

    public function create(array $data): int {
        $branchId = (int)($data['branch_id'] ?? 1);
        $empCode = strtoupper(trim((string)($data['employee_code'] ?? '')));
        if ($empCode === '') {
            $prefix = !empty($data['code_prefix'])
                ? (string)$data['code_prefix']
                : self::inferCodePrefix((string)($data['position'] ?? ''), (string)($data['department'] ?? ''));
            $gen = $this->generateNextEmployeeCode($branchId, $prefix);
            $empCode = $gen['next_code'];
            $data['employee_code'] = $empCode;
        }

        // Kiểm tra trùng mã trong cùng chi nhánh (mọi hình thức lương) để không bao giờ phát sinh trùng mã
        $dupStmt = $this->db->prepare("
            SELECT id, full_name FROM employees
            WHERE branch_id = :branch_id AND UPPER(employee_code) = UPPER(:code)
            LIMIT 1
        ");
        $dupStmt->execute([
            ':branch_id' => $branchId,
            ':code' => $empCode
        ]);
        if ($dup = $dupStmt->fetch()) {
            throw new Exception("Mã nhân sự \"{$empCode}\" đã tồn tại trong cơ sở này ({$dup['full_name']}). Vui lòng bấm Tạo lại mã hoặc nhập mã khác.");
        }

        $stdDaysMode = isset($data['std_days_mode']) && in_array($data['std_days_mode'], WorkDaysHelper::validModes(), true)
            ? $data['std_days_mode']
            : WorkDaysHelper::inferMode($data);
        $defaultSchedule = $stdDaysMode === WorkDaysHelper::MODE_AUTO_OFF_SAT_SUN
            ? 'Thứ 2 - Thứ 6'
            : ($stdDaysMode === WorkDaysHelper::MODE_AUTO_HALF_SAT ? 'Thứ 2 - Sáng Thứ 7' : 'Thứ 2 - Thứ 7');

        $hrProfileJson = null;
        if (isset($data['hr_profile'])) {
            $hrProfileJson = is_string($data['hr_profile'])
                ? $data['hr_profile']
                : json_encode($data['hr_profile'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }

        $sql = "INSERT INTO employees (
            branch_id, employee_code, full_name, birth_date, gender, cccd_number, position, department, phone, personal_email, bank_name, bank_account, bank_owner, salary_type, has_hourly_work, has_extended_shifts,
            base_salary, probation_salary, official_salary, probation_hourly_rate, official_hourly_rate, hourly_rate, morning_rate, evening_rate, overtime_rate,
            attendance_allowance, efficiency_bonus, boarding_allowance, boarding_base_salary, probation_boarding_rate, official_boarding_rate,
            travel_allowance, has_lunch_allowance, other_allowance, time_frame, standard_hours, standard_work_days, std_days_mode,
            default_time_in, default_time_out, work_schedule, start_date, probation_end_date, status, resigned_date, notes, hr_profile
        ) VALUES (
            :branch_id, :employee_code, :full_name, :birth_date, :gender, :cccd_number, :position, :department, :phone, :personal_email, :bank_name, :bank_account, :bank_owner, :salary_type, :has_hourly_work, :has_extended_shifts,
            :base_salary, :probation_salary, :official_salary, :probation_hourly_rate, :official_hourly_rate, :hourly_rate, :morning_rate, :evening_rate, :overtime_rate,
            :attendance_allowance, :efficiency_bonus, :boarding_allowance, :boarding_base_salary, :probation_boarding_rate, :official_boarding_rate,
            :travel_allowance, :has_lunch_allowance, :other_allowance, :time_frame, :standard_hours, :standard_work_days, :std_days_mode,
            :default_time_in, :default_time_out, :work_schedule, :start_date, :probation_end_date, :status, :resigned_date, :notes, :hr_profile
        )";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            ':branch_id' => $branchId,
            ':employee_code' => $empCode,
            ':full_name' => trim($data['full_name']),
            ':birth_date' => !empty($data['birth_date']) ? $data['birth_date'] : null,
            ':gender' => trim((string)($data['gender'] ?? '')) ?: null,
            ':cccd_number' => preg_replace('/\s+/', '', trim((string)($data['cccd_number'] ?? ''))) ?: null,
            ':position' => $data['position'] ?? '',
            ':department' => trim((string)($data['department'] ?? '')) ?: null,
            ':phone' => $data['phone'] ?? '',
            ':personal_email' => trim((string)($data['personal_email'] ?? '')) ?: null,
            ':bank_name' => trim((string)($data['bank_name'] ?? '')) ?: null,
            ':bank_account' => preg_replace('/\s+/', '', trim((string)($data['bank_account'] ?? ''))) ?: null,
            ':bank_owner' => trim((string)($data['bank_owner'] ?? '')) ?: null,
            ':salary_type' => $data['salary_type'] ?? 'FIXED',
            ':has_hourly_work' => (($data['salary_type'] ?? 'FIXED') === 'FIXED' && !empty($data['has_hourly_work'])) ? 1 : 0,
            ':has_extended_shifts' => !empty($data['has_extended_shifts']) ? 1 : 0,
            ':base_salary' => $data['base_salary'] ?? 0,
            ':probation_salary' => $data['probation_salary'] ?? 0,
            ':official_salary' => $data['official_salary'] ?? ($data['base_salary'] ?? 0),
            ':probation_hourly_rate' => $data['probation_hourly_rate'] ?? 0,
            ':official_hourly_rate' => $data['official_hourly_rate'] ?? ($data['hourly_rate'] ?? 0),
            ':hourly_rate' => $data['hourly_rate'] ?? 0,
            ':morning_rate' => $data['morning_rate'] ?? 0,
            ':evening_rate' => $data['evening_rate'] ?? 0,
            ':overtime_rate' => $data['overtime_rate'] ?? 150000,
            ':attendance_allowance' => $data['attendance_allowance'] ?? 0,
            ':efficiency_bonus' => $data['efficiency_bonus'] ?? 0,
            ':boarding_allowance' => $data['boarding_allowance'] ?? 0,
            ':boarding_base_salary' => $data['boarding_base_salary'] ?? 0,
            ':probation_boarding_rate' => $data['probation_boarding_rate'] ?? 0,
            ':official_boarding_rate' => $data['official_boarding_rate'] ?? 0,
            ':travel_allowance' => $data['travel_allowance'] ?? 0,
            ':has_lunch_allowance' => ((int)($data['branch_id'] ?? 0) === 2) ? 0 : (isset($data['has_lunch_allowance']) ? (int)$data['has_lunch_allowance'] : 1),
            ':other_allowance' => $data['other_allowance'] ?? 0,
            ':time_frame' => $data['time_frame'] ?? '',
            ':standard_hours' => $data['standard_hours'] ?? 8.0,
            ':standard_work_days' => $data['standard_work_days'] ?? 26.0,
            ':std_days_mode' => $stdDaysMode,
            ':default_time_in' => !empty($data['default_time_in']) ? $data['default_time_in'] : null,
            ':default_time_out' => !empty($data['default_time_out']) ? $data['default_time_out'] : null,
            ':work_schedule' => !empty($data['work_schedule']) ? $data['work_schedule'] : $defaultSchedule,
            ':start_date' => !empty($data['start_date']) ? $data['start_date'] : null,
            ':probation_end_date' => $this->resolveAutoProbationEndDate($data),
            ':status' => $data['status'] ?? 'ACTIVE',
            ':resigned_date' => !empty($data['resigned_date']) ? $data['resigned_date'] : null,
            ':notes' => $data['notes'] ?? '',
            ':hr_profile' => $hrProfileJson
        ]);

        $newId = (int)$this->db->lastInsertId();

        // Tự động tạo tài khoản đăng nhập nếu có yêu cầu
        if (!empty($data['create_account']) || !empty($data['account_username'])) {
            require_once __DIR__ . '/User.php';
            $userModel = new User();
            $userModel->createOrUpdateForEmployee(
                $newId,
                $data,
                (int)($data['branch_id'] ?? 1),
                trim($data['full_name'])
            );
        }

        return $newId;
    }

    public function update(int $id, array $data): bool {
        $oldEmp = $this->getById($id);
        $oldBranchId = (int)($oldEmp['branch_id'] ?? 1);
        $oldCode = strtoupper(trim((string)($oldEmp['employee_code'] ?? '')));
        $targetBranchId = (int)($data['branch_id'] ?? $oldBranchId);
        $targetCode = strtoupper(trim((string)($data['employee_code'] ?? $oldCode)));
        // Chỉ chặn trùng mã khi người dùng thực sự ĐỔI mã nhân sự hoặc chuyển chi nhánh
        // (tránh khóa không cho lưu ảnh QR / hồ sơ đối với dữ liệu cũ đang bị trùng mã chưa sắp xếp lại)
        $codeOrBranchChanged = ($targetCode !== $oldCode) || ($targetBranchId !== $oldBranchId);
        if ($targetCode !== '' && $codeOrBranchChanged) {
            $dupStmt = $this->db->prepare("
                SELECT id, full_name FROM employees
                WHERE branch_id = :branch_id AND UPPER(employee_code) = UPPER(:code) AND id != :id
                LIMIT 1
            ");
            $dupStmt->execute([
                ':branch_id' => $targetBranchId,
                ':code' => $targetCode,
                ':id' => $id
            ]);
            if ($dup = $dupStmt->fetch()) {
                throw new Exception("Mã nhân sự \"{$targetCode}\" đã thuộc về hồ sơ \"{$dup['full_name']}\" trong cơ sở này. Vui lòng chọn mã khác.");
            }
        }
        if ($targetCode !== '') {
            $data['employee_code'] = $targetCode;
        }
        $autoProbEndDate = $this->resolveAutoProbationEndDate($data);

        $stdDaysMode = isset($data['std_days_mode']) && in_array($data['std_days_mode'], WorkDaysHelper::validModes(), true)
            ? $data['std_days_mode']
            : WorkDaysHelper::inferMode($data);
        $defaultSchedule = $stdDaysMode === WorkDaysHelper::MODE_AUTO_OFF_SAT_SUN
            ? 'Thứ 2 - Thứ 6'
            : ($stdDaysMode === WorkDaysHelper::MODE_AUTO_HALF_SAT ? 'Thứ 2 - Sáng Thứ 7' : 'Thứ 2 - Thứ 7');

        $hrProfileJson = $oldEmp['hr_profile'] ?? null;
        if (array_key_exists('hr_profile', $data)) {
            $hrProfileJson = is_string($data['hr_profile'])
                ? $data['hr_profile']
                : json_encode($data['hr_profile'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }

        $sql = "UPDATE employees SET 
            branch_id = :branch_id,
            employee_code = :employee_code,
            full_name = :full_name,
            birth_date = :birth_date,
            gender = :gender,
            cccd_number = :cccd_number,
            position = :position,
            department = :department,
            phone = :phone,
            personal_email = :personal_email,
            bank_name = :bank_name,
            bank_account = :bank_account,
            bank_owner = :bank_owner,
            salary_type = :salary_type,
            has_hourly_work = :has_hourly_work,
            has_extended_shifts = :has_extended_shifts,
            base_salary = :base_salary,
            probation_salary = :probation_salary,
            official_salary = :official_salary,
            probation_hourly_rate = :probation_hourly_rate,
            official_hourly_rate = :official_hourly_rate,
            hourly_rate = :hourly_rate,
            morning_rate = :morning_rate,
            evening_rate = :evening_rate,
            overtime_rate = :overtime_rate,
            attendance_allowance = :attendance_allowance,
            efficiency_bonus = :efficiency_bonus,
            boarding_allowance = :boarding_allowance,
            boarding_base_salary = :boarding_base_salary,
            probation_boarding_rate = :probation_boarding_rate,
            official_boarding_rate = :official_boarding_rate,
            travel_allowance = :travel_allowance,
            has_lunch_allowance = :has_lunch_allowance,
            other_allowance = :other_allowance,
            time_frame = :time_frame,
            standard_hours = :standard_hours,
            standard_work_days = :standard_work_days,
            std_days_mode = :std_days_mode,
            default_time_in = :default_time_in,
            default_time_out = :default_time_out,
            work_schedule = :work_schedule,
            start_date = :start_date,
            probation_end_date = :probation_end_date,
            status = :status,
            resigned_date = :resigned_date,
            notes = :notes,
            hr_profile = :hr_profile
        WHERE id = :id";

        $stmt = $this->db->prepare($sql);
        $ok = $stmt->execute([
            ':branch_id' => $data['branch_id'] ?? 1,
            ':employee_code' => trim($data['employee_code']),
            ':full_name' => trim($data['full_name']),
            ':birth_date' => array_key_exists('birth_date', $data) ? (!empty($data['birth_date']) ? $data['birth_date'] : null) : ($oldEmp['birth_date'] ?? null),
            ':gender' => array_key_exists('gender', $data) ? (trim((string)$data['gender']) ?: null) : ($oldEmp['gender'] ?? null),
            ':cccd_number' => array_key_exists('cccd_number', $data) ? (preg_replace('/\s+/', '', trim((string)$data['cccd_number'])) ?: null) : ($oldEmp['cccd_number'] ?? null),
            ':position' => $data['position'] ?? '',
            ':department' => array_key_exists('department', $data) ? (trim((string)$data['department']) ?: null) : ($oldEmp['department'] ?? null),
            ':phone' => $data['phone'] ?? '',
            ':personal_email' => array_key_exists('personal_email', $data) ? (trim((string)$data['personal_email']) ?: null) : ($oldEmp['personal_email'] ?? null),
            ':bank_name' => array_key_exists('bank_name', $data) ? (trim((string)$data['bank_name']) ?: null) : ($oldEmp['bank_name'] ?? null),
            ':bank_account' => array_key_exists('bank_account', $data) ? (preg_replace('/\s+/', '', trim((string)$data['bank_account'])) ?: null) : ($oldEmp['bank_account'] ?? null),
            ':bank_owner' => array_key_exists('bank_owner', $data) ? (trim((string)$data['bank_owner']) ?: null) : ($oldEmp['bank_owner'] ?? null),
            ':salary_type' => $data['salary_type'] ?? 'FIXED',
            ':has_hourly_work' => (($data['salary_type'] ?? 'FIXED') === 'FIXED' && !empty($data['has_hourly_work'])) ? 1 : 0,
            ':has_extended_shifts' => !empty($data['has_extended_shifts']) ? 1 : 0,
            ':base_salary' => $data['base_salary'] ?? 0,
            ':probation_salary' => $data['probation_salary'] ?? 0,
            ':official_salary' => $data['official_salary'] ?? ($data['base_salary'] ?? 0),
            ':probation_hourly_rate' => $data['probation_hourly_rate'] ?? 0,
            ':official_hourly_rate' => $data['official_hourly_rate'] ?? ($data['hourly_rate'] ?? 0),
            ':hourly_rate' => $data['hourly_rate'] ?? 0,
            ':morning_rate' => $data['morning_rate'] ?? 0,
            ':evening_rate' => $data['evening_rate'] ?? 0,
            ':overtime_rate' => $data['overtime_rate'] ?? 150000,
            ':attendance_allowance' => $data['attendance_allowance'] ?? 0,
            ':efficiency_bonus' => $data['efficiency_bonus'] ?? 0,
            ':boarding_allowance' => $data['boarding_allowance'] ?? 0,
            ':boarding_base_salary' => $data['boarding_base_salary'] ?? 0,
            ':probation_boarding_rate' => $data['probation_boarding_rate'] ?? 0,
            ':official_boarding_rate' => $data['official_boarding_rate'] ?? 0,
            ':travel_allowance' => $data['travel_allowance'] ?? 0,
            ':has_lunch_allowance' => ((int)($data['branch_id'] ?? 0) === 2) ? 0 : (isset($data['has_lunch_allowance']) ? (int)$data['has_lunch_allowance'] : 1),
            ':other_allowance' => $data['other_allowance'] ?? 0,
            ':time_frame' => $data['time_frame'] ?? '',
            ':standard_hours' => $data['standard_hours'] ?? 8.0,
            ':standard_work_days' => $data['standard_work_days'] ?? 26.0,
            ':std_days_mode' => $stdDaysMode,
            ':default_time_in' => !empty($data['default_time_in']) ? $data['default_time_in'] : null,
            ':default_time_out' => !empty($data['default_time_out']) ? $data['default_time_out'] : null,
            ':work_schedule' => !empty($data['work_schedule']) ? $data['work_schedule'] : $defaultSchedule,
            ':start_date' => !empty($data['start_date']) ? $data['start_date'] : null,
            ':probation_end_date' => $autoProbEndDate,
            ':status' => $data['status'] ?? 'ACTIVE',
            ':resigned_date' => !empty($data['resigned_date']) ? $data['resigned_date'] : null,
            ':notes' => $data['notes'] ?? '',
            ':hr_profile' => $hrProfileJson,
            ':id' => $id
        ]);

        // Nếu bất kỳ cấu hình lương / đơn giá / phụ cấp / ngày công chuẩn / loại lương nào thay đổi (hoặc có gửi dữ liệu lương) -> đồng bộ ngay các kỳ lương chưa khóa sổ
        if ($ok && $oldEmp) {
            $strKeys = ['salary_type', 'start_date', 'probation_end_date', 'std_days_mode'];
            $newHasLunch = ((int)($data['branch_id'] ?? 0) === 2)
                ? 0
                : (isset($data['has_lunch_allowance']) ? (int)$data['has_lunch_allowance'] : 1);
            $newSnapshot = [
                'salary_type' => (string)($data['salary_type'] ?? 'FIXED'),
                'has_hourly_work' => (($data['salary_type'] ?? 'FIXED') === 'FIXED' && !empty($data['has_hourly_work'])) ? 1.0 : 0.0,
                'has_extended_shifts' => !empty($data['has_extended_shifts']) ? 1.0 : 0.0,
                'start_date' => !empty($data['start_date']) ? (string)$data['start_date'] : '',
                'probation_end_date' => (string)($autoProbEndDate ?? ''),
                'base_salary' => (float)($data['base_salary'] ?? 0),
                'probation_salary' => (float)($data['probation_salary'] ?? 0),
                'official_salary' => (float)($data['official_salary'] ?? ($data['base_salary'] ?? 0)),
                'hourly_rate' => (float)($data['hourly_rate'] ?? 0),
                'probation_hourly_rate' => (float)($data['probation_hourly_rate'] ?? 0),
                'official_hourly_rate' => (float)($data['official_hourly_rate'] ?? ($data['hourly_rate'] ?? 0)),
                'morning_rate' => (float)($data['morning_rate'] ?? 0),
                'evening_rate' => (float)($data['evening_rate'] ?? 0),
                'overtime_rate' => (float)($data['overtime_rate'] ?? 150000),
                'probation_boarding_rate' => (float)($data['probation_boarding_rate'] ?? 0),
                'official_boarding_rate' => (float)($data['official_boarding_rate'] ?? 0),
                'boarding_allowance' => (float)($data['boarding_allowance'] ?? 0),
                'boarding_base_salary' => (float)($data['boarding_base_salary'] ?? 0),
                'travel_allowance' => (float)($data['travel_allowance'] ?? 0),
                'efficiency_bonus' => (float)($data['efficiency_bonus'] ?? 0),
                'has_lunch_allowance' => (float)$newHasLunch,
                'other_allowance' => (float)($data['other_allowance'] ?? 0),
                'std_days_mode' => (string)$stdDaysMode,
                'standard_work_days' => (float)($data['standard_work_days'] ?? 26.0),
            ];
            $changedFields = [];
            foreach ($newSnapshot as $k => $newVal) {
                $oldVal = in_array($k, $strKeys, true)
                    ? (string)($oldEmp[$k] ?? '')
                    : (float)($oldEmp[$k] ?? 0);
                if (in_array($k, $strKeys, true)) {
                    if ($oldVal !== $newVal) $changedFields[] = $k;
                } else {
                    if (abs($oldVal - $newVal) > 0.001) $changedFields[] = $k;
                }
            }
            $hasSalaryPayload = array_key_exists('base_salary', $data)
                || array_key_exists('hourly_rate', $data)
                || array_key_exists('salary_type', $data);
            if (!empty($changedFields) || $hasSalaryPayload) {
                try {
                    require_once __DIR__ . '/Payroll.php';
                    $payrollModel = new Payroll();
                    $payrollModel->syncEmployeeExistingMonths(
                        $id,
                        (float)($oldEmp['boarding_allowance'] ?? 0),
                        (float)($data['boarding_allowance'] ?? 0),
                        (float)($oldEmp['boarding_base_salary'] ?? 0),
                        (float)($data['boarding_base_salary'] ?? 0),
                        $changedFields
                    );
                } catch (Throwable $e) {
                    error_log("syncEmployeeExistingMonths error for emp $id: " . $e->getMessage());
                }
            }
        }

        // Cập nhật hoặc tạo mới tài khoản đăng nhập nếu có thông tin
        if (!empty($data['create_account']) || !empty($data['account_username'])) {
            require_once __DIR__ . '/User.php';
            $userModel = new User();
            $userModel->createOrUpdateForEmployee(
                $id,
                $data,
                (int)($data['branch_id'] ?? 1),
                trim($data['full_name'])
            );
        }

        return $ok;
    }

    /**
     * Cập nhật nhanh cấu hình Mở rộng ca, Lương chuẩn Bán trú (tháng) & Đơn giá Bán trú trong hồ sơ nhân viên (không làm ảnh hưởng các trường khác)
     */
    public function updateBoardingConfig(
        int $id,
        ?float $boardingRate = null,
        ?int $hasExtendedShifts = null,
        ?float $boardingBaseSalary = null,
        ?string $stdDaysMode = null,
        ?float $standardWorkDays = null
    ): bool {
        $sets = [];
        $params = [':id' => $id];
        if ($boardingRate !== null) {
            $sets[] = "boarding_allowance = :board_rate";
            $params[':board_rate'] = max(0.0, round($boardingRate));
        }
        if ($boardingBaseSalary !== null) {
            $sets[] = "boarding_base_salary = :board_base";
            $params[':board_base'] = max(0.0, round($boardingBaseSalary));
        }
        if ($hasExtendedShifts !== null) {
            $sets[] = "has_extended_shifts = :ext_shifts";
            $params[':ext_shifts'] = $hasExtendedShifts ? 1 : 0;
        }
        if ($stdDaysMode !== null && in_array($stdDaysMode, WorkDaysHelper::validModes(), true)) {
            $sets[] = "std_days_mode = :std_mode";
            $params[':std_mode'] = $stdDaysMode;
        }
        if ($standardWorkDays !== null && $standardWorkDays > 0) {
            $sets[] = "standard_work_days = :std_days";
            $params[':std_days'] = round($standardWorkDays, 1);
        }
        if (empty($sets)) {
            return true;
        }
        $sql = "UPDATE employees SET " . implode(', ', $sets) . " WHERE id = :id";
        $stmt = $this->db->prepare($sql);
        return $stmt->execute($params);
    }

    /**
     * Cập nhật nhanh thông tin tài khoản ngân hàng & ảnh QR của nhân viên
     */
    public function updateBankInfo(int $id, string $bankName, string $bankAccount, string $bankOwner = '', ?string $bankQrImage = null, bool $updateQrImage = false): bool {
        if ($updateQrImage) {
            $stmt = $this->db->prepare("
                UPDATE employees
                SET bank_name = :bank_name,
                    bank_account = :bank_account,
                    bank_owner = :bank_owner,
                    bank_qr_image = :bank_qr_image
                WHERE id = :id
            ");
            return $stmt->execute([
                ':bank_name'     => trim($bankName) ?: null,
                ':bank_account'  => preg_replace('/\s+/', '', trim($bankAccount)) ?: null,
                ':bank_owner'    => trim($bankOwner) ?: null,
                ':bank_qr_image' => $bankQrImage ? trim($bankQrImage) : null,
                ':id'            => $id,
            ]);
        }

        $stmt = $this->db->prepare("
            UPDATE employees
            SET bank_name = :bank_name,
                bank_account = :bank_account,
                bank_owner = :bank_owner
            WHERE id = :id
        ");
        return $stmt->execute([
            ':bank_name'    => trim($bankName) ?: null,
            ':bank_account' => preg_replace('/\s+/', '', trim($bankAccount)) ?: null,
            ':bank_owner'   => trim($bankOwner) ?: null,
            ':id'           => $id,
        ]);
    }

    public function updateBankQrImage(int $id, ?string $qrRelativePath): bool {
        $stmt = $this->db->prepare("UPDATE employees SET bank_qr_image = :qr WHERE id = :id");
        return $stmt->execute([
            ':qr' => $qrRelativePath ? trim($qrRelativePath) : null,
            ':id' => $id,
        ]);
    }

    /**
     * Đọc & cập nhật bản đồ tệp đính kèm hồ sơ nhân sự (Nhóm 7 — 8 loại giấy tờ)
     */
    public function getHrDocuments(int $id): array {
        $stmt = $this->db->prepare("SELECT hr_documents FROM employees WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $id]);
        $raw = $stmt->fetchColumn();
        if (!is_string($raw) || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    public function updateHrDocuments(int $id, array $docs): bool {
        $json = empty($docs) ? null : json_encode($docs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $stmt = $this->db->prepare("UPDATE employees SET hr_documents = :docs WHERE id = :id");
        return $stmt->execute([
            ':docs' => $json,
            ':id'   => $id,
        ]);
    }

    public function delete(int $id, bool $permanent = false, ?string $resignedDate = null): bool {
        if ($permanent) {
            try {
                $this->db->prepare("DELETE FROM users WHERE employee_id = :id")->execute([':id' => $id]);
            } catch (Throwable $e) {}
            $stmt = $this->db->prepare("DELETE FROM employees WHERE id = :id");
            return $stmt->execute([':id' => $id]);
        }
        try {
            $this->db->prepare("UPDATE users SET status = 'BLOCKED' WHERE employee_id = :id")->execute([':id' => $id]);
        } catch (Throwable $e) {}
        
        $rDate = !empty($resignedDate) ? $resignedDate : date('Y-m-d');
        $stmt = $this->db->prepare("UPDATE employees SET status = 'RESIGNED', resigned_date = :r_date WHERE id = :id");
        return $stmt->execute([':id' => $id, ':r_date' => $rDate]);
    }
}
