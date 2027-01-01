<?php
declare(strict_types=1);

require_once __DIR__ . '/logger.php';

/**
 * 5-LAYER SECURE FILE UPLOAD PIPELINE (Chuyên đề 5 — Defense-in-Depth Playbook)
 * Chống Webshell, Polyglot Image, Path Traversal, Double Extension & Decompression Bomb:
 *   Lớp 1: Kiểm tra trạng thái upload hợp lệ + giới hạn dung lượng chặt chẽ.
 *   Lớp 2: Xác minh MIME thực tế bằng finfo + magic bytes (không tin $_FILES['type'] hay tên tệp).
 *   Lớp 3: Chống Decompression Bomb (tối đa 20 Megapixel, cạnh tối đa 8000px).
 *   Lớp 4: Sinh tên tệp ngẫu nhiên 128-bit crypto hex + đuôi mở rộng suy từ định dạng thật.
 *   Lớp 5: Re-encode ảnh qua GD (tước sạch EXIF GPS & phá hủy mã độc polyglot nhúng trong ảnh),
 *          kèm bộ quét chữ ký polyglot dự phòng khi máy chủ chưa bật extension GD, và đặt quyền 0644.
 */
final class SecureUploadGuard {
    public const MAX_IMAGE_PIXELS = 20000000; // 20 Megapixel
    public const MAX_IMAGE_SIDE   = 8000;     // 8000 px
    public const TARGET_MAX_SIDE  = 1920;     // Giới hạn kích thước sau re-encode

    private const POLYGLOT_SIGNATURES = [
        '/<\?php\b/i',
        '/<\?=/i',
        '/<\s*script\b/i',
        '/\b(eval|assert|system|shell_exec|passthru|proc_open|popen)\s*\(/i',
    ];

    /**
     * Phát hiện MIME thật bằng magic bytes + getimagesize + finfo (ổn định trên cả Windows XAMPP & Linux Hosting)
     */
    public static function detectRealMime(string $filePath): string {
        if (!is_file($filePath)) {
            return '';
        }

        // 1. Kiểm tra chữ ký PDF chuẩn (%PDF-)
        $head = @file_get_contents($filePath, false, null, 0, 16);
        if (is_string($head) && str_starts_with($head, '%PDF-')) {
            return 'application/pdf';
        }

        // 2. Kiểm tra chữ ký ảnh nhị phân chuẩn qua getimagesize (built-in PHP core)
        $img = @getimagesize($filePath);
        if (is_array($img) && !empty($img['mime'])) {
            $imgMime = strtolower(trim((string)$img['mime']));
            if ($imgMime === 'image/x-png') $imgMime = 'image/png';
            if ($imgMime === 'image/pjpeg') $imgMime = 'image/jpeg';
            return $imgMime;
        }

        // 3. Fallback qua finfo
        if (function_exists('finfo_open')) {
            $fi = @finfo_open(FILEINFO_MIME_TYPE);
            if ($fi) {
                $detected = @finfo_file($fi, $filePath);
                @finfo_close($fi);
                if (is_string($detected) && $detected !== '') {
                    $mime = strtolower(trim($detected));
                    if ($mime === 'image/x-png') $mime = 'image/png';
                    if ($mime === 'image/pjpeg') $mime = 'image/jpeg';
                    return $mime;
                }
            }
        }
        return '';
    }

    /**
     * Kiểm tra kích thước ảnh thực chống Decompression Bomb (Lớp 3)
     * @return array{width:int,height:int,mime:string}
     */
    public static function assertSafeImageDimensions(string $filePath): array {
        $info = @getimagesize($filePath);
        if (!is_array($info) || empty($info[0]) || empty($info[1]) || empty($info['mime'])) {
            throw new RuntimeException('Tệp ảnh không hợp lệ hoặc bị hỏng cấu trúc.');
        }
        $width = (int)$info[0];
        $height = (int)$info[1];
        if ($width <= 0 || $height <= 0 || $width > self::MAX_IMAGE_SIDE || $height > self::MAX_IMAGE_SIDE) {
            throw new RuntimeException('Kích thước ảnh vượt quá giới hạn an toàn (tối đa 8000px mỗi cạnh).');
        }
        if (($width * $height) > self::MAX_IMAGE_PIXELS) {
            throw new RuntimeException('Độ phân giải ảnh vượt quá giới hạn 20 Megapixel (chống bom giải nén).');
        }
        return [
            'width'  => $width,
            'height' => $height,
            'mime'   => strtolower((string)$info['mime']),
        ];
    }

    /**
     * Quét chữ ký mã độc polyglot (chống ảnh/PDF chứa mã PHP/Script ẩn)
     */
    public static function assertNoPolyglotPayload(string $filePath): void {
        $raw = @file_get_contents($filePath);
        if (!is_string($raw)) {
            throw new RuntimeException('Không thể đọc tệp tải lên để kiểm tra an toàn.');
        }
        foreach (self::POLYGLOT_SIGNATURES as $pattern) {
            if (preg_match($pattern, $raw) === 1) {
                AppLogger::warning('Polyglot webshell/script signature rejected on upload');
                throw new RuntimeException('Tệp tải lên chứa nội dung mã thực thi không an toàn và đã bị chặn.');
            }
        }
    }

    /**
     * Xử lý & lưu tệp tải lên an toàn 5 lớp.
     *
     * @param string $tmpPath       Đường dẫn tệp tạm (hoặc tệp test khi CLI)
     * @param int    $size          Dung lượng tệp (bytes)
     * @param int    $maxBytes      Giới hạn dung lượng cho phép
     * @param array  $allowedMap    ['image/jpeg' => 'jpg', ...]
     * @param string $destDir       Thư mục lưu đích
     * @param string $namePrefix    Tiền tố tên tệp ngẫu nhiên (VD: 'qr_emp_12')
     * @param bool   $requireUploadedFile  Bắt buộc is_uploaded_file() (tắt khi unit test CLI)
     * @return array{filename:string,dest_path:string,mime:string,size:int,reencoded:bool}
     */
    public static function processAndStore(
        string $tmpPath,
        int $size,
        int $maxBytes,
        array $allowedMap,
        string $destDir,
        string $namePrefix,
        bool $requireUploadedFile = true
    ): array {
        // Lớp 1: Kiểm tra tệp tải lên & hạn mức dung lượng
        if ($size <= 0 || $size > $maxBytes) {
            $mb = round($maxBytes / 1048576, 1);
            throw new RuntimeException("Tệp vượt quá giới hạn {$mb}MB. Vui lòng chọn tệp nhẹ hơn.");
        }
        if ($requireUploadedFile && !is_uploaded_file($tmpPath)) {
            throw new RuntimeException('Tệp tải lên không hợp lệ.');
        }

        // Lớp 2: Xác minh MIME thật từ nội dung tệp
        $mime = self::detectRealMime($tmpPath);
        if (!isset($allowedMap[$mime])) {
            throw new RuntimeException('Định dạng tệp thực tế không được hỗ trợ.');
        }

        if (!is_dir($destDir) && !@mkdir($destDir, 0775, true)) {
            throw new RuntimeException('Không thể khởi tạo thư mục lưu trữ tệp trên máy chủ.');
        }

        $safePrefix = preg_replace('/[^a-zA-Z0-9_-]/', '_', $namePrefix) ?: 'file';
        $randomHex = bin2hex(random_bytes(16)); // Lớp 4: 128-bit random filename

        // Nhánh PDF (Hồ sơ nhân sự Nhóm 7)
        if ($mime === 'application/pdf') {
            $head = @file_get_contents($tmpPath, false, null, 0, 8);
            if (!is_string($head) || !str_starts_with($head, '%PDF-')) {
                throw new RuntimeException('Tệp PDF không đúng cấu trúc chuẩn.');
            }
            self::assertNoPolyglotPayload($tmpPath);

            $filename = "{$safePrefix}_{$randomHex}.pdf";
            $destPath = rtrim($destDir, '/\\') . DIRECTORY_SEPARATOR . $filename;
            $saved = $requireUploadedFile ? @move_uploaded_file($tmpPath, $destPath) : @copy($tmpPath, $destPath);
            if (!$saved) {
                throw new RuntimeException('Không thể lưu tệp PDF trên máy chủ.');
            }
            @chmod($destPath, 0644);
            return [
                'filename'  => $filename,
                'dest_path' => $destPath,
                'mime'      => 'application/pdf',
                'size'      => (int)(@filesize($destPath) ?: $size),
                'reencoded' => false,
            ];
        }

        // Nhánh ẢNH (Lớp 3: Chống Decompression Bomb)
        $imgMeta = self::assertSafeImageDimensions($tmpPath);
        if (!isset($allowedMap[$imgMeta['mime']])) {
            throw new RuntimeException('Định dạng ảnh thực tế không khớp danh sách cho phép.');
        }
        $mime = $imgMeta['mime'];
        $ext = $allowedMap[$mime];
        $filename = "{$safePrefix}_{$randomHex}.{$ext}";
        $destPath = rtrim($destDir, '/\\') . DIRECTORY_SEPARATOR . $filename;

        // Lớp 5: Re-encode ảnh qua GD để tước EXIF & phá hủy hoàn toàn payload polyglot
        $reencoded = false;
        if (extension_loaded('gd')) {
            $reencoded = self::reencodeImageWithGd($tmpPath, $destPath, $mime, $imgMeta['width'], $imgMeta['height']);
        }

        if (!$reencoded) {
            // Máy chủ chưa bật GD -> quét polyglot nghiêm ngặt trước khi lưu
            self::assertNoPolyglotPayload($tmpPath);
            $saved = $requireUploadedFile ? @move_uploaded_file($tmpPath, $destPath) : @copy($tmpPath, $destPath);
            if (!$saved) {
                throw new RuntimeException('Không thể lưu tệp ảnh trên máy chủ.');
            }
        }

        @chmod($destPath, 0644);

        return [
            'filename'  => $filename,
            'dest_path' => $destPath,
            'mime'      => $mime,
            'size'      => (int)(@filesize($destPath) ?: $size),
            'reencoded' => $reencoded,
        ];
    }

    private static function reencodeImageWithGd(string $srcPath, string $destPath, string $mime, int $w, int $h): bool {
        $src = match ($mime) {
            'image/jpeg' => function_exists('imagecreatefromjpeg') ? @imagecreatefromjpeg($srcPath) : false,
            'image/png'  => function_exists('imagecreatefrompng') ? @imagecreatefrompng($srcPath) : false,
            'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($srcPath) : false,
            'image/gif'  => function_exists('imagecreatefromgif') ? @imagecreatefromgif($srcPath) : false,
            default      => false,
        };
        if (!$src) {
            return false;
        }

        $targetW = $w;
        $targetH = $h;
        if ($w > self::TARGET_MAX_SIDE || $h > self::TARGET_MAX_SIDE) {
            $ratio = min(self::TARGET_MAX_SIDE / $w, self::TARGET_MAX_SIDE / $h);
            $targetW = max(1, (int)round($w * $ratio));
            $targetH = max(1, (int)round($h * $ratio));
        }

        $canvas = imagecreatetruecolor($targetW, $targetH);
        if (!$canvas) {
            imagedestroy($src);
            return false;
        }

        if ($mime === 'image/png' || $mime === 'image/webp') {
            imagealphablending($canvas, false);
            imagesavealpha($canvas, true);
            $transparent = imagecolorallocatealpha($canvas, 0, 0, 0, 127);
            imagefilledrectangle($canvas, 0, 0, $targetW, $targetH, $transparent);
        }

        imagecopyresampled($canvas, $src, 0, 0, 0, 0, $targetW, $targetH, $w, $h);
        imagedestroy($src);

        $ok = match ($mime) {
            'image/jpeg' => imagejpeg($canvas, $destPath, 84),
            'image/png'  => imagepng($canvas, $destPath, 7),
            'image/webp' => function_exists('imagewebp') ? imagewebp($canvas, $destPath, 84) : false,
            'image/gif'  => imagegif($canvas, $destPath),
            default      => false,
        };

        imagedestroy($canvas);
        return (bool)$ok;
    }
}
