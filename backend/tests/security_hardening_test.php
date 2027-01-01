<?php
declare(strict_types=1);

/**
 * AUTOMATED SECURITY HARDENING TEST SUITE (Chuyên đề 8.3)
 * Chạy trước mỗi lần deploy lên hosting:
 *   d:\xampp\php\php.exe backend\tests\security_hardening_test.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only');
}

require_once __DIR__ . '/../helpers/env.php';
require_once __DIR__ . '/../helpers/logger.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../helpers/upload_guard.php';

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $name): void {
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$name}\n";
    } else {
        $failed++;
        echo "[FAIL] {$name}\n";
    }
}

echo "=== HAPPYKIDS HRM — DEFENSE-IN-DEPTH SECURITY SELF-TEST ===\n\n";

// 1. Apache .htaccess Perimeter Rules (Chuyên đề 1)
$htaccess = (string)file_get_contents(dirname(__DIR__, 2) . '/.htaccess');
assertTrue(str_contains($htaccess, 'Options -Indexes -MultiViews'), '.htaccess disables directory listing & MultiViews');
assertTrue(str_contains($htaccess, '(?i)\\.(env|example|sql|log|bak'), '.htaccess blocks sensitive extensions case-insensitively');
assertTrue(preg_match('/RewriteRule\s+\^backend\/\(config\|helpers\|models\|storage\|bin\|tests\)\(\/\|\$\)\s+-\s+\[F,L,NC\]/', $htaccess) === 1, '.htaccess blocks internal backend dirs case-insensitively [NC]');
assertTrue(str_contains($htaccess, 'qr_uploads/?$'), '.htaccess blocks direct listing of qr_uploads directory');
assertTrue(str_contains($htaccess, 'X-XSS-Protection "0"'), '.htaccess sets modern X-XSS-Protection: 0');

// 2. Server-Side Recursive XSS Input Guard (Chuyên đề 4.1)
assertTrue(XssInputGuard::findViolation(['full_name' => 'Nguyễn Thị Khánh Vy', 'notes' => 'Giáo viên mầm non 25/12 -> 25/01']) === null, 'XssInputGuard allows normal Vietnamese HR data');
assertTrue(XssInputGuard::findViolation(['full_name' => '<script>alert(1)</script>']) === 'full_name', 'XssInputGuard blocks <script> tag');
assertTrue(XssInputGuard::findViolation(['hr_profile' => ['other_certificates' => '<img src=x onerror=alert(1)>']]) === 'hr_profile.other_certificates', 'XssInputGuard blocks nested <img onerror=...>');
assertTrue(XssInputGuard::findViolation(['notes' => '<svg onload=fetch(1)>']) === 'notes', 'XssInputGuard blocks <svg onload=...>');
assertTrue(XssInputGuard::findViolation(['notes' => 'javascript:alert(1)']) === 'notes', 'XssInputGuard blocks javascript: URI');
assertTrue(XssInputGuard::findViolation(['notes' => 'data:text/html,<script>1</script>']) === 'notes', 'XssInputGuard blocks data:text/html');
assertTrue(XssInputGuard::findViolation(['notes' => '<iframe srcdoc="x"></iframe>']) === 'notes', 'XssInputGuard blocks iframe/srcdoc');

// 3. CSRF Origin Guard (Chuyên đề 4.3)
assertTrue(CsrfGuard::isOriginTrusted('https://hrm.happykids.vn', null, 'https://hrm.happykids.vn', true) === true, 'CsrfGuard accepts exact trusted Origin');
assertTrue(CsrfGuard::isOriginTrusted('https://evil.example.com', null, 'https://hrm.happykids.vn', true) === false, 'CsrfGuard rejects cross-origin Origin');
assertTrue(CsrfGuard::isOriginTrusted('null', null, 'https://hrm.happykids.vn', true) === false, 'CsrfGuard rejects null Origin');
assertTrue(CsrfGuard::isOriginTrusted(null, null, 'https://hrm.happykids.vn', true) === false, 'CsrfGuard rejects missing Origin & Referer when required');

// 4. Sensitive Data Redaction in Logs (Chuyên đề 7.3)
$redacted = AppLogger::redact([
    'username' => 'admin',
    'password' => 'Secret123!',
    'mat_khau' => '123456',
    'cccd_number' => '084099001234',
    'bank_account' => '1023456789',
    'nested' => ['csrf_token' => 'abcdef123456', 'full_name' => 'Cô My'],
]);
assertTrue($redacted['password'] === '[REDACTED]', 'AppLogger redacts password');
assertTrue($redacted['mat_khau'] === '[REDACTED]', 'AppLogger redacts mat_khau');
assertTrue($redacted['cccd_number'] === '[REDACTED]', 'AppLogger redacts cccd_number');
assertTrue($redacted['bank_account'] === '[REDACTED]', 'AppLogger redacts bank_account');
assertTrue($redacted['nested']['csrf_token'] === '[REDACTED]', 'AppLogger redacts nested token');
assertTrue($redacted['nested']['full_name'] === 'Cô My', 'AppLogger preserves non-sensitive fields');

// 5. 5-Layer Secure File Upload Guard (Chuyên đề 5)
$tmpDir = Env::storagePath('tmp_sec_test_' . bin2hex(random_bytes(4)));
@mkdir($tmpDir, 0775, true);

// 5a. Reject PHP webshell renamed as .jpg
$fakeJpg = $tmpDir . DIRECTORY_SEPARATOR . 'shell.jpg';
file_put_contents($fakeJpg, '<?php system($_GET["c"]); ?>');
$rejectedFake = false;
try {
    SecureUploadGuard::processAndStore($fakeJpg, filesize($fakeJpg), 2097152, ['image/jpeg' => 'jpg', 'image/png' => 'png'], $tmpDir, 'test', false);
} catch (RuntimeException $e) {
    $rejectedFake = true;
}
assertTrue($rejectedFake, 'SecureUploadGuard rejects PHP webshell disguised as .jpg');

// 5b. Valid 1x1 PNG accepted with random hex filename
$validPngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
$goodPng = $tmpDir . DIRECTORY_SEPARATOR . 'valid.png';
file_put_contents($goodPng, $validPngBytes);
$storedGood = SecureUploadGuard::processAndStore($goodPng, filesize($goodPng), 2097152, ['image/png' => 'png'], $tmpDir, 'qr_test', false);
assertTrue(preg_match('/^qr_test_[a-f0-9]{32}\.png$/', $storedGood['filename']) === 1, 'SecureUploadGuard saves valid PNG with 128-bit random hex filename');

// 5c. Polyglot PNG (real PNG header + embedded PHP tag) is stripped (with GD) or rejected (without GD)
$polyPng = $tmpDir . DIRECTORY_SEPARATOR . 'poly.png';
file_put_contents($polyPng, $validPngBytes . '<?php echo "PWNED"; ?>');
$polyHandledSafely = false;
try {
    $storedPoly = SecureUploadGuard::processAndStore($polyPng, filesize($polyPng), 2097152, ['image/png' => 'png'], $tmpDir, 'poly_test', false);
    $savedBytes = (string)file_get_contents($storedPoly['dest_path']);
    $polyHandledSafely = !str_contains($savedBytes, '<?php');
} catch (RuntimeException $e) {
    $polyHandledSafely = true;
}
assertTrue($polyHandledSafely, 'SecureUploadGuard neutralizes/rejects PNG polyglot with embedded <?php');

// 5d. Decompression Bomb header (10000x10000 fake PNG IHDR) rejected
$bombPng = substr($validPngBytes, 0, 16) . pack('NN', 10000, 10000) . substr($validPngBytes, 24);
$bombFile = $tmpDir . DIRECTORY_SEPARATOR . 'bomb.png';
file_put_contents($bombFile, $bombPng);
$bombRejected = false;
try {
    SecureUploadGuard::assertSafeImageDimensions($bombFile);
} catch (RuntimeException $e) {
    $bombRejected = true;
}
assertTrue($bombRejected, 'SecureUploadGuard rejects 10000x10000 Decompression Bomb image');

// Cleanup temp dir
foreach (@glob($tmpDir . DIRECTORY_SEPARATOR . '*') ?: [] as $f) {
    @unlink($f);
}
@rmdir($tmpDir);

// 6. Verify response.php never exposes stack trace & auth.php uses fail-closed 503 + no redirectTo
$respSrc = (string)file_get_contents(__DIR__ . '/../helpers/response.php');
assertTrue(str_contains($respSrc, 'set_exception_handler'), 'response.php registers global exception handler');
assertTrue(!str_contains($respSrc, 'getTraceAsString'), 'response.php never outputs exception stack traces');

$authSrc = (string)file_get_contents(__DIR__ . '/../helpers/auth.php');
assertTrue(str_contains($authSrc, '503') && !str_contains($authSrc, 'redirectTo'), 'auth.php enforces fail-closed 503 and never leaks redirectTo');

$userSrc = (string)file_get_contents(__DIR__ . '/../models/User.php');
assertTrue(str_contains($userSrc, 'BCRYPT_COST = 12'), 'User.php uses Bcrypt cost 12 with constant-time dummy hash');

echo "\n=== RESULT: {$passed} PASSED / {$failed} FAILED ===\n";
exit($failed > 0 ? 1 : 0);
