<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../models/Payroll.php';
require_once __DIR__ . '/../models/Employee.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$payrollModel = new Payroll();
$empModel = new Employee();
$action = (string)($_GET['action'] ?? 'summary');

function assertPayrollEmployeesAccess(array $user, Employee $empModel, array $employeeIds): void {
    $locked = AuthHelper::getLockedBranchId($user);
    if ($locked === null || empty($employeeIds)) {
        return;
    }
    $checked = [];
    foreach ($employeeIds as $eid) {
        $id = (int)$eid;
        if ($id <= 0 || isset($checked[$id])) {
            continue;
        }
        $checked[$id] = true;
        $emp = $empModel->getById($id);
        if (!$emp) {
            jsonResponse('error', null, 'Không tìm thấy giáo viên #' . $id, 404);
        }
        AuthHelper::assertBranchAccess($user, (int)($emp['branch_id'] ?? 0));
    }
}

switch ($method) {
    case 'GET':
        $user = AuthHelper::requireAuth();
        AuthHelper::releaseSession();

        if ($action === 'trend') {
            $branchId = AuthHelper::assertBranchAccess($user, (int)($_GET['branch_id'] ?? 1));
            $months = max(3, min(12, (int)($_GET['months'] ?? 6)));
            try {
                $trend = $payrollModel->getMonthlyTrend($branchId, $months);
                jsonResponse('success', $trend);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi nạp biểu đồ quỹ lương');
            }
        } elseif ($action === 'payslip') {
            $employeeId = (int)($_GET['employee_id'] ?? 0);
            $month = max(1, min(12, (int)($_GET['month'] ?? date('n'))));
            $year = max(2020, min(2100, (int)($_GET['year'] ?? date('Y'))));

            if ($employeeId <= 0) {
                jsonResponse('error', null, 'Thiếu employee_id', 400);
            }

            try {
                $emp = $empModel->getById($employeeId);
                if (!$emp) {
                    jsonResponse('error', null, 'Không tìm thấy nhân viên', 404);
                }
                // Chống IDOR xem phiếu lương chi nhánh khác
                AuthHelper::assertBranchAccess($user, (int)($emp['branch_id'] ?? 0));

                $payslip = $payrollModel->getPayslip($employeeId, $month, $year);
                if (!$payslip) {
                    $payrollModel->calculateMonth((int)$emp['branch_id'], $emp['salary_type'], $month, $year);
                    $payslip = $payrollModel->getPayslip($employeeId, $month, $year);
                }

                if (!$payslip) {
                    jsonResponse('error', null, 'Chưa có dữ liệu phiếu lương cho nhân viên này', 404);
                }
                $payslip['period_lock'] = $payrollModel->getPeriodLockInfo((int)$emp['branch_id'], $month, $year);
                jsonResponse('success', $payslip);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi nạp phiếu lương');
            }
        } else {
            $branchId = AuthHelper::assertBranchAccess($user, (int)($_GET['branch_id'] ?? 1));
            $salaryType = (string)($_GET['salary_type'] ?? 'FIXED');
            if (!in_array($salaryType, ['FIXED', 'HOURLY'], true)) {
                $salaryType = 'FIXED';
            }
            $month = max(1, min(12, (int)($_GET['month'] ?? date('n'))));
            $year = max(2020, min(2100, (int)($_GET['year'] ?? date('Y'))));
            $forceRecalc = !empty($_GET['force_recalculate']) || !empty($_GET['recalculate']);

            try {
                if ($forceRecalc) {
                    $payrollModel->assertPeriodNotLocked($branchId, $month, $year);
                }
                $summary = $payrollModel->getMonthlyList($branchId, $salaryType, $month, $year, $forceRecalc);
                $periodLock = $payrollModel->getPeriodLockInfo($branchId, $month, $year);
                jsonResponse('success', [
                    'branch_id'    => $branchId,
                    'salary_type'  => $salaryType,
                    'month'        => $month,
                    'year'         => $year,
                    'period_lock'  => $periodLock,
                    'payroll_list' => $summary
                ]);
            } catch (Throwable $e) {
                businessOrSafeErrorResponse($e, 'Lỗi nạp bảng lương');
            }
        }
        break;

    case 'POST':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $data = getJsonInput();
        $employeeId = (int)($data['employee_id'] ?? 0);
        $month = max(1, min(12, (int)($data['month'] ?? date('n'))));
        $year = max(2020, min(2100, (int)($data['year'] ?? date('Y'))));

        // 1. Khóa / Mở khóa kỳ lương (Chỉ Quản trị viên cơ sở hoặc SUPER_ADMIN)
        if ($action === 'toggle_lock') {
            AuthHelper::requireRoles(['SUPER_ADMIN', 'ADMIN_CANGLONG', 'ADMIN_TANNHUT']);
            $branchId = AuthHelper::assertBranchAccess($user, (int)($data['branch_id'] ?? 1));
            $lock = !empty($data['locked']);
            $actor = trim((string)($user['name'] ?? $user['username'] ?? 'Quản trị viên'));
            try {
                $info = $payrollModel->setPeriodLock($branchId, $month, $year, $lock, $actor);
                AppLogger::info($lock ? 'Payroll period locked' : 'Payroll period unlocked', [
                    'branch_id' => $branchId, 'month' => $month, 'year' => $year, 'by' => $actor
                ]);
                jsonResponse('success', $info, $lock ? "Đã khóa sổ kỳ lương Tháng {$month}/{$year}" : "Đã mở khóa kỳ lương Tháng {$month}/{$year}");
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi thay đổi trạng thái khóa kỳ lương');
            }
        }

        // 2. Đánh dấu Đã chuyển khoản (PAID) / Chờ chi — cho phép thao tác kể cả khi kỳ đã khóa sổ
        if ($action === 'toggle_paid') {
            $ids = [];
            if (!empty($data['employee_ids']) && is_array($data['employee_ids'])) {
                foreach ($data['employee_ids'] as $eid) {
                    if ((int)$eid > 0) $ids[] = (int)$eid;
                }
            } elseif ($employeeId > 0) {
                $ids[] = $employeeId;
            }
            if (empty($ids)) {
                jsonResponse('error', null, 'Thiếu giáo viên cần cập nhật trạng thái chi trả', 400);
            }
            assertPayrollEmployeesAccess($user, $empModel, $ids);
            $isPaid = !empty($data['paid']);
            try {
                $results = [];
                foreach ($ids as $eid) {
                    $results[] = $payrollModel->setPaymentStatus($eid, $month, $year, $isPaid);
                }
                jsonResponse('success', [
                    'items' => $results,
                    'paid'  => $isPaid,
                ], $isPaid ? 'Đã đánh dấu Đã chuyển khoản lương' : 'Đã chuyển lại trạng thái Chờ chi');
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi cập nhật trạng thái chuyển khoản');
            }
        }

        if (!in_array($action, ['batch_custom_item', 'batch_boarding_config'], true) && $employeeId <= 0) {
            jsonResponse('error', null, 'Thiếu employee_id', 400);
        }

        if ($employeeId > 0) {
            assertPayrollEmployeesAccess($user, $empModel, [$employeeId]);
            $targetEmp = $empModel->getById($employeeId);
            if ($targetEmp) {
                try {
                    $payrollModel->assertPeriodNotLocked((int)$targetEmp['branch_id'], $month, $year);
                } catch (Throwable $e) {
                    jsonResponse('error', null, $e->getMessage(), 423);
                }
            }
        } elseif (!empty($data['branch_id'])) {
            $checkBid = AuthHelper::assertBranchAccess($user, (int)$data['branch_id']);
            try {
                $payrollModel->assertPeriodNotLocked($checkBid, $month, $year);
            } catch (Throwable $e) {
                jsonResponse('error', null, $e->getMessage(), 423);
            }
        }

        try {
            if ($action === 'adjust') {
                $payrollModel->adjustPayroll($data);
                jsonResponse('success', null, 'Đã cập nhật điều chỉnh lương thành công');
            } elseif ($action === 'update_boarding') {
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
                $entries = is_array($data['entries'] ?? null) ? $data['entries'] : [];
                if (empty($entries)) {
                    jsonResponse('error', null, 'Thiếu danh sách giáo viên cần cập nhật', 400);
                }
                assertPayrollEmployeesAccess($user, $empModel, array_map(static fn($e) => (int)($e['employee_id'] ?? 0), $entries));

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
                $itemName = trim((string)($data['name'] ?? ''));
                $itemType = (($data['type'] ?? 'add') === 'deduct') ? 'deduct' : 'add';
                $itemAmount = (float)($data['amount'] ?? 0);
                $removeIfZero = !empty($data['remove_if_zero']);
                $items = $payrollModel->upsertCustomItem($employeeId, $month, $year, $itemName, $itemType, $itemAmount, $removeIfZero);
                jsonResponse('success', ['custom_items' => $items], 'Đã cập nhật thành phần lương thành công');
            } elseif ($action === 'batch_custom_item') {
                $itemName = trim((string)($data['name'] ?? ''));
                $itemType = (($data['type'] ?? 'add') === 'deduct') ? 'deduct' : 'add';
                $entries = is_array($data['entries'] ?? null) ? $data['entries'] : [];
                if ($itemName === '' || empty($entries)) {
                    jsonResponse('error', null, 'Thiếu tên thành phần hoặc danh sách giáo viên', 400);
                }
                assertPayrollEmployeesAccess($user, $empModel, array_map(static fn($e) => (int)($e['employee_id'] ?? 0), $entries));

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
                $saved = $payrollModel->saveManualPayroll($data);
                jsonResponse('success', $saved, 'Đã thêm dòng tính lương thành công');
            }
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi lưu bảng lương');
        }
        break;

    case 'PUT':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $data = getJsonInput();
        $employeeId = (int)($data['employee_id'] ?? 0);
        if ($action !== 'batch_custom_item' && $employeeId <= 0) {
            jsonResponse('error', null, 'Thiếu employee_id', 400);
        }
        if ($employeeId > 0) {
            assertPayrollEmployeesAccess($user, $empModel, [$employeeId]);
        }

        try {
            $saved = $payrollModel->saveManualPayroll($data);
            jsonResponse('success', $saved, 'Đã cập nhật thông số lương thành công');
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi cập nhật bảng lương');
        }
        break;

    case 'DELETE':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $id = (int)($_GET['id'] ?? 0);
        $empId = (int)($_GET['employee_id'] ?? 0);
        $month = (int)($_GET['month'] ?? 0);
        $year = (int)($_GET['year'] ?? 0);

        if ($id <= 0 && ($empId <= 0 || $month <= 0 || $year <= 0)) {
            jsonResponse('error', null, 'Thiếu thông tin nhận diện bản ghi để xóa (id hoặc employee_id + month + year)', 400);
        }

        if ($empId > 0) {
            assertPayrollEmployeesAccess($user, $empModel, [$empId]);
        } elseif ($id > 0 && AuthHelper::getLockedBranchId($user) !== null) {
            // Tra cứu employee_id của bản ghi monthly_payroll để kiểm tra chi nhánh
            $db = Database::getConnection();
            $st = $db->prepare("SELECT employee_id FROM monthly_payroll WHERE id = :id LIMIT 1");
            $st->execute([':id' => $id]);
            $row = $st->fetch();
            if ($row && !empty($row['employee_id'])) {
                assertPayrollEmployeesAccess($user, $empModel, [(int)$row['employee_id']]);
            }
        }

        try {
            $ok = $payrollModel->deletePayrollRecord($id, $empId, $month, $year);
            if ($ok) {
                jsonResponse('success', null, 'Đã xóa bản ghi tính lương thành công');
            } else {
                jsonResponse('error', null, 'Không tìm thấy bản ghi để xóa', 404);
            }
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi khi xóa bảng lương');
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
