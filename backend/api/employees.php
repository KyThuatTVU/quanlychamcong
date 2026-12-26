<?php
require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../models/Employee.php';

$method = $_SERVER['REQUEST_METHOD'];
$empModel = new Employee();

switch ($method) {
    case 'GET':
        if (!empty($_GET['id'])) {
            $emp = $empModel->getById((int)$_GET['id']);
            if (!$emp) {
                jsonResponse('error', null, 'Không tìm thấy giáo viên', 404);
            }
            jsonResponse('success', $emp);
        } else {
            $branchId = (int)($_GET['branch_id'] ?? 0);
            $salaryType = $_GET['salary_type'] ?? '';
            $status = $_GET['status'] ?? '';
            $month = (int)($_GET['month'] ?? 0);
            $year = (int)($_GET['year'] ?? 0);

            // Mặc định nếu không truyền status và không truyền tháng năm thì lấy ACTIVE
            if (empty($status) && ($month <= 0 || $year <= 0)) {
                $status = 'ACTIVE';
            }

            $list = $empModel->getList($branchId, $salaryType, $status, $month, $year);
            jsonResponse('success', $list);
        }
        break;

    case 'POST':
        $data = getJsonInput();
        if (empty($data['employee_code']) || empty($data['full_name'])) {
            jsonResponse('error', null, 'Mã GV và Họ tên là bắt buộc', 400);
        }
        try {
            $id = $empModel->create($data);
            jsonResponse('success', ['id' => $id], 'Thêm hồ sơ giáo viên thành công', 201);
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi khi thêm hồ sơ: ' . $e->getMessage(), 500);
        }
        break;

    case 'PUT':
        $data = getJsonInput();
        $id = (int)($data['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse('error', null, 'Thiếu ID giáo viên cần cập nhật', 400);
        }
        try {
            $action = $_GET['action'] ?? ($data['action'] ?? '');
            if ($action === 'update_boarding_config') {
                $boardRate = array_key_exists('boarding_allowance', $data) && $data['boarding_allowance'] !== null
                    ? (float)$data['boarding_allowance']
                    : null;
                $boardBase = array_key_exists('boarding_base_salary', $data) && $data['boarding_base_salary'] !== null
                    ? (float)$data['boarding_base_salary']
                    : null;
                $hasExt = array_key_exists('has_extended_shifts', $data) && $data['has_extended_shifts'] !== null
                    ? (int)(!empty($data['has_extended_shifts']))
                    : null;
                $stdMode = array_key_exists('std_days_mode', $data) && !empty($data['std_days_mode'])
                    ? (string)$data['std_days_mode']
                    : null;
                $stdDays = array_key_exists('standard_work_days', $data) && $data['standard_work_days'] !== null && (float)$data['standard_work_days'] > 0
                    ? (float)$data['standard_work_days']
                    : null;
                $empModel->updateBoardingConfig($id, $boardRate, $hasExt, $boardBase, $stdMode, $stdDays);
                jsonResponse('success', ['id' => $id], 'Cập nhật cấu hình mở rộng ca thành công');
            }
            $empModel->update($id, $data);
            jsonResponse('success', ['id' => $id], 'Cập nhật hồ sơ giáo viên thành công');
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi khi cập nhật hồ sơ: ' . $e->getMessage(), 500);
        }
        break;

    case 'DELETE':
        $id = (int)($_GET['id'] ?? 0);
        $permanent = !empty($_GET['permanent']) && $_GET['permanent'] == '1';
        $resignedDate = !empty($_GET['resigned_date']) ? trim($_GET['resigned_date']) : null;
        if ($id <= 0) {
            jsonResponse('error', null, 'Thiếu ID giáo viên cần xóa', 400);
        }
        try {
            $empModel->delete($id, $permanent, $resignedDate);
            $msg = $permanent ? 'Đã xóa vĩnh viễn giáo viên khỏi cơ sở dữ liệu' : 'Đã chuyển trạng thái sang nghỉ việc';
            jsonResponse('success', null, $msg);
        } catch (Exception $e) {
            jsonResponse('error', null, 'Lỗi khi xóa hồ sơ: ' . $e->getMessage(), 500);
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
