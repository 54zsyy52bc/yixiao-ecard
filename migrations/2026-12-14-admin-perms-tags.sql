-- 2026-12-14 多管理员 + 细粒度权限 + M1 卡号绑定
-- 1) admins 从「白名单表」升级为「管理员团队」：权限、停用开关、显示名
ALTER TABLE admins ADD COLUMN perms TEXT NOT NULL DEFAULT '';
ALTER TABLE admins ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE admins ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE admins ADD COLUMN createdAt INTEGER NOT NULL DEFAULT 0;

-- 内置超管：拥有全部权限（'*'），不可被降权或删除
UPDATE admins SET perms = '*' WHERE studentId = 'admin';

-- 2) M1 / 非 NDEF 卡：写入失败时改为「卡号（UID）绑定凭证」，门岗贴卡按 UID 核验
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  certNo TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'm1',
  note TEXT NOT NULL DEFAULT '',
  createdBy TEXT NOT NULL DEFAULT '',
  createdAt INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_uid ON tags(uid);
CREATE INDEX IF NOT EXISTS idx_tags_cert ON tags(certNo);
