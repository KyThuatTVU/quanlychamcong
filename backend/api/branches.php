<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../models/Branch.php';

$user = AuthHelper::requireAuth();
AuthHelper::releaseSession();

try {
    $branchModel = new Branch();
    $branches = $branchModel->getAll();

    // Cô lập chi nhánh nếu tài khoản bị giới hạn trong 1 chi nhánh
    $lockedBranchId = AuthHelper::getLockedBranchId($user);
    if ($lockedBranchId !== null) {
        $branches = array_values(array_filter(
            $branches,
            static fn(array $b): bool => (int)($b['id'] ?? 0) === $lockedBranchId
        ));
    }

    jsonResponse('success', $branches);
} catch (Throwable $e) {
    safeErrorResponse($e, 'Không thể tải danh sách chi nhánh');
}
