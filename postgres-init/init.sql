CREATE TABLE IF NOT EXISTS tickets (
    ticket_id VARCHAR(36) PRIMARY KEY,
    subject VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN (
        'NEW',
        'QUEUED',
        'IN_PROGRESS',
        'WAITING_USER',
        'DONE',
        'CLOSED'
    )),
    redmine_issue_id INTEGER,
    last_sync_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_history (
    id BIGSERIAL PRIMARY KEY,
    ticket_id VARCHAR(36) NOT NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT NOW(),
    field_name VARCHAR(100) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    changed_by VARCHAR(100) NOT NULL DEFAULT 'system',
    CONSTRAINT fk_ticket_history_ticket
        FOREIGN KEY (ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ticket_comments (
    id BIGSERIAL PRIMARY KEY,
    ticket_id VARCHAR(36) NOT NULL,
    comment TEXT NOT NULL,
    is_private BOOLEAN NOT NULL DEFAULT FALSE,
    author VARCHAR(100) NOT NULL DEFAULT 'system',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ticket_comments_ticket
        FOREIGN KEY (ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignees (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    role VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_assignments (
    id BIGSERIAL PRIMARY KEY,
    ticket_id VARCHAR(36) NOT NULL,
    assignee_id BIGINT NOT NULL,
    assigned_by VARCHAR(100) NOT NULL DEFAULT 'system',
    assigned_at TIMESTAMP NOT NULL DEFAULT NOW(),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_ticket_assignments_ticket
        FOREIGN KEY (ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_ticket_assignments_assignee
        FOREIGN KEY (assignee_id)
        REFERENCES assignees(id)
        ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ticket_time_entries (
    id BIGSERIAL PRIMARY KEY,
    ticket_id VARCHAR(36) NOT NULL,
    assignee_id BIGINT,
    hours NUMERIC(6,2) NOT NULL CHECK (hours >= 0),
    activity VARCHAR(100) NOT NULL,
    comment TEXT,
    spent_on DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ticket_time_entries_ticket
        FOREIGN KEY (ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_ticket_time_entries_assignee
        FOREIGN KEY (assignee_id)
        REFERENCES assignees(id)
        ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ticket_relations (
    id BIGSERIAL PRIMARY KEY,
    ticket_id VARCHAR(36) NOT NULL,
    related_ticket_id VARCHAR(36),
    related_issue_id INTEGER,
    relation_type VARCHAR(50) NOT NULL CHECK (relation_type IN (
        'relates',
        'duplicates',
        'duplicated_by',
        'blocks',
        'blocked_by',
        'precedes',
        'follows'
    )),
    direction VARCHAR(20) NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
    description TEXT,
    created_on TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ticket_relations_ticket
        FOREIGN KEY (ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_ticket_relations_related_ticket
        FOREIGN KEY (related_ticket_id)
        REFERENCES tickets(ticket_id)
        ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_redmine_issue_id ON tickets(redmine_issue_id);
CREATE INDEX IF NOT EXISTS idx_ticket_history_ticket_id ON ticket_history(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_comments_ticket_id ON ticket_comments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_assignments_ticket_id ON ticket_assignments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_time_entries_ticket_id ON ticket_time_entries(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_relations_ticket_id ON ticket_relations(ticket_id);

INSERT INTO tickets (ticket_id, subject, description, status, redmine_issue_id, last_sync_at)
VALUES
    ('b5c5b894-0c87-4c7a-8bfe-0d5e4ad3b001', 'Ошибка при входе', 'Пользователь не может войти в систему А...', 'NEW', NULL, NULL),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 'Проблема с печатью', 'Принтер не отвечает на запросы', 'IN_PROGRESS', 1234, '2026-01-26 10:30:00'),
    ('d7e7d996-2e09-6e9c-8d0f-2f7g6cf5d003', 'Обновление ПО', 'Требуется обновление драйверов', 'QUEUED', NULL, NULL),
    ('e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004', 'Сбой сети', 'Потеря соединения с сервером', 'WAITING_USER', 5678, '2026-01-25 15:45:00'),
    ('f9f9f198-4f21-8f1e-0f2f-4f9f8ef7f005', 'Завершенный тикет', 'Проблема решена', 'DONE', 9012, '2026-01-24 09:15:00')
ON CONFLICT (ticket_id) DO NOTHING;

INSERT INTO assignees (id, name, email, role)
VALUES
    (101, 'Иван Петров', 'ivan.petrov@example.com', 'developer'),
    (102, 'Мария Сидорова', 'maria.sidorova@example.com', 'tester'),
    (103, 'Алексей Смирнов', 'alexey.smirnov@example.com', 'teamlead'),
    (104, 'Елена Козлова', 'elena.kozlova@example.com', 'analyst')
ON CONFLICT (id) DO NOTHING;

INSERT INTO ticket_history (ticket_id, changed_at, field_name, old_value, new_value, changed_by)
VALUES
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', '2026-01-27 10:00:00', 'status', 'NEW', 'QUEUED', 'system'),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', '2026-01-27 11:30:00', 'redmine_issue_id', NULL, '1234', 'system'),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', '2026-01-27 12:15:00', 'status', 'QUEUED', 'IN_PROGRESS', 'operator')
ON CONFLICT DO NOTHING;

INSERT INTO ticket_assignments (ticket_id, assignee_id, assigned_by, assigned_at, is_active)
VALUES
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 101, 'system', '2026-01-26 09:00:00', TRUE),
    ('e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004', 102, 'system', '2026-01-25 14:00:00', TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO ticket_time_entries (ticket_id, assignee_id, hours, activity, comment, spent_on, created_at)
VALUES
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 101, 2.50, 'Разработка', 'Анализ проблемы и написание кода', '2026-01-25', '2026-01-25 10:15:00'),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 102, 1.00, 'Тестирование', 'Проверка исправлений', '2026-01-26', '2026-01-26 14:30:00'),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 101, 3.00, 'Разработка', 'Доработка по результатам тестирования', '2026-01-27', '2026-01-27 11:45:00'),
    ('c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002', 103, 0.50, 'Код-ревью', 'Проверка кода', '2026-01-27', '2026-01-27 16:20:00')
ON CONFLICT DO NOTHING;

INSERT INTO ticket_relations (ticket_id, related_ticket_id, related_issue_id, relation_type, direction, description, created_on)
VALUES
    ('e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004', 'f9f9f198-4f21-8f1e-0f2f-4f9f8ef7f005', 9012, 'relates', 'incoming', 'Связана с задачей #9012', '2026-01-26 14:15:00'),
    ('e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004', NULL, 3456, 'duplicates', 'outgoing', 'Дублирует задачу #3456', '2026-01-27 09:45:00')
ON CONFLICT DO NOTHING;
