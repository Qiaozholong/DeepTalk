-- DeepTalk V1.0 数据库建表脚本
-- 数据库: DeepTalk (utf8mb4)

CREATE DATABASE IF NOT EXISTS DeepTalk
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE DeepTalk;

-- 用户表
CREATE TABLE users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(50) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 对话表
CREATE TABLE conversations (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  title VARCHAR(255) DEFAULT '新对话',
  model VARCHAR(50) DEFAULT 'deepseek-v4-flash',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_id (user_id)
);

-- 消息表
CREATE TABLE messages (
  id INT PRIMARY KEY AUTO_INCREMENT,
  conversation_id INT NOT NULL,
  role ENUM('user', 'assistant') NOT NULL,
  content TEXT NOT NULL,
  model VARCHAR(50) DEFAULT NULL,
  prompt_tokens INT DEFAULT 0,
  completion_tokens INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  INDEX idx_conv_id (conversation_id)
);

-- DeepTalk V2.0 — 用户设置表 (Phase 7)
CREATE TABLE user_settings (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  user_id       INT NOT NULL,
  setting_key   VARCHAR(100) NOT NULL,
  setting_value TEXT,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uk_user_setting (user_id, setting_key)
);

-- DeepTalk V3.0 — 消息表新增列 (Phase 10)
ALTER TABLE messages
  ADD COLUMN reasoning_content TEXT AFTER content,
  ADD COLUMN tool_calls JSON AFTER reasoning_content;

-- DeepTalk V3.0 — 对话表新增列 (Phase 10)
ALTER TABLE conversations
  ADD COLUMN system_prompt TEXT AFTER model,
  ADD COLUMN title_auto TINYINT(1) DEFAULT 1 AFTER system_prompt,
  ADD COLUMN reasoning_effort VARCHAR(10) DEFAULT 'medium' AFTER title_auto;

-- DeepTalk V3.0 — 记忆表 (Phase 10)
CREATE TABLE memories (
  id           INT PRIMARY KEY AUTO_INCREMENT,
  user_id      INT NOT NULL,
  memory_key   VARCHAR(255) NOT NULL,
  memory_value TEXT NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uk_user_memory (user_id, memory_key),
  INDEX idx_user_id (user_id)
);
