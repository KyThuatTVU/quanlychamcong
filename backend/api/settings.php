<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../models/Setting.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

switch ($method) {
    case 'GET':
        $user = AuthHelper::requireAuth();
        AuthHelper::releaseSession();

        $branchId = AuthHelper::assertBranchAccess($user, (int)($_GET['branch_id'] ?? 1));
        try {
            $settingModel = new Setting();
            $cfg = $settingModel->getByBranch($branchId);
            jsonResponse('success', $cfg);
        } catch (Throwable $e) {
            safeErrorResponse($e, 'Không thể tải cấu hình hệ thống');
        }
        break;

    case 'POST':
        $user = AuthHelper::requireRoles(['SUPER_ADMIN', 'ADMIN_CANGLONG', 'ADMIN_TANNHUT']);
        CsrfGuard::verify();

        $data = getJsonInput();
        $branchId = AuthHelper::assertBranchAccess($user, (int)($data['branch_id'] ?? 1));
        try {
            $settingModel = new Setting();
            $settingModel->update($branchId, $data);
            jsonResponse('success', null, 'Cập nhật cấu hình thành công');
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi cập nhật cấu hình hệ thống');
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
