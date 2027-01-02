<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../helpers/rate_limiter.php';
require_once __DIR__ . '/../helpers/upload_guard.php';
require_once __DIR__ . '/../models/Employee.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$empModel = new Employee();

/**
 * Ngăn chặn leo thang đặc quyền (Privilege Escalation) khi tạo/sửa tài khoản kèm hồ sơ giáo viên.
 */
function sanitizeAccountFieldsByRole(array $user, array $data): array {
    $role = (string)($user['role'] ?? '');
    if ($role === 'SUPER_ADMIN') {
        return $data;
    }

    // STAFF không được phép tạo hoặc sửa tài khoản đăng nhập
    if (!in_array($role, ['ADMIN_CANGLONG', 'ADMIN_TANNHUT'], true)) {
        unset(
            $data['create_account'],
            $data['account_username'],
            $data['account_password'],
            $data['account_email'],
            $data['account_role'],
            $data['account_status']
        );
        return $data;
    }

    // Quản lý chi nhánh chỉ được gán tối đa vai trò STAFF hoặc VIEWER
    if (isset($data['account_role']) && !in_array($data['account_role'], ['STAFF', 'VIEWER'], true)) {
        $data['account_role'] = 'STAFF';
    }
    return $data;
}

const HR_DOC_ALLOWED_SLOTS = [
    'portrait'     => ['label' => 'Ảnh chân dung nhân sự', 'image_only' => true],
    'cccd_front'   => ['label' => 'CCCD mặt trước',        'image_only' => false],
    'cccd_back'    => ['label' => 'CCCD mặt sau',          'image_only' => false],
    'degree'       => ['label' => 'Bằng tốt nghiệp',       'image_only' => false],
    'certificates' => ['label' => 'Chứng chỉ chuyên môn',  'image_only' => false],
    'resume'       => ['label' => 'Sơ yếu lý lịch',        'image_only' => false],
    'health_cert'  => ['label' => 'Giấy khám sức khỏe',    'image_only' => false],
    'other_docs'   => ['label' => 'Giấy tờ bổ sung',       'image_only' => false],
];

function detectRealMime(string $tmpPath): string {
    if (function_exists('finfo_open')) {
        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo !== false) {
            $mime = (string)@finfo_file($finfo, $tmpPath);
            @finfo_close($finfo);
            if ($mime !== '') {
                return $mime;
            }
        }
    }
    $imgInfo = @getimagesize($tmpPath);
    if (is_array($imgInfo) && !empty($imgInfo['mime'])) {
        return (string)$imgInfo['mime'];
    }
    $head = @file_get_contents($tmpPath, false, null, 0, 5);
    if ($head === '%PDF-') {
        return 'application/pdf';
    }
    return '';
}

switch ($method) {
    case 'GET':
        $user = AuthHelper::requireAuth();
        AuthHelper::releaseSession();

        $action = (string)($_GET['action'] ?? '');
        if ($action === 'view_hr_doc') {
            $empId = (int)($_GET['id'] ?? 0);
            $docType = (string)($_GET['doc_type'] ?? '');
            if ($empId <= 0 || !isset(HR_DOC_ALLOWED_SLOTS[$docType])) {
                jsonResponse('error', null, 'Yêu cầu tài liệu không hợp lệ', 400);
            }
            $emp = $empModel->getById($empId);
            if (!$emp) {
                jsonResponse('error', null, 'Không tìm thấy nhân sự', 404);
            }
            AuthHelper::assertBranchAccess($user, (int)($emp['branch_id'] ?? 0));

            $docs = $empModel->getHrDocuments($empId);
            $doc = $docs[$docType] ?? null;
            if (!is_array($doc) || empty($doc['file'])) {
                http_response_code(404);
                exit('Document not found');
            }

            $baseDir = Env::storagePath('hr_docs');
            $safeName = basename((string)$doc['file']);
            $fullPath = $baseDir . DIRECTORY_SEPARATOR . $safeName;
            if (!is_file($fullPath)) {
                http_response_code(404);
                exit('Document file missing');
            }

            $mime = (string)($doc['mime'] ?? detectRealMime($fullPath) ?: 'application/octet-stream');
            $origName = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string)($doc['original_name'] ?? $safeName));

            header_remove('Content-Type');
            header('Content-Type: ' . $mime);
            header('Content-Length: ' . (string)filesize($fullPath));
            header('Content-Disposition: inline; filename="' . $origName . '"');
            header('Cache-Control: private, no-store, max-age=0');
            header('X-Content-Type-Options: nosniff');
            header("Content-Security-Policy: default-src 'none'; sandbox");
            readfile($fullPath);
            exit;
        } elseif ($action === 'get_bank_qr') {
            $empId = (int)($_GET['id'] ?? 0);
            if ($empId <= 0) {
                http_response_code(400);
                exit('Missing employee id');
            }
            $emp = $empModel->getById($empId);
            if (!$emp) {
                http_response_code(404);
                exit('Employee not found');
            }
            AuthHelper::assertBranchAccess($user, (int)($emp['branch_id'] ?? 0));

            $qrRel = trim((string)($emp['bank_qr_image'] ?? ''));
            if ($qrRel === '') {
                http_response_code(404);
                exit('QR not found');
            }
            // Nếu ảnh QR lưu trực tiếp dạng Data URI trong CSDL -> giải mã và trả ảnh ngay
            if (preg_match('#^data:(image/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\r\n]+)$#i', $qrRel, $dm)) {
                $rawBytes = base64_decode($dm[2], true);
                if ($rawBytes !== false && $rawBytes !== '') {
                    header_remove('Content-Type');
                    header('Content-Type: ' . strtolower($dm[1]));
                    header('Content-Length: ' . (string)strlen($rawBytes));
                    header('Cache-Control: private, max-age=300');
                    header('X-Content-Type-Options: nosniff');
                    echo $rawBytes;
                    exit;
                }
            }
            $safeName = basename($qrRel);
            if ($safeName === '' || $safeName === '.' || $safeName === '..') {
                http_response_code(404);
                exit('Invalid QR file');
            }

            $candidates = [
                Env::storagePath('qr_uploads') . DIRECTORY_SEPARATOR . $safeName,
                dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'frontend' . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . 'qr_uploads' . DIRECTORY_SEPARATOR . $safeName,
            ];
            $fullPath = '';
            foreach ($candidates as $cand) {
                if (is_file($cand)) {
                    $fullPath = $cand;
                    break;
                }
            }
            if ($fullPath === '') {
                http_response_code(404);
                exit('QR file missing');
            }

            $mime = SecureUploadGuard::detectRealMime($fullPath);
            if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true)) {
                $mime = 'image/jpeg';
            }

            header_remove('Content-Type');
            header('Content-Type: ' . $mime);
            header('Content-Length: ' . (string)filesize($fullPath));
            header('Content-Disposition: inline; filename="' . preg_replace('/[^a-zA-Z0-9._-]/', '_', $safeName) . '"');
            header('Cache-Control: private, max-age=300');
            header('X-Content-Type-Options: nosniff');
            readfile($fullPath);
            exit;
        } elseif ($action === 'next_code') {
            $branchId = AuthHelper::assertBranchAccess($user, (int)($_GET['branch_id'] ?? 1));
            $prefix = (string)($_GET['prefix'] ?? '');
            if ($prefix === '') {
                $prefix = Employee::inferCodePrefix(
                    (string)($_GET['position'] ?? ''),
                    (string)($_GET['department'] ?? '')
                );
            }
            try {
                $info = $empModel->generateNextEmployeeCode($branchId, $prefix);
                $altPrefix = ($info['prefix'] === 'NV') ? 'GV' : 'NV';
                $altInfo = $empModel->generateNextEmployeeCode($branchId, $altPrefix);
                $info['next_gv'] = ($info['prefix'] === 'GV') ? $info['next_code'] : $altInfo['next_code'];
                $info['next_nv'] = ($info['prefix'] === 'NV') ? $info['next_code'] : $altInfo['next_code'];
                jsonResponse('success', $info);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi tự tạo mã nhân sự');
            }
        } elseif ($action === 'preview_reorder_codes') {
            AuthHelper::requireWriteAccess();
            $reqBranchId = (int)($_GET['branch_id'] ?? 0);
            $lockedBranch = AuthHelper::getLockedBranchId($user);
            if ($lockedBranch !== null) {
                $branchId = AuthHelper::assertBranchAccess($user, $reqBranchId > 0 ? $reqBranchId : $lockedBranch);
            } else {
                $branchId = $reqBranchId;
            }
            try {
                $preview = $empModel->reorderEmployeeCodes($branchId, true);
                jsonResponse('success', $preview);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Không thể xem trước sắp xếp mã nhân sự');
            }
        } elseif (!empty($_GET['id'])) {
            $empId = (int)$_GET['id'];
            try {
                $emp = $empModel->getById($empId);
                if (!$emp) {
                    jsonResponse('error', null, 'Không tìm thấy giáo viên', 404);
                }
                AuthHelper::assertBranchAccess($user, (int)($emp['branch_id'] ?? 0));
                jsonResponse('success', $emp);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Không thể tải hồ sơ giáo viên');
            }
        } else {
            $reqBranchId = (int)($_GET['branch_id'] ?? 0);
            $lockedBranch = AuthHelper::getLockedBranchId($user);
            if ($lockedBranch !== null) {
                $branchId = AuthHelper::assertBranchAccess($user, $reqBranchId > 0 ? $reqBranchId : $lockedBranch);
            } else {
                $branchId = $reqBranchId;
            }

            $salaryType = (string)($_GET['salary_type'] ?? '');
            if ($salaryType !== '' && !in_array($salaryType, ['FIXED', 'HOURLY'], true)) {
                $salaryType = '';
            }
            $status = (string)($_GET['status'] ?? '');
            if ($status !== '' && !in_array($status, ['ACTIVE', 'INACTIVE', 'RESIGNED', 'ALL'], true)) {
                $status = '';
            }
            $month = (int)($_GET['month'] ?? 0);
            $year = (int)($_GET['year'] ?? 0);

            if ($status === '' && ($month <= 0 || $year <= 0)) {
                $status = 'ACTIVE';
            }

            try {
                $list = $empModel->getList($branchId, $salaryType, $status, $month, $year);
                jsonResponse('success', $list);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Không thể tải danh sách giáo viên');
            }
        }
        break;

    case 'POST':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        // Tải tệp hồ sơ, văn bằng & giấy tờ đính kèm (Nhóm 7) vào thư mục bảo mật backend/storage/hr_docs/
        $postAction = (string)($_GET['action'] ?? '');
        if ($postAction === 'upload_hr_doc') {
            $empId = (int)($_GET['id'] ?? ($_POST['id'] ?? 0));
            $docType = (string)($_GET['doc_type'] ?? ($_POST['doc_type'] ?? ''));
            if ($empId <= 0 || !isset(HR_DOC_ALLOWED_SLOTS[$docType])) {
                jsonResponse('error', null, 'Loại giấy tờ hoặc ID nhân sự không hợp lệ', 400);
            }
            $existing = $empModel->getById($empId);
            if (!$existing) {
                jsonResponse('error', null, 'Không tìm thấy hồ sơ nhân sự', 404);
            }
            AuthHelper::assertBranchAccess($user, (int)($existing['branch_id'] ?? 0));

            RateLimiter::enforce('upload_ip', RateLimiter::clientIp(), 30, 900, 'Quá nhiều lượt tải tệp lên. Vui lòng thử lại sau 15 phút.');

            if (empty($_FILES['doc_file']) || !is_array($_FILES['doc_file'])) {
                jsonResponse('error', null, 'Vui lòng chọn tệp để tải lên', 400);
            }

            $file = $_FILES['doc_file'];
            if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                jsonResponse('error', null, 'Lỗi tải tệp lên máy chủ (mã lỗi ' . (int)($file['error'] ?? -1) . ')', 400);
            }

            $imageOnly = !empty(HR_DOC_ALLOWED_SLOTS[$docType]['image_only']);
            $allowedMap = $imageOnly
                ? ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp']
                : ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

            $storageDir = Env::storagePath('hr_docs');
            try {
                $stored = SecureUploadGuard::processAndStore(
                    (string)($file['tmp_name'] ?? ''),
                    (int)($file['size'] ?? 0),
                    5242880, // 5MB
                    $allowedMap,
                    $storageDir,
                    "emp_{$empId}_{$docType}",
                    true
                );
            } catch (RuntimeException $e) {
                jsonResponse('error', null, $e->getMessage(), 400);
            }

            $storedName = $stored['filename'];
            $destPath   = $stored['dest_path'];
            $mime       = $stored['mime'];
            $size       = $stored['size'];

            $docs = $empModel->getHrDocuments($empId);
            // Xóa tệp cũ cùng loại nếu tồn tại
            if (!empty($docs[$docType]['file'])) {
                $oldFile = $storageDir . DIRECTORY_SEPARATOR . basename((string)$docs[$docType]['file']);
                if (is_file($oldFile)) {
                    @unlink($oldFile);
                }
            }

            $origName = trim((string)($file['name'] ?? $storedName));
            if (strlen($origName) > 120) {
                $origName = substr($origName, -120);
            }
            $docs[$docType] = [
                'file'          => $storedName,
                'original_name' => $origName,
                'mime'          => $mime,
                'size'          => $size,
                'uploaded_at'   => date('Y-m-d H:i:s'),
            ];

            try {
                $empModel->updateHrDocuments($empId, $docs);
                jsonResponse('success', [
                    'id'           => $empId,
                    'doc_type'     => $docType,
                    'document'     => $docs[$docType],
                    'hr_documents' => $docs,
                ], 'Đã tải lên ' . HR_DOC_ALLOWED_SLOTS[$docType]['label']);
            } catch (Throwable $e) {
                @unlink($destPath);
                safeErrorResponse($e, 'Lỗi lưu thông tin tệp hồ sơ');
            }
        }

        if ($postAction === 'delete_hr_doc') {
            $body = getJsonInput();
            $empId = (int)($body['id'] ?? ($_GET['id'] ?? 0));
            $docType = (string)($body['doc_type'] ?? ($_GET['doc_type'] ?? ''));
            if ($empId <= 0 || !isset(HR_DOC_ALLOWED_SLOTS[$docType])) {
                jsonResponse('error', null, 'Thiếu thông tin tệp cần xóa', 400);
            }
            $existing = $empModel->getById($empId);
            if (!$existing) {
                jsonResponse('error', null, 'Không tìm thấy nhân sự', 404);
            }
            AuthHelper::assertBranchAccess($user, (int)($existing['branch_id'] ?? 0));

            $docs = $empModel->getHrDocuments($empId);
            if (!empty($docs[$docType]['file'])) {
                $oldFile = Env::storagePath('hr_docs') . DIRECTORY_SEPARATOR . basename((string)$docs[$docType]['file']);
                if (is_file($oldFile)) {
                    @unlink($oldFile);
                }
            }
            unset($docs[$docType]);
            $empModel->updateHrDocuments($empId, $docs);
            jsonResponse('success', [
                'id'           => $empId,
                'doc_type'     => $docType,
                'hr_documents' => $docs,
            ], 'Đã xóa tệp đính kèm');
        }

        // Tải ảnh mã QR ngân hàng cho giáo viên (an toàn: kiểm tra MIME thật, giới hạn 2MB, tên file ngẫu nhiên)
        if ($postAction === 'upload_bank_qr') {
            $empId = (int)($_GET['id'] ?? ($_POST['id'] ?? 0));
            if ($empId <= 0) {
                jsonResponse('error', null, 'Thiếu ID giáo viên để tải ảnh mã QR', 400);
            }
            $existing = $empModel->getById($empId);
            if (!$existing) {
                jsonResponse('error', null, 'Không tìm thấy hồ sơ giáo viên', 404);
            }
            AuthHelper::assertBranchAccess($user, (int)($existing['branch_id'] ?? 0));

            RateLimiter::enforce('upload_ip', RateLimiter::clientIp(), 30, 900, 'Quá nhiều lượt tải ảnh lên. Vui lòng thử lại sau 15 phút.');

            if (empty($_FILES['qr_image']) || !is_array($_FILES['qr_image'])) {
                jsonResponse('error', null, 'Vui lòng chọn ảnh mã QR ngân hàng để tải lên', 400);
            }

            $file = $_FILES['qr_image'];
            if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                jsonResponse('error', null, 'Lỗi tải ảnh lên máy chủ (mã lỗi ' . (int)($file['error'] ?? -1) . ')', 400);
            }

            $allowedMimes = [
                'image/jpeg' => 'jpg',
                'image/png'  => 'png',
                'image/webp' => 'webp',
                'image/gif'  => 'gif',
            ];
            $uploadDir = Env::storagePath('qr_uploads');
            try {
                $stored = SecureUploadGuard::processAndStore(
                    (string)($file['tmp_name'] ?? ''),
                    (int)($file['size'] ?? 0),
                    2097152, // 2MB
                    $allowedMimes,
                    $uploadDir,
                    "qr_emp_{$empId}",
                    true
                );
            } catch (RuntimeException $e) {
                jsonResponse('error', null, $e->getMessage(), 400);
            }

            $filename = $stored['filename'];
            $destPath = $stored['dest_path'];
            $storedMime = (string)($stored['mime'] ?? 'image/png');
            $relPath  = 'storage/qr_uploads/' . $filename;

            // Ưu tiên lưu trực tiếp ảnh QR đã qua kiểm duyệt 5 lớp dạng Data URI vào CSDL (chống mất file / lỗi quyền trên shared hosting)
            $savedValue = $relPath;
            $rawBytes = @file_get_contents($destPath);
            $storedInDb = false;
            if (is_string($rawBytes) && $rawBytes !== '' && strlen($rawBytes) <= 450000) {
                $dataUri = 'data:' . $storedMime . ';base64,' . base64_encode($rawBytes);
                try {
                    $empModel->updateBankQrImage($empId, $dataUri);
                    $savedValue = $dataUri;
                    $storedInDb = true;
                    // Đã lưu gọn an toàn trong CSDL -> xóa file tạm trên đĩa
                    @unlink($destPath);
                } catch (Throwable $dbErr) {
                    // Fallback: nếu hosting chặn ALTER TABLE giữ nguyên VARCHAR(255) -> lưu đường dẫn file
                    $storedInDb = false;
                }
            }

            if (!$storedInDb) {
                try {
                    $empModel->updateBankQrImage($empId, $relPath);
                    $savedValue = $relPath;
                } catch (Throwable $e) {
                    @unlink($destPath);
                    safeErrorResponse($e, 'Lỗi lưu ảnh mã QR vào CSDL');
                }
            }

            // Dọn ảnh QR cũ dạng file đĩa nếu có (không xóa file mới nếu đang dùng fallback đĩa)
            $oldRel = trim((string)($existing['bank_qr_image'] ?? ''));
            if ($oldRel !== '' && !str_starts_with($oldRel, 'data:')) {
                $oldBase = basename($oldRel);
                if ($oldBase !== '' && ($storedInDb || $oldBase !== $filename)) {
                    $oldPaths = [
                        $uploadDir . DIRECTORY_SEPARATOR . $oldBase,
                        dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'frontend' . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . 'qr_uploads' . DIRECTORY_SEPARATOR . $oldBase,
                    ];
                    foreach ($oldPaths as $op) {
                        if (is_file($op)) {
                            @unlink($op);
                        }
                    }
                }
            }

            jsonResponse('success', [
                'id'            => $empId,
                'bank_qr_image' => $savedValue,
                'stored_in_db'  => $storedInDb,
            ], 'Đã lưu ảnh mã QR ngân hàng thành công');
        }

        if ($postAction === 'reorder_codes') {
            $body = getJsonInput();
            $reqBranchId = (int)($body['branch_id'] ?? ($_GET['branch_id'] ?? 0));
            $lockedBranch = AuthHelper::getLockedBranchId($user);
            if ($lockedBranch !== null) {
                $branchId = AuthHelper::assertBranchAccess($user, $reqBranchId > 0 ? $reqBranchId : $lockedBranch);
            } else {
                $branchId = $reqBranchId;
            }
            try {
                $result = $empModel->reorderEmployeeCodes($branchId, false);
                $msg = $result['changed_count'] > 0
                    ? "Đã sắp xếp chuẩn hóa {$result['changed_count']} mã nhân sự thành công"
                    : 'Tất cả mã nhân sự đã liên tục, không cần thay đổi';
                jsonResponse('success', $result, $msg);
            } catch (Throwable $e) {
                safeErrorResponse($e, 'Lỗi khi sắp xếp lại mã nhân sự');
            }
        }

        $data = getJsonInput();
        if (empty(trim((string)($data['full_name'] ?? '')))) {
            jsonResponse('error', null, 'Họ và tên nhân sự là bắt buộc', 400);
        }

        $branchId = AuthHelper::assertBranchAccess($user, (int)($data['branch_id'] ?? 1));
        $data['branch_id'] = $branchId;
        $data = sanitizeAccountFieldsByRole($user, $data);

        try {
            if (empty(trim((string)($data['employee_code'] ?? '')))) {
                $prefix = !empty($data['code_prefix'])
                    ? (string)$data['code_prefix']
                    : Employee::inferCodePrefix((string)($data['position'] ?? ''), (string)($data['department'] ?? ''));
                $gen = $empModel->generateNextEmployeeCode($branchId, $prefix);
                $data['employee_code'] = $gen['next_code'];
            }
            $id = $empModel->create($data);
            jsonResponse('success', [
                'id'            => $id,
                'employee_code' => trim((string)$data['employee_code'])
            ], 'Thêm hồ sơ nhân sự thành công', 201);
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi khi thêm hồ sơ nhân sự');
        }
        break;

    case 'PUT':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $data = getJsonInput();
        $id = (int)($data['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse('error', null, 'Thiếu ID giáo viên cần cập nhật', 400);
        }

        $existing = $empModel->getById($id);
        if (!$existing) {
            jsonResponse('error', null, 'Không tìm thấy giáo viên cần cập nhật', 404);
        }
        // Chống IDOR xuyên chi nhánh
        AuthHelper::assertBranchAccess($user, (int)($existing['branch_id'] ?? 0));
        if (isset($data['branch_id'])) {
            $data['branch_id'] = AuthHelper::assertBranchAccess($user, (int)$data['branch_id']);
        }
        $data = sanitizeAccountFieldsByRole($user, $data);

        try {
            $action = (string)($_GET['action'] ?? ($data['action'] ?? ''));
            if ($action === 'update_bank_info') {
                $bankName    = trim((string)($data['bank_name'] ?? ''));
                $bankAccount = trim((string)($data['bank_account'] ?? ''));
                $bankOwner   = trim((string)($data['bank_owner'] ?? ''));
                $removeQr    = !empty($data['remove_qr_image']);

                if ($removeQr) {
                    $oldRel = trim((string)($existing['bank_qr_image'] ?? ''));
                    if ($oldRel !== '') {
                        $oldBase = basename($oldRel);
                        foreach ([
                            Env::storagePath('qr_uploads') . DIRECTORY_SEPARATOR . $oldBase,
                            dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'frontend' . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . 'qr_uploads' . DIRECTORY_SEPARATOR . $oldBase,
                        ] as $oldFull) {
                            if (is_file($oldFull)) {
                                @unlink($oldFull);
                            }
                        }
                    }
                    $empModel->updateBankInfo($id, $bankName, $bankAccount, $bankOwner, null, true);
                } else {
                    $empModel->updateBankInfo($id, $bankName, $bankAccount, $bankOwner, null, false);
                }

                jsonResponse('success', [
                    'id'            => $id,
                    'bank_name'     => $bankName,
                    'bank_account'  => preg_replace('/\s+/', '', $bankAccount),
                    'bank_owner'    => $bankOwner,
                    'bank_qr_image' => $removeQr ? null : ($existing['bank_qr_image'] ?? null),
                ], 'Đã lưu thông tin ngân hàng nhận lương');
            }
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
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi khi cập nhật hồ sơ giáo viên');
        }
        break;

    case 'DELETE':
        $user = AuthHelper::requireWriteAccess();
        CsrfGuard::verify();

        $id = (int)($_GET['id'] ?? 0);
        $permanent = !empty($_GET['permanent']) && $_GET['permanent'] == '1';
        $resignedDate = !empty($_GET['resigned_date']) ? trim((string)$_GET['resigned_date']) : null;
        if ($id <= 0) {
            jsonResponse('error', null, 'Thiếu ID giáo viên cần xóa', 400);
        }

        // Xóa vĩnh viễn chỉ cho phép Quản trị viên (SUPER_ADMIN / Quản lý chi nhánh)
        if ($permanent && !in_array($user['role'] ?? '', ['SUPER_ADMIN', 'ADMIN_CANGLONG', 'ADMIN_TANNHUT'], true)) {
            jsonResponse('error', null, 'Chỉ quản trị viên mới được phép xóa vĩnh viễn hồ sơ nhân sự.', 403);
        }

        $existing = $empModel->getById($id);
        if (!$existing) {
            jsonResponse('error', null, 'Không tìm thấy giáo viên cần xóa', 404);
        }
        AuthHelper::assertBranchAccess($user, (int)($existing['branch_id'] ?? 0));

        try {
            $empModel->delete($id, $permanent, $resignedDate);
            $msg = $permanent ? 'Đã xóa vĩnh viễn giáo viên khỏi cơ sở dữ liệu' : 'Đã chuyển trạng thái sang nghỉ việc';
            jsonResponse('success', null, $msg);
        } catch (Throwable $e) {
            businessOrSafeErrorResponse($e, 'Lỗi khi xóa hồ sơ giáo viên');
        }
        break;

    default:
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
