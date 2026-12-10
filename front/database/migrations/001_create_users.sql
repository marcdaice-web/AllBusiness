-- 001 : comptes de la plateforme (§19.1)
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  account_type ENUM('individual','company','third_party','provider','internal') NOT NULL DEFAULT 'individual',
  first_name VARCHAR(100) NULL,
  last_name VARCHAR(100) NULL,
  business_name VARCHAR(160) NULL,
  email VARCHAR(190) NULL,
  phone VARCHAR(30) NULL,
  phone_verified_at DATETIME NULL,
  email_verified_at DATETIME NULL,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('active','suspended','pending_verification') NOT NULL DEFAULT 'pending_verification',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_public_id (public_id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_phone (phone),
  KEY idx_users_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
