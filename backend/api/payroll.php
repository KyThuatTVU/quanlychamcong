<?php
require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../models/Payroll.php';
require_once __DIR__ . '/../models/Employee.php';

$method = $_SERVER['REQUEST_METHOD'];
$payrollModel = new Payroll();
$action = $_GET['action'] ?? 'summary';

switch ($method) {
    case 'GET':
        if ($action === 'payslip') {
            $employeeId = (int)($_GET['employee_id'] ?? 0);
            $month = (int)($_GET['month'] ?? date('n'));
            $year = (int)($_GET['year'] ?? date('Y'));

            if ($employeeId <= 0) {
                jsonResponse('error', null, 'Thiếu employee_id', 400);
            }

            $payslip = $payrollModel->getPayslip($employeeId, $month, $year);
            if (!$payslip) {
                $empModel = new Employee();
                $emp = $empModel->getById($employeeId);
                if ($emp) {
                    $payrollModel->calculateMonth((int)$emp['branch_id'], $emp['salary_type'], $month, $year);
                    $payslip = $payrollModel->getPayslip($employeeId, $month, $year);
                }
            }

            if (!$payslip) {
                jsonResponse('error', null, 'Chưa có dữ liệu phiếu lương cho nhân viên này', 404);
            }
            jsonResponse('success', $payslip);
        } else {
            // Tổng hợp bảng lương cả chi nhánh
            $branchId = (int)($_GET['branch_id'] ?? 1);
            $salaryType = $_GET['salary_type'] ?? 'FIXED';
            $month = (int)($_GET['month'] ?? date('n'));
            $year = (int)($_GET['year'] ?? date('Y'));
            $forceRecalc = !empty($_GET['force_recalculate']) || !empty($_GET['recalculate']);

            try {
                $summary = $payrollModel->getMonthlyList($branchId, $salaryType, $month, $year, $forceRecalc);
                jsonResponse('success', [
                    'branch_id' => $branchId,
                    'salary_type' => $salaryType,
                    'month' => $month,
                    'year' => $year,
                    'payroll_list' => $summary
                ]);
            } catch (Exception $e) {
                jsonResponse('error', null, 'Lỗi nạp bảng lương: ' . $e->getMessage(), 500);
            }
        }
        break;

    case 'POST':
        $data = getJsonInput();
        $employeeId = (int)($data['employee_id'] ?? 0);
        $month = (int)($data['month'] ?? date('n'));
        $year = (int)($data['year'] ?? date('Y'));

        if (!in_array($action, ['batch_custom_item', 'batch_boarding_config'], true) && $employeeId <= 0) {
            jsonResponse('error', null, 'Thiếu employee_id', 400);
        }

        try {
            if ($action === 'adjust') {
                // Điều chỉnh nhanh thưởng / chuyên cần / hiệu quả công việc cuối tháng / khấu trừ / thành phần tùy chỉnh
                $payrollModel->adjustPayroll($data);
                jsonResponse('success', null, 'Đã cập nhật điều chỉnh lương thành công');
            } elseif ($action === 'update_boarding') {
                // Cấu hình nhanh Lương chuẩn Bán trú tháng (tự chia ngày chuẩn) HOẶC Đơn giá Bán trú/buổi & Mở rộng ca cho 1 giáo viên trong tháng
                $bRate = (float)($data['boarding_rate'] ?? 0);
                $bBase = array_key_exists('boarding_base_salary', $data) && $data['boarding_base_salary'] !== null && $data['boarding_base_salary'] !== ''
                    ? (float)$data['boarding_base_salary']
                    : null;
                $bStd = array_key_exists('boarding_std_days', $data) && $data['boarding_std_days'] !== null && $data['boarding_std_days'] !== ''
                    ? (float)str_replace(',', '.', (string)$data['boarding_std_days'])
                    : null;
                $stdMode = !empty($data['std_days_mode']) ? (string)$data['std_days_mode'] : null;
                $bDays = array_key_exists('total_boarding_days', $data) && $data['total_boarding_days'] !== null && $data['total_boarding_days'] !== ''
                    ? (float)str_replace(',', '.', (string)$data['total_boarding_days'])
                    : null;
                $saveToProfile = !isset($data['save_to_profile']) || !empty($data['save_to_profile']);
                $hasExt = array_key_exists('has_extended_shifts', $data) && $data['has_extended_shifts'] !== null
                    ? (int)(!empty($data['has_extended_shifts']))
                    : null;
                $res = $payrollModel->updateBoardingForMonth($employeeId, $month, $year, $bRate, $bDays, $saveToProfile, $hasExt, $bBase, $bStd, $stdMode);
                jsonResponse('success', $res, 'Đã cập nhật lương bán trú thành công');
            } elseif ($action === 'batch_boarding_config') {
                // Cấu hình nhanh Lương chuẩn Bán trú tháng / Đơn giá Bán trú & Mở rộng ca cho nhiều giáo viên cùng lúc
                $entries = is_array($data['entries'] ?? null) ? $data['entries'] : [];
                if (empty($entries)) {
                    jsonResponse('error', null, 'Thiếu danh sách giáo viên cần cập nhật', 400);
                }
                $count = 0;
                foreach ($entries as $entry) {
                    $eid = (int)($entry['employee_id'] ?? 0);
                    if ($eid <= 0) continue;
                    $bRate = (float)($entry['boarding_rate'] ?? 0);
                    $bBase = array_key_exists('boarding_base_salary', $entry) && $entry['boarding_base_salary'] !== null && $entry['boarding_base_salary'] !== ''
                        ? (float)$entry['boarding_base_salary']
                        : null;
                    $bStd = array_key_exists('boarding_std_days', $entry) && $entry['boarding_std_days'] !== null && $entry['boarding_std_days'] !== ''
                        ? (float)str_replace(',', '.', (string)$entry['boarding_std_days'])
                        : null;
                    $stdMode = !empty($entry['std_days_mode']) ? (string)$entry['std_days_mode'] : null;
                    $bDays = array_key_exists('total_boarding_days', $entry) && $entry['total_boarding_days'] !== null && $entry['total_boarding_days'] !== ''
                        ? (float)str_replace(',', '.', (string)$entry['total_boarding_days'])
                        : null;
                    $saveToProfile = !isset($entry['save_to_profile']) || !empty($entry['save_to_profile']);
                    $hasExt = array_key_exists('has_extended_shifts', $entry) && $entry['has_extended_shifts'] !== null
                        ? (int)(!empty($entry['has_extended_shifts']))
                        : null;
                    $payrollModel->updateBoardingForMonth($eid, $month, $year, $bRate, $bDays, $saveToProfile, $hasExt, $bBase, $bStd, $stdMode);
                    $count++;
                }
                jsonResponse('success', ['updated' => $count], "Đã cập nhật lương bán trú cho $count giáo viên");
            } elseif ($action === 'upsert_custom_item') {
                // Thêm/cập nhật nhanh 1 thành phần lương tùy chỉnh (VD: Phát sinh) cho 1 giáo viên
                $itemName = trim((string)($data['name'] ?? ''));
                $itemType = (($data['type'] ?? 'add') === 'deduct') ? 'deduct' : 'add';
                $itemAmount = (float)($data['amount'] ?? 0);
                $removeIfZero = !empty($data['remove_if_zero']);
                $items = $payrollModel->upsertCustomItem($employeeId, $month, $year, $itemName, $itemType, $itemAmount, $removeIfZero);
                jsonResponse('success', ['custom_items' => $items], 'Đã cập nhật thành phần lương thành công');
            } elseif ($action === 'batch_custom_item') {
                // Thêm/cập nhật nhanh 1 cột thành phần tùy chỉnh (VD: Phát sinh) cho nhiều giáo viên trong tháng
                $itemName = trim((string)($data['name'] ?? ''));
                $itemType = (($data['type'] ?? 'add') === 'deduct') ? 'deduct' : 'add';
                $entries = is_array($data['entries'] ?? null) ? $data['entries'] : [];
                if ($itemName === '' || empty($entries)) {
                    jsonResponse('error', null, 'Thiếu tên thành phần hoặc danh sách giáo viên', 400);
                }
                $count = 0;
                foreach ($entries as $entry) {
                    $eid = (int)($entry['employee_id'] ?? 0);
                    $amt = (float)($entry['amount'] ?? 0);
                    $rmZero = !empty($entry['remove_if_zero']);
                    if ($eid > 0) {
                        $payrollModel->upsertCustomItem($eid, $month, $year, $itemName, $itemType, $amt, $rmZero);
                        $count++;
                    }
                }
                jsonResponse('success', ['updated' => $count], "Đã cập nhật thành phần \"$itemName\" cho $count giáo viên");
            } else {
                // Thêm dòng tính lương thủ công
                $saved = $payrollModel->saveManualPayroll($data);
                jsonResponse('success', $saved, 'Đã thêm dòng tính lương thành công');
            }
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi lưu bảng lương: ' . $e->getMessage(), 500);
        }
        break;

    case 'PUT':
        // Sửa đầy đủ thông số dòng lương
        $data = getJsonInput();
        $employeeId = (int)($data['employee_id'] ?? 0);
        $month = (int)($data['month'] ?? date('n'));
        $year = (int)($data['year'] ?? date('Y'));

        if ($action !== 'batch_custom_item' && $employeeId <= 0) {
            jsonResponse('error', null, 'Thiếu employee_id', 400);
        }

        try {
            $saved = $payrollModel->saveManualPayroll($data);
            jsonResponse('success', $saved, 'Đã cập nhật thông số lương thành công');
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi cập nhật bảng lương: ' . $e->getMessage(), 500);
        }
        break;

    case 'DELETE':
        // Xóa dòng tính lương
        $id = (int)($_GET['id'] ?? 0);
        $empId = (int)($_GET['employee_id'] ?? 0);
        $month = (int)($_GET['month'] ?? 0);
        $year = (int)($_GET['year'] ?? 0);

        if ($id <= 0 && ($empId <= 0 || $month <= 0 || $year <= 0)) {
            jsonResponse('error', null, 'Thiếu thông tin nhận diện bản ghi để xóa (id hoặc employee_id + month + year)', 400);
        }

        try {
            $ok = $payrollModel->deletePayrollRecord($id, $empId, $month, $year);
            if ($ok) {
                jsonResponse('success', null, 'Đã xóa bản ghi tính lương thành công');
            } else {
                jsonResponse('error', null, 'Không tìm thấy bản ghi để xóa', 404);
            }
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi khi xóa bảng lương: ' . $e->getMessage(), 500);
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
