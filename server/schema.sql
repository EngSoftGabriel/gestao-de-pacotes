CREATE DATABASE IF NOT EXISTS package_universe
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE package_universe;

CREATE TABLE IF NOT EXISTS packages (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  resident_name VARCHAR(160) NOT NULL,
  unit VARCHAR(40) NOT NULL,
  tracking_code VARCHAR(120) NULL,
  carrier VARCHAR(100) NULL,
  received_by VARCHAR(120) NULL,
  status ENUM('pending', 'delivered') NOT NULL DEFAULT 'pending',
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  delivered_at DATETIME NULL,
  photo_path VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_packages_received_at (received_at),
  INDEX idx_packages_status (status)
);
