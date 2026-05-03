-- Справочники для users / RBAC (см. DATABASE.md)

CREATE TABLE IF NOT EXISTS user_statuses (
  status_id SMALLINT PRIMARY KEY,
  status_name VARCHAR(50) NOT NULL,

  CONSTRAINT uq_user_statuses_name UNIQUE (status_name)
);

INSERT INTO user_statuses (status_id, status_name) VALUES
  (1, 'active'),
  (2, 'suspended')
ON CONFLICT (status_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS roles (
  role_id SMALLINT PRIMARY KEY,
  role_name VARCHAR(50) NOT NULL,

  CONSTRAINT uq_roles_name UNIQUE (role_name)
);

INSERT INTO roles (role_id, role_name) VALUES
  (1, 'user'),
  (2, 'moderator'),
  (3, 'admin')
ON CONFLICT (role_id) DO NOTHING;
