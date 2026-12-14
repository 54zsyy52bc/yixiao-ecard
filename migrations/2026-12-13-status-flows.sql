-- 2026-12-13 · 申报状态流：草稿 / 撤回 / 撤销凭证
-- 已执行过的列会报 duplicate column name，忽略即可
ALTER TABLE applications ADD COLUMN submitAt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE applications ADD COLUMN withdrawAt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE applications ADD COLUMN revokeReason TEXT NOT NULL DEFAULT '';
ALTER TABLE applications ADD COLUMN revokedAt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE applications ADD COLUMN revokedBy TEXT NOT NULL DEFAULT '';
ALTER TABLE applications ADD COLUMN joinedCounted INTEGER NOT NULL DEFAULT 0;
