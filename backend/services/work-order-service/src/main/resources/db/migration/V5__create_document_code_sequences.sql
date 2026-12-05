-- =============================================================================
-- Flyway Migration: V5__create_document_code_sequences.sql
-- Target Database: MySQL 9.7
-- Service: work-order-service
-- Description: Bảng đếm số thứ tự sinh mã chứng từ theo ngày, dùng để sinh
--              mã ngắn dạng WO-20261129-0001 / EST-20261129-0001 thay cho UUID.
-- =============================================================================

-- Mỗi (prefix, date_part) là một dòng; `last_sequence` là số thứ tự đã cấp
-- gần nhất trong ngày đó. Việc cấp số thứ tự dùng khoá dòng (SELECT ... FOR
-- UPDATE) nên hai request song song không thể nhận cùng một số.
CREATE TABLE IF NOT EXISTS `document_code_sequences` (
    `prefix` VARCHAR(10) NOT NULL,
    `date_part` VARCHAR(8) NOT NULL,
    `last_sequence` BIGINT NOT NULL DEFAULT 0,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`prefix`, `date_part`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
