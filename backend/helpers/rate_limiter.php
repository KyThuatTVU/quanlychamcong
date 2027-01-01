<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/logger.php';

/**
 * FAIL-CLOSED FILE-BASED RATE LIMITER (Chuyên đề 1, 4 & 6)
 * - Dùng flock(LOCK_EX) chống race condition khi nhiều request gửi đồng thời.
 * - Hỗ trợ đa tầng: theo IP + theo tài khoản (username/email).
 * - Trả về HTTP 429 Too Many Requests + header Retry-After khi vượt ngưỡng.
 * - Fail-closed: nếu không thể khóa/ghi trạng thái, chặn an toàn thay vì mở toang.
 */
final class RateLimiter {
    private static ?string $storeDir = null;

    public static function setDirectory(string $dir): void {
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        self::$storeDir = $dir;
    }

    private static function dir(): string {
        if (self::$storeDir !== null) {
            return self::$storeDir;
        }
        return Env::storagePath('ratelimit');
    }

    public static function clientIp(): string {
        if (Env::bool('TRUST_PROXY', false)) {
            $xff = trim((string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''));
            if ($xff !== '') {
                $first = trim(explode(',', $xff)[0]);
                if (filter_var($first, FILTER_VALIDATE_IP)) {
                    return $first;
                }
            }
        }
        $ip = trim((string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'));
        return $ip !== '' ? $ip : '127.0.0.1';
    }

    private static function bucketFile(string $scope, string $identifier): string {
        $key = $scope . '|' . strtolower(trim($identifier));
        return self::dir() . DIRECTORY_SEPARATOR . 'rl_' . hash('sha256', $key) . '.json';
    }

    /**
     * Ghi nhận 1 lần thử và kiểm tra giới hạn.
     * @return array{allowed:bool, remaining:int, retry_after:int, count:int}
     */
    public static function hit(string $scope, string $identifier, int $maxAttempts, int $windowSeconds): array {
        $file = self::bucketFile($scope, $identifier);
        $now = time();

        $fp = @fopen($file, 'c+');
        if ($fp === false) {
            AppLogger::warning('RateLimiter fail-closed: cannot open bucket file', ['scope' => $scope]);
            return ['allowed' => false, 'remaining' => 0, 'retry_after' => max(10, $windowSeconds), 'count' => $maxAttempts];
        }

        if (!@flock($fp, LOCK_EX)) {
            @fclose($fp);
            AppLogger::warning('RateLimiter fail-closed: cannot lock bucket file', ['scope' => $scope]);
            return ['allowed' => false, 'remaining' => 0, 'retry_after' => max(10, $windowSeconds), 'count' => $maxAttempts];
        }

        try {
            $raw = stream_get_contents($fp);
            $data = ($raw !== false && $raw !== '') ? json_decode($raw, true) : null;
            $timestamps = (is_array($data) && isset($data['hits']) && is_array($data['hits'])) ? $data['hits'] : [];

            // Giữ lại các hit còn nằm trong cửa sổ sliding window
            $cutoff = $now - $windowSeconds;
            $validHits = [];
            foreach ($timestamps as $ts) {
                $t = (int)$ts;
                if ($t > $cutoff) {
                    $validHits[] = $t;
                }
            }

            if (count($validHits) >= $maxAttempts) {
                $oldest = min($validHits);
                $retryAfter = max(1, ($oldest + $windowSeconds) - $now);
                return [
                    'allowed'     => false,
                    'remaining'   => 0,
                    'retry_after' => $retryAfter,
                    'count'       => count($validHits),
                ];
            }

            $validHits[] = $now;
            $encoded = json_encode(['hits' => $validHits, 'updated_at' => $now]);

            rewind($fp);
            ftruncate($fp, 0);
            if ($encoded !== false) {
                fwrite($fp, $encoded);
            }
            fflush($fp);

            self::maybeGc();

            return [
                'allowed'     => true,
                'remaining'   => max(0, $maxAttempts - count($validHits)),
                'retry_after' => 0,
                'count'       => count($validHits),
            ];
        } finally {
            @flock($fp, LOCK_UN);
            @fclose($fp);
        }
    }

    public static function clear(string $scope, string $identifier): void {
        $file = self::bucketFile($scope, $identifier);
        if (is_file($file)) {
            @unlink($file);
        }
    }

    /**
     * Chặn ngay với HTTP 429 + Retry-After nếu vượt quá giới hạn.
     */
    public static function enforce(
        string $scope,
        string $identifier,
        int $maxAttempts,
        int $windowSeconds,
        string $message = 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'
    ): void {
        $res = self::hit($scope, $identifier, $maxAttempts, $windowSeconds);
        if (!$res['allowed']) {
            $retry = (int)$res['retry_after'];
            if (!headers_sent()) {
                header('Retry-After: ' . $retry);
                header('X-RateLimit-Remaining: 0');
            }
            AppLogger::warning('Rate limit exceeded', [
                'scope'       => $scope,
                'retry_after' => $retry,
                'count'       => $res['count'],
            ]);
            if (function_exists('jsonResponse')) {
                jsonResponse('error', ['retry_after' => $retry], $message . " (Thử lại sau {$retry} giây)", 429);
            }
            http_response_code(429);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'status'  => 'error',
                'message' => $message,
                'data'    => ['retry_after' => $retry],
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    private static function maybeGc(): void {
        try {
            if (random_int(1, 40) !== 1) {
                return;
            }
            $dir = self::dir();
            $files = @glob($dir . DIRECTORY_SEPARATOR . 'rl_*.json') ?: [];
            $cutoff = time() - 86400;
            $checked = 0;
            foreach ($files as $f) {
                if (++$checked > 150) {
                    break;
                }
                if (is_file($f) && (@filemtime($f) ?: time()) < $cutoff) {
                    @unlink($f);
                }
            }
        } catch (Throwable $ignored) {}
    }
}
