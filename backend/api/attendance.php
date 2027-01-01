<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../models/Attendance.php';
require_once __DIR__ . '/../models/Employee.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$attModel = new Attendance();

function assertEmployeesInUserBranch(array $user, array $employeeIds): void {
    $lockedBranch = AuthHelper::getLockedBranchId($user);
    if ($lockedBranch === null || empty($employeeIds)) {
        return;
    }
    $empModel = new Employee();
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

        $branchId = AuthHelper::assertBranchAccess($user, (int)($_GET['branch_id'] ?? 1));
        $salaryType = (string)($_GET['salary_type'] ?? 'FIXED');
        if (!in_array($salaryType, ['FIXED', 'HOURLY'], true)) {
            $salaryType = 'FIXED';
        }
        $view = (string)($_GET['view'] ?? '');
        $workDate = (string)($_GET['work_date'] ?? '');

        try {
            if ($view === 'daily' || $workDate !== '') {
                $dateToFetch = $workDate !== '' ? $workDate : date('Y-m-d');
                if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateToFetch)) {
                    jsonResponse('error', null, 'Định dạng ngày chấm công không hợp lệ (YYYY-MM-DD)', 400);
                }
                $list = $attModel->getDayAttendance($branchId, $salaryType, $dateToFetch);
                jsonResponse('success', [
                    'branch_id'   => $branchId,
                    'salary_type' => $salaryType,
                    'work_date'   => $dateToFetch,
                    'employees'   => $list
                ]);
            } else {
                $month = max(1, min(12, (int)($_GET['month'] ?? date('n'))));
                $year = max(2020, min(2100, (int)($_GET['year'] ?? date('Y'))));
                $matrix = $attModel->getMonthMatrix($branchId, $salaryType, $month, $year);
                jsonResponse('success', [
                    'branch_id'     => $branchId,
                    'salary_type'   => $salaryType,
                    'month'         => $month,
                    'year'          => $year,
                    'days_in_month' => (int)date('t', strtotime("$year-$month-01")),
                    'employees'     => $matrix
                ]);
            }
        } catch (Throwable $e) {
            safeErrorResponse($e, 'Lỗi lấy dữ liệu chấm công');
        }
        break;

    case 'POST':
    case 'DELETE':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $data = getJsonInput();
        $action = (string)($_GET['action'] ?? ($data['action'] ?? ''));

        // Xóa sạch chấm công 1 người hoặc cả ngày (khi chấm nhầm)
        if ($method === 'DELETE' || $action === 'delete_day') {
            $workDate = trim((string)($data['work_date'] ?? ($_GET['work_date'] ?? '')));
            $mode = strtoupper(trim((string)($data['mode'] ?? ($data['salary_type'] ?? 'ALL'))));
            if (!in_array($mode, ['ALL', 'FIXED', 'HOURLY'], true)) {
                $mode = 'ALL';
            }

            if ($workDate === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $workDate)) {
                jsonResponse('error', null, 'Thiếu hoặc sai định dạng ngày cần xóa chấm công (YYYY-MM-DD)', 400);
            }

            $ids = [];
            if (!empty($data['employee_ids']) && is_array($data['employee_ids'])) {
                foreach ($data['employee_ids'] as $eid) {
                    if ((int)$eid > 0) $ids[] = (int)$eid;
                }
            } elseif (!empty($data['employee_id']) || !empty($_GET['employee_id'])) {
                $ids[] = (int)($data['employee_id'] ?? $_GET['employee_id']);
            }

            if (empty($ids)) {
                jsonResponse('error', null, 'Thiếu danh sách giáo viên cần xóa chấm công', 400);
            }

            assertEmployeesInUserBranch($user, $ids);

            try {
                $deletedCount = 0;
                foreach ($ids as $eid) {
                    $res = $attModel->deleteDailyRecord($eid, $workDate, $mode);
                    if (!empty($res['deleted'])) {
                        $deletedCount++;
                    }
                }
                jsonResponse('success', [
                    'work_date'     => $workDate,
                    'deleted_count' => $deletedCount,
                ], $deletedCount > 0 ? 'Đã xóa chấm công ngày thành công' : 'Ngày này chưa có dữ liệu chấm công');
            } catch (Throwable $e) {
                businessOrSafeErrorResponse($e, 'Lỗi khi xóa chấm công');
            }
        }

        // Xử lý lưu hàng loạt (Batch save cả bảng ngày)
        if (!empty($data['batch']) && is_array($data['batch'])) {
            $ids = [];
            foreach ($data['batch'] as $row) {
                if (!empty($row['employee_id'])) {
                    $ids[] = (int)$row['employee_id'];
                }
            }
            assertEmployeesInUserBranch($user, $ids);

            try {
                $savedCount = 0;
                foreach ($data['batch'] as $row) {
                    if (!empty($row['employee_id']) && !empty($row['work_date'])) {
                        $attModel->saveDailyRecord($row);
                        $savedCount++;
                    }
                }
                jsonResponse('success', ['saved_count' => $savedCount], 'Đã lưu chấm công toàn bộ giáo viên thành công');
            } catch (Throwable $e) {
                businessOrSafeErrorResponse($e, 'Lỗi lưu chấm công hàng loạt');
            }
        }

        if (empty($data['employee_id']) || empty($data['work_date'])) {
            jsonResponse('error', null, 'Thiếu employee_id hoặc work_date', 400);
        }

        assertEmployeesInUserBranch($user, [(int)$data['employee_id']]);

        try {
            $saved = $attModel->saveDailyRecord($data);
            jsonResponse('success', $saved, 'Đã lưu chấm công thành công');
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi khi lưu chấm công');
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
