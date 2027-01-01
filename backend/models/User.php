<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/google.php';

class User {
    private PDO $db;

    public function __construct() {
        $this->db = Database::getConnection();
        $this->ensureSchema();
    }

    private function ensureSchema(): void {
        static $checked = false;
        if ($checked) return;
        $checked = true;

        try {
            $cols = $this->db->query("SHOW COLUMNS FROM users")->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array('employee_id', $cols)) {
                $this->db->exec("ALTER TABLE users ADD COLUMN employee_id INT NULL AFTER branch_id");
                $this->db->exec("ALTER TABLE users ADD INDEX idx_user_employee (employee_id)");
            }
        } catch (Throwable $e) {}
    }

    /**
     * Xác thực khi đăng nhập Google:
     * - Chỉ Admin trong $DEFAULT_ADMIN_EMAILS hoặc tài khoản ĐÃ ĐƯỢC ADMIN TẠO TRƯỚC mới được phép vào.
     * - Tuyệt đối không tự động cho bất kỳ tài khoản lạ nào đăng nhập vào hệ thống.
     */
    public function findOrCreateFromGoogle(array $googleData): array {
        global $DEFAULT_ADMIN_EMAILS;
        $email = strtolower(trim($googleData['email'] ?? ''));
        $googleId = $googleData['google_id'] ?? null;
        $name = trim($googleData['name'] ?? '');
        $avatar = $googleData['avatar'] ?? null;

        if (empty($email)) {
            throw new Exception('Không tìm thấy thông tin email từ Google.');
        }

        // 1. Kiểm tra xem đã có user với email này trong hệ thống chưa
        $stmt = $this->db->prepare("SELECT * FROM users WHERE email = :email LIMIT 1");
        $stmt->execute([':email' => $email]);
        $user = $stmt->fetch();

        if ($user) {
            if (($user['status'] ?? '') === 'BLOCKED') {
                throw new Exception('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.');
            }

            // Đồng bộ quyền: Nếu là email admin chính thức thì luôn là SUPER_ADMIN
            $role = in_array($email, $DEFAULT_ADMIN_EMAILS) ? 'SUPER_ADMIN' : $user['role'];

            // Cập nhật google_id, avatar, role và last_login
            $upd = $this->db->prepare("
                UPDATE users 
                SET google_id = :google_id, avatar = :avatar, name = :name, role = :role, last_login = NOW() 
                WHERE id = :id
            ");
            $upd->execute([
                ':google_id' => $googleId,
                ':avatar' => $avatar ?: $user['avatar'],
                ':name' => !empty($user['name']) ? $user['name'] : $name,
                ':role' => $role,
                ':id' => $user['id']
            ]);
            $user['role'] = $role;
            $user['avatar'] = $avatar ?: $user['avatar'];
            $user['last_login'] = date('Y-m-d H:i:s');
            unset($user['password']);
            return $user;
        }

        // 2. Nếu chưa có trong hệ thống: CHỈ CHO PHÉP nếu nằm trong danh sách Admin chính thức
        if (in_array($email, $DEFAULT_ADMIN_EMAILS)) {
            $ins = $this->db->prepare("
                INSERT INTO users (google_id, email, name, avatar, role, status, last_login, created_at)
                VALUES (:google_id, :email, :name, :avatar, 'SUPER_ADMIN', 'ACTIVE', NOW(), NOW())
            ");
            $ins->execute([
                ':google_id' => $googleId,
                ':email' => $email,
                ':name' => $name,
                ':avatar' => $avatar
            ]);

            $newId = (int)$this->db->lastInsertId();
            return $this->getById($newId);
        }

        // 3. Tài khoản Google lạ chưa được phân quyền -> CHẶN ĐĂNG NHẬP!
        throw new Exception("Tài khoản Google ({$email}) chưa được cấp quyền truy cập hệ thống. Vui lòng liên hệ Quản trị viên để được cấp tài khoản.");
    }

    // Bcrypt cost 12 + hash giả đồng bộ cost 12 để cân bằng thời gian phản hồi (Chuyên đề 2.2)
    private const BCRYPT_COST = 12;
    private const DUMMY_PASSWORD_HASH = '$2y$12$8u4C2x9V1zK7mN3pQ6rS8uJ9kL2mN4pQ6rS8tU0vW2xY4zA6bC8dE';

    /**
     * Xác thực tài khoản bằng Tên đăng nhập / Email và Mật khẩu (trả kèm password_hash để tạo fingerprint)
     */
    public function authenticateWithHash(string $login, string $password): ?array {
        $login = trim($login);
        if ($login === '' || $password === '') {
            return null;
        }

        $stmt = $this->db->prepare("
            SELECT u.*, b.name AS branch_name
            FROM users u
            LEFT JOIN branches b ON u.branch_id = b.id
            WHERE (u.email = :login1 OR u.username = :login2)
            LIMIT 1
        ");
        $stmt->execute([
            ':login1' => $login,
            ':login2' => $login
        ]);
        $user = $stmt->fetch();

        if (!$user || empty($user['password'])) {
            // Thực thi password_verify giả cùng cost 12 để chống Timing Attack / User Enumeration
            password_verify($password, self::DUMMY_PASSWORD_HASH);
            return null;
        }

        $storedHash = (string)$user['password'];
        $matched = password_verify($password, $storedHash);
        if (!$matched && hash_equals($storedHash, $password)) {
            // Tự động nâng cấp sang bcrypt cost 12 nếu dữ liệu cũ lưu chuỗi gốc
            $storedHash = password_hash($password, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST]);
            $upd = $this->db->prepare("UPDATE users SET password = :pwd WHERE id = :id");
            $upd->execute([':pwd' => $storedHash, ':id' => $user['id']]);
            $matched = true;
        }

        if (!$matched) {
            return null;
        }

        if (($user['status'] ?? '') === 'BLOCKED') {
            return ['user' => ['status' => 'BLOCKED'], 'password_hash' => ''];
        }

        // Rehash tự động nếu cost thấp hơn 12 hoặc thuật toán được nâng cấp
        if (password_needs_rehash($storedHash, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST])) {
            $storedHash = password_hash($password, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST]);
            $updHash = $this->db->prepare("UPDATE users SET password = :pwd WHERE id = :id");
            $updHash->execute([':pwd' => $storedHash, ':id' => $user['id']]);
        }

        // Cập nhật thời điểm đăng nhập cuối
        $upd = $this->db->prepare("UPDATE users SET last_login = NOW() WHERE id = :id");
        $upd->execute([':id' => $user['id']]);

        unset($user['password']);
        return [
            'user'          => $user,
            'password_hash' => $storedHash,
        ];
    }

    /**
     * Xác thực tài khoản bằng Tên đăng nhập / Email và Mật khẩu (tương thích ngược)
     */
    public function authenticate(string $login, string $password): ?array {
        $res = $this->authenticateWithHash($login, $password);
        return $res ? $res['user'] : null;
    }

    /**
     * Tạo tài khoản mới có mật khẩu
     */
    public function createAccount(array $data, ?array $currentUser = null): array {
        // Chỉ SUPER_ADMIN mới có quyền tạo tài khoản
        if ($currentUser && ($currentUser['role'] ?? '') !== 'SUPER_ADMIN') {
            throw new Exception('Bạn không có quyền thêm tài khoản. Chỉ Quản Trị Viên Toàn Quyền mới được thực hiện.');
        }

        $username = trim($data['username'] ?? '');
        $email = strtolower(trim($data['email'] ?? ''));
        $name = trim($data['name'] ?? '');
        $password = trim($data['password'] ?? '');
        $role = trim($data['role'] ?? 'STAFF');
        $branchId = !empty($data['branch_id']) ? (int)$data['branch_id'] : null;

        if (empty($name)) {
            throw new Exception('Vui lòng nhập họ và tên người dùng');
        }

        if (empty($password) || strlen($password) < 4) {
            throw new Exception('Mật khẩu phải có ít nhất 4 ký tự');
        }

        // Nếu không điền email, tự tạo email nội bộ từ username
        if (empty($email)) {
            if (empty($username)) {
                throw new Exception('Vui lòng nhập tên đăng nhập hoặc email');
            }
            $email = $username . '@happykids.local';
        }

        // Kiểm tra username trùng
        if (!empty($username)) {
            $chkUser = $this->db->prepare("SELECT id FROM users WHERE username = :un LIMIT 1");
            $chkUser->execute([':un' => $username]);
            if ($chkUser->fetch()) {
                throw new Exception('Tên đăng nhập "' . $username . '" đã được sử dụng');
            }
        }

        // Kiểm tra email trùng
        $chkEmail = $this->db->prepare("SELECT id FROM users WHERE email = :em LIMIT 1");
        $chkEmail->execute([':em' => $email]);
        if ($chkEmail->fetch()) {
            throw new Exception('Email "' . $email . '" đã tồn tại trong hệ thống');
        }

        // Hợp lệ hóa role
        $allowedRoles = ['SUPER_ADMIN', 'ADMIN_CANGLONG', 'ADMIN_TANNHUT', 'STAFF', 'VIEWER'];
        if (!in_array($role, $allowedRoles)) {
            $role = 'STAFF';
        }

        $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST]);
        $avatar = 'https://ui-avatars.com/api/?name=' . urlencode($name) . '&background=2563EB&color=fff';

        $ins = $this->db->prepare("
            INSERT INTO users (username, email, name, password, avatar, role, branch_id, status, created_at)
            VALUES (:username, :email, :name, :password, :avatar, :role, :branch_id, 'ACTIVE', NOW())
        ");
        $ins->execute([
            ':username' => !empty($username) ? $username : null,
            ':email' => $email,
            ':name' => $name,
            ':password' => $hash,
            ':avatar' => $avatar,
            ':role' => $role,
            ':branch_id' => $branchId
        ]);

        $newId = (int)$this->db->lastInsertId();
        return $this->getById($newId);
    }

    /**
     * Xóa tài khoản (bảo vệ tuyệt đối tài khoản quản trị và tài khoản bản thân)
     */
    public function deleteUser(int $id, array $currentUser): bool {
        if (($currentUser['role'] ?? '') !== 'SUPER_ADMIN') {
            throw new Exception('Bạn không có quyền xóa tài khoản.');
        }

        if ($id === (int)($currentUser['id'] ?? 0)) {
            throw new Exception('Không thể tự xóa tài khoản đang đăng nhập.');
        }

        $target = $this->getById($id);
        if (!$target) {
            throw new Exception('Tài khoản không tồn tại.');
        }

        // Tuyệt đối không cho phép xóa tài khoản SUPER_ADMIN
        if ($target['role'] === 'SUPER_ADMIN') {
            throw new Exception('Tài khoản Quản Trị Viên (SUPER_ADMIN) được bảo vệ, không thể xóa.');
        }

        $del = $this->db->prepare("DELETE FROM users WHERE id = :id");
        return $del->execute([':id' => $id]);
    }

    /**
     * Tạo hoặc cập nhật tài khoản đăng nhập cho nhân viên / giáo viên
     */
    public function createOrUpdateForEmployee(int $employeeId, array $d, int $branchId, string $fullName): ?array {
        $username = trim($d['account_username'] ?? '');
        $password = trim($d['account_password'] ?? '');
        $email = strtolower(trim($d['account_email'] ?? ''));
        $role = trim($d['account_role'] ?? 'STAFF');
        $status = trim($d['account_status'] ?? 'ACTIVE');

        if (empty($username)) {
            return null;
        }

        // Nếu không có email, tự tạo email nội bộ từ username
        if (empty($email)) {
            $email = $username . '@happykids.local';
        }

        // Hợp lệ hóa role
        $allowedRoles = ['SUPER_ADMIN', 'ADMIN_CANGLONG', 'ADMIN_TANNHUT', 'STAFF', 'VIEWER'];
        if (!in_array($role, $allowedRoles)) {
            $role = 'STAFF';
        }

        // 1. Tìm xem nhân viên này đã có user gắn với employee_id chưa
        $stmt = $this->db->prepare("SELECT * FROM users WHERE employee_id = :emp_id LIMIT 1");
        $stmt->execute([':emp_id' => $employeeId]);
        $existing = $stmt->fetch();

        if (!$existing) {
            // Thử tìm theo username
            $stmt2 = $this->db->prepare("SELECT * FROM users WHERE username = :un LIMIT 1");
            $stmt2->execute([':un' => $username]);
            $existing = $stmt2->fetch();
        }

        if ($existing) {
            // Đã có tài khoản -> Cập nhật
            // Kiểm tra nếu đổi username mà bị trùng với tài khoản khác
            $chk = $this->db->prepare("SELECT id FROM users WHERE username = :un AND id != :id LIMIT 1");
            $chk->execute([':un' => $username, ':id' => $existing['id']]);
            if ($chk->fetch()) {
                throw new Exception('Tên đăng nhập "' . $username . '" đã được sử dụng bởi người khác');
            }

            $sql = "UPDATE users SET 
                        username = :un,
                        email = :em,
                        name = :name,
                        role = :role,
                        branch_id = :branch_id,
                        employee_id = :emp_id,
                        status = :status";
            $params = [
                ':un' => $username,
                ':em' => $email,
                ':name' => $fullName,
                ':role' => $role,
                ':branch_id' => $branchId,
                ':emp_id' => $employeeId,
                ':status' => $status,
                ':id' => $existing['id']
            ];

            if (!empty($password)) {
                $sql .= ", password = :pwd";
                $params[':pwd'] = password_hash($password, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST]);
            }
            $sql .= " WHERE id = :id";

            $upd = $this->db->prepare($sql);
            $upd->execute($params);
            return $this->getById((int)$existing['id']);
        } else {
            // Tạo tài khoản mới
            $chk = $this->db->prepare("SELECT id FROM users WHERE username = :un LIMIT 1");
            $chk->execute([':un' => $username]);
            if ($chk->fetch()) {
                throw new Exception('Tên đăng nhập "' . $username . '" đã tồn tại trong hệ thống');
            }

            $pwdToUse = !empty($password) ? $password : '123456';
            $hash = password_hash($pwdToUse, PASSWORD_BCRYPT, ['cost' => self::BCRYPT_COST]);
            $avatar = 'https://ui-avatars.com/api/?name=' . urlencode($fullName) . '&background=2563EB&color=fff';

            $ins = $this->db->prepare("
                INSERT INTO users (username, email, name, password, avatar, role, branch_id, employee_id, status, created_at)
                VALUES (:username, :email, :name, :password, :avatar, :role, :branch_id, :employee_id, 'ACTIVE', NOW())
            ");
            $ins->execute([
                ':username' => $username,
                ':email' => $email,
                ':name' => $fullName,
                ':password' => $hash,
                ':avatar' => $avatar,
                ':role' => $role,
                ':branch_id' => $branchId,
                ':employee_id' => $employeeId
            ]);

            $newId = (int)$this->db->lastInsertId();
            return $this->getById($newId);
        }
    }

    public function getById(int $id): ?array {
        $stmt = $this->db->prepare("
            SELECT u.id, u.google_id, u.username, u.email, u.name, u.avatar, u.role, u.branch_id, u.employee_id,
                   b.name as branch_name, u.status, u.last_login, u.created_at 
            FROM users u
            LEFT JOIN branches b ON u.branch_id = b.id
            WHERE u.id = :id 
            LIMIT 1
        ");
        $stmt->execute([':id' => $id]);
        $res = $stmt->fetch();
        return $res ?: null;
    }

    public function getAll(): array {
        $stmt = $this->db->query("
            SELECT u.id, u.google_id, u.username, u.email, u.name, u.avatar, u.role, u.branch_id, u.employee_id,
                   b.name as branch_name, u.status, u.last_login, u.created_at 
            FROM users u
            LEFT JOIN branches b ON u.branch_id = b.id
            ORDER BY u.id DESC
        ");
        return $stmt->fetchAll();
    }
}
