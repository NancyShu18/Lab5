const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;
const ALLOWED_STATUSES = ['NEW', 'QUEUED', 'IN_PROGRESS', 'WAITING_USER', 'DONE', 'CLOSED'];

// Настройки подключения к Postgres (контейнер postgres-db)
const pool = new Pool({
    user: 'postgres',
    host: 'postgres-db',
    database: 'tickets',
    password: 'password',
    port: 5432,
});

function mapTicket(row) {
    return {
        ticketId: row.ticket_id,
        subject: row.subject,
        description: row.description,
        status: row.status,
        redmineIssueId: row.redmine_issue_id,
        lastSyncAt: row.last_sync_at ? new Date(row.last_sync_at).toISOString() : null
    };
}

function validationError(res, message, field, reason) {
    return res.status(400).json({
        errorCode: 'VALIDATION_ERROR',
        message,
        details: { field, reason }
    });
}

function notFound(res, ticketId) {
    return res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Ticket not found',
        details: ticketId ? { ticketId } : undefined
    });
}

function internalError(res, err) {
    console.error(err);
    return res.status(500).json({
        errorCode: 'INTERNAL_ERROR',
        message: err.message
    });
}

function normalizeStatus(status) {
    return String(status || '').trim().toUpperCase();
}

async function getTicketById(ticketId) {
    const result = await pool.query(
        'SELECT * FROM tickets WHERE ticket_id = $1',
        [ticketId]
    );
    return result.rows[0] || null;
}

// Инициализация БД и тестовых данных
(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS tickets (
                ticket_id VARCHAR(36) PRIMARY KEY,
                subject VARCHAR(255) NOT NULL,
                description TEXT,
                status VARCHAR(20) NOT NULL,
                redmine_issue_id INTEGER,
                last_sync_at TIMESTAMP
            )
        `);

        await pool.query(`
            INSERT INTO tickets (ticket_id, subject, description, status) 
            VALUES 
                ('b5c5b894-0c87-4c7a-8bfe-0d5e4ad3b001', 'Ошибка авторизации', 'Пользователь не может войти', 'NEW'),
                ('b5c5b894-0c87-4c7a-8bfe-0d5e4ad3b002', 'Проблема с отчётом', 'Отчёт не генерируется', 'IN_PROGRESS')
            ON CONFLICT (ticket_id) DO NOTHING
        `);

        console.log('БД инициализирована с тестовыми данными');
    } catch (err) {
        console.error('Ошибка инициализации БД:', err);
    }
})();

// 1) GET /api/v1/tickets
app.get('/api/v1/tickets', async (req, res) => {
    try {
        const { status } = req.query;
        const limit = Math.min(Math.max(parseInt(req.query.limit || '50', 10), 1), 100);
        const offset = Math.max(parseInt(req.query.offset || '0', 10), 0);

        let where = '';
        const params = [];

        if (status) {
            const normalizedStatus = normalizeStatus(status);
            if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
                return validationError(res, 'Invalid status', 'status', 'must be one of allowed statuses');
            }
            where = ' WHERE status = $1';
            params.push(normalizedStatus);
        }

        const dataQuery = `
            SELECT * FROM tickets
            ${where}
            ORDER BY subject ASC
            LIMIT $${params.length + 1}
            OFFSET $${params.length + 2}
        `;

        const countQuery = `
            SELECT COUNT(*)::integer AS count
            FROM tickets
            ${where}
        `;

        const result = await pool.query(dataQuery, [...params, limit, offset]);
        const countResult = await pool.query(countQuery, params);

        res.json({
            tickets: result.rows.map(mapTicket),
            totalCount: countResult.rows[0].count,
            limit,
            offset
        });
    } catch (err) {
        return internalError(res, err);
    }
});

// 2) GET /api/v1/tickets/:ticketId
app.get('/api/v1/tickets/:ticketId', async (req, res) => {
    try {
        const { ticketId } = req.params;

        if (!uuidValidate(ticketId)) {
            return validationError(res, 'Invalid ticketId format', 'ticketId', 'must be valid UUID');
        }

        const ticket = await getTicketById(ticketId);

        if (!ticket) {
            return notFound(res, ticketId);
        }

        res.json(mapTicket(ticket));
    } catch (err) {
        return internalError(res, err);
    }
});

// 3) POST /api/v1/tickets
app.post('/api/v1/tickets', async (req, res) => {
    try {
        let { ticketId, subject, description } = req.body;

        subject = String(subject || '').trim();
        description = String(description || '').trim();
        ticketId = ticketId ? String(ticketId).trim() : uuidv4();
        status = status ? normalizeStatus(status) : 'NEW';

        if (!subject) {
            return validationError(res, 'subject is required', 'subject', 'must not be empty');
        }

        if (!uuidValidate(ticketId)) {
            return validationError(res, 'Invalid ticketId format', 'ticketId', 'must be valid UUID');
        }

        if (!ALLOWED_STATUSES.includes(status)) {
            return validationError(res, 'Invalid status', 'status', 'must be one of allowed statuses');
        }

        await pool.query(
            `
            INSERT INTO tickets (ticket_id, subject, description, status, redmine_issue_id, last_sync_at)
            VALUES ($1, $2, $3, $4, NULL, NULL)
            `,
            [ticketId, subject, description, status]
        );

        const created = await getTicketById(ticketId);
        res.status(201).json(mapTicket(created));
    } catch (err) {
        if (err.code === '23505') {
            return res.status(400).json({
                errorCode: 'VALIDATION_ERROR',
                message: 'Ticket with this ticketId already exists',
                details: { field: 'ticketId', reason: 'duplicate' }
            });
        }
        return internalError(res, err);
    }
});

// 4) PUT /api/v1/tickets/:ticketId
app.put('/api/v1/tickets/:ticketId', async (req, res) => {
    try {
        const { ticketId } = req.params;

        if (!uuidValidate(ticketId)) {
            return validationError(res, 'Invalid ticketId format', 'ticketId', 'must be valid UUID');
        }

        const existing = await getTicketById(ticketId);
        if (!existing) {
            return notFound(res, ticketId);
        }

        let { subject, description, status } = req.body;

        const newSubject = subject !== undefined ? String(subject).trim() : existing.subject;
        const newDescription = description !== undefined ? String(description).trim() : existing.description;
        const newStatus = status !== undefined ? normalizeStatus(status) : existing.status;

        if (!newSubject) {
            return validationError(res, 'subject is required', 'subject', 'must not be empty');
        }

        if (!ALLOWED_STATUSES.includes(newStatus)) {
            return validationError(res, 'Invalid status', 'status', 'must be one of allowed statuses');
        }

        await pool.query(
            `
            UPDATE tickets
            SET subject = $1, description = $2, status = $3
            WHERE ticket_id = $4
            `,
            [newSubject, newDescription, newStatus, ticketId]
        );

        const updated = await getTicketById(ticketId);
        res.json(mapTicket(updated));
    } catch (err) {
        return internalError(res, err);
    }
});

// 5) DELETE /api/v1/tickets/:ticketId
app.delete('/api/v1/tickets/:ticketId', async (req, res) => {
    try {
        const { ticketId } = req.params;

        if (!uuidValidate(ticketId)) {
            return validationError(res, 'Invalid ticketId format', 'ticketId', 'must be valid UUID');
        }

        const existing = await getTicketById(ticketId);
        if (!existing) {
            return notFound(res, ticketId);
        }

        await pool.query('DELETE FROM tickets WHERE ticket_id = $1', [ticketId]);
        res.status(204).send();
    } catch (err) {
        return internalError(res, err);
    }
});

// 6) POST /api/v1/tickets/:ticketId/sync
app.post('/api/v1/tickets/:ticketId/sync', async (req, res) => {
    try {
        const { ticketId } = req.params;

        if (!uuidValidate(ticketId)) {
            return validationError(res, 'Invalid ticketId format', 'ticketId', 'must be valid UUID');
        }

        const existing = await getTicketById(ticketId);
        if (!existing) {
            return notFound(res, ticketId);
        }

        const redmineIssueId = existing.redmine_issue_id || 1234;
        const lastSyncAt = new Date();
        const ticketStatus = existing.status === 'NEW' ? 'QUEUED' : existing.status;

        await pool.query(
            `
            UPDATE tickets
            SET redmine_issue_id = $1, last_sync_at = $2, status = $3
            WHERE ticket_id = $4
            `,
            [redmineIssueId, lastSyncAt, ticketStatus, ticketId]
        );

        res.json({
            ticketId,
            redmineIssueId,
            ticketStatus,
            redmineStatus: 'NEW',
            lastSyncAt: lastSyncAt.toISOString()
        });
    } catch (err) {
        return internalError(res, err);
    }
});

app.listen(PORT, () => {
    console.log('Backend API запущен: http://localhost:${PORT}/api/v1/tickets');
});
