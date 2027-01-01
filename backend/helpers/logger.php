<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * SAFE APPLICATION LOGGER (Chuyên đề 4 & 6)
 * - Ghi log theo ngày vào backend/storage/logs/app-YYYY-MM-DD.log.
 * - Giới hạn 2MB/ngày bảo vệ dung lượng hosting.
 * - Tự động che mờ (redact) mọi khóa nhạy cảm (password, token, secret, hash, cookie...).
 * - Không ghi đối số (args) trong stack trace.
 * - Tự dọn log cũ hơn 14 ngày theo xác suất 1/50.
 */
final class AppLogger {
    private const MAX_DAILY_BYTES = 2097152; // 2 MB
    private const RETENTION_DAYS  = 14;
    private const REDACT_PATTERN  = '/pass(word|wd)?|mat_khau|pwd|token|secret|hash|credential|authorization|cookie|session_id|api_key|private|cccd|bank_account/i';

    public static function error(string $message, array $context = [], ?Throwable $e = null): void {
        self::write('ERROR', $message, $context, $e);
    }

    public static function warning(string $message, array $context = []): void {
        self::write('WARN', $message, $context, null);
    }

    public static function info(string $message, array $context = []): void {
        self::write('INFO', $message, $context, null);
    }

    public static function redact(mixed $data, int $depth = 0): mixed {
        if ($depth > 6) {
            return '[MAX_DEPTH]';
        }
        if (is_array($data)) {
            $clean = [];
            foreach ($data as $k => $v) {
                if (is_string($k) && preg_match(self::REDACT_PATTERN, $k)) {
                    $clean[$k] = '[REDACTED]';
                } else {
                    $clean[$k] = self::redact($v, $depth + 1);
                }
            }
            return $clean;
        }
        if (is_object($data)) {
            return '[OBJECT:' . get_class($data) . ']';
        }
        if (is_string($data) && strlen($data) > 500) {
            return substr($data, 0, 500) . '...[TRUNCATED]';
        }
        return $data;
    }

    private static function write(string $level, string $message, array $context, ?Throwable $e): void {
        try {
            $dir = Env::storagePath('logs');
            $file = $dir . DIRECTORY_SEPARATOR . 'app-' . date('Y-m-d') . '.log';

            // Giới hạn kích thước log ngày (2MB) để chống tràn đĩa hosting
            if (is_file($file) && (@filesize($file) ?: 0) >= self::MAX_DAILY_BYTES) {
                return;
            }

            $record = [
                'ts'      => date('c'),
                'level'   => $level,
                'message' => $message,
                'method'  => $_SERVER['REQUEST_METHOD'] ?? PHP_SAPI,
                'uri'     => $_SERVER['REQUEST_URI'] ?? '',
                'ip'      => $_SERVER['REMOTE_ADDR'] ?? 'cli',
                'context' => self::redact($context),
            ];

            if ($e !== null) {
                $frames = [];
                foreach (array_slice($e->getTrace(), 0, 8) as $f) {
                    $frames[] = [
                        'file'     => $f['file'] ?? null,
                        'line'     => $f['line'] ?? null,
                        'function' => isset($f['class']) ? ($f['class'] . ($f['type'] ?? '::') . ($f['function'] ?? '')) : ($f['function'] ?? null),
                    ];
                }
                $record['exception'] = [
                    'class'   => get_class($e),
                    'code'    => $e->getCode(),
                    'message' => $e->getMessage(),
                    'file'    => $e->getFile(),
                    'line'    => $e->getLine(),
                    'trace'   => $frames,
                ];
            }

            $line = json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . PHP_EOL;
            if ($line !== false) {
                @file_put_contents($file, $line, FILE_APPEND | LOCK_EX);
            }

            self::maybeGc($dir);
        } catch (Throwable $ignored) {
            // Không để lỗi ghi log làm sập luồng chính
        }
    }

    private static function maybeGc(string $dir): void {
        try {
            if (random_int(1, 50) !== 1) {
                return;
            }
            $cutoff = time() - (self::RETENTION_DAYS * 86400);
            $files = @glob($dir . DIRECTORY_SEPARATOR . 'app-*.log') ?: [];
            $checked = 0;
            foreach ($files as $f) {
                if (++$checked > 100) {
                    break;
                }
                if (is_file($f) && (@filemtime($f) ?: time()) < $cutoff) {
                    @unlink($f);
                }
            }
        } catch (Throwable $ignored) {}
    }
}
