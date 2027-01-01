<?php
declare(strict_types=1);

/**
 * JSON RESPONSE, STRICT SAME-ORIGIN CORS, GZIP COMPRESSION & SAFE ERROR HANDLING
 * Áp dụng Chuyên đề 1, 4 & 6.
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/logger.php';
require_once __DIR__ . '/security.php';

Env::load();

if (PHP_SAPI !== 'cli') {
    SecurityHeaders::apply(true);
    RequestGuard::enforce(8388608); // Giới hạn 8MB cho upload; JSON API siết riêng ở getJsonInput()
    Env::assertSafeProductionConfig();

    // Global Exception Handler (Chuyên đề 7.2): TUYỆT ĐỐI không bao giờ lộ stack trace hay SQL ra HTTP response
    set_exception_handler(static function (Throwable $e): void {
        AppLogger::error('Uncaught API exception', [], $e);
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode([
            'status'    => 'error',
            'message'   => 'Lỗi hệ thống nội bộ. Vui lòng thử lại sau.',
            'data'      => null,
            'timestamp' => date('Y-m-d H:i:s'),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    });

    header('Content-Type: application/json; charset=utf-8');

    // Chỉ phản hồi CORS cho đúng nguồn gốc hợp lệ (loại bỏ Access-Control-Allow-Origin: *)
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    $expectedOrigin = Env::detectedOrigin();
    if ($origin !== '' && $expectedOrigin !== null && hash_equals(strtolower($expectedOrigin), strtolower($origin))) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Credentials: true');
        header('Vary: Origin');
    }

    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, X-Requested-With');

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonResponse(string $status, mixed $data = null, string $message = '', int $httpCode = 200): void {
    $payload = [
        'status'    => $status,
        'message'   => $message,
        'data'      => $data,
        'timestamp' => date('Y-m-d H:i:s'),
    ];

    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        $httpCode = 500;
        $json = '{"status":"error","message":"Lỗi mã hóa dữ liệu JSON","data":null}';
    }

    if (!headers_sent()) {
        http_response_code($httpCode);
        header('Content-Type: application/json; charset=utf-8');

        // Nén Gzip tự động khi payload > 1KB giúp giảm băng thông hosting (Chuyên đề 4)
        $acceptEnc = (string)($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '');
        if (
            strlen($json) > 1024
            && stripos($acceptEnc, 'gzip') !== false
            && function_exists('gzencode')
            && !ini_get('zlib.output_compression')
        ) {
            $compressed = @gzencode($json, 5);
            if ($compressed !== false) {
                header('Content-Encoding: gzip');
                header('Vary: Accept-Encoding, Origin');
                header('Content-Length: ' . strlen($compressed));
                echo $compressed;
                exit;
            }
        }
    }

    echo $json;
    exit;
}

/**
 * Xử lý ngoại lệ an toàn: ghi log đầy đủ ở phía server, chỉ trả thông điệp an toàn cho client.
 * Tuyệt đối không rò rỉ thông tin bảng/cột SQL hay stack trace từ PDOException!
 */
function safeErrorResponse(
    Throwable $e,
    string $publicMessage = 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.',
    int $httpCode = 500,
    array $context = []
): void {
    AppLogger::error($publicMessage, $context, $e);

    // Chuyên đề 7.2: TUYỆT ĐỐI không trả stack trace, tên bảng/cột SQL hay chi tiết lỗi nội bộ ra HTTP JSON
    jsonResponse('error', null, $publicMessage, $httpCode);
}

/**
 * Trả thông điệp lỗi nghiệp vụ an toàn (Domain/Validation Exception) nhưng chặn rò rỉ lỗi SQL.
 */
function businessOrSafeErrorResponse(
    Throwable $e,
    string $fallbackMessage = 'Không thể xử lý yêu cầu. Vui lòng thử lại.',
    int $businessHttpCode = 400
): void {
    if ($e instanceof PDOException) {
        safeErrorResponse($e, $fallbackMessage, 500);
    }
    AppLogger::warning('Business validation error', ['error' => $e->getMessage()]);
    jsonResponse('error', null, $e->getMessage(), $businessHttpCode);
}

function getJsonInput(int $maxBytes = 262144): array {
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    if (strlen($raw) > $maxBytes) {
        AppLogger::warning('JSON API payload exceeded limit', ['max_bytes' => $maxBytes]);
        jsonResponse('error', null, 'Dữ liệu JSON vượt quá kích thước cho phép.', 413);
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }
    // Chuyên đề 4.1: Kiểm duyệt XSS đệ quy cho mọi request ghi dữ liệu JSON
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if (in_array($method, ['POST', 'PUT', 'PATCH'], true)) {
        XssInputGuard::assertSafe($decoded);
    }
    return $decoded;
}
