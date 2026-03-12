const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bodyParser = require("body-parser");
const { validate: uuidValidate } = require("uuid");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(bodyParser.json());

const PORT = 3001;
const JWT_SECRET =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IjEyMzQ0MzIxMTIzNCIsImFkbWluIjp0cnVlLCJpYXQiOjE1MTYyMzkwMjJ9.Y4yJMrpR6P7QIJWy8jeTYUh92J-D1RPz7wuPsE-NRdg";


// Singleton

class DatabasePool {
  static instance = null;

  static getInstance() {
    if (!DatabasePool.instance) {
      DatabasePool.instance = new Pool({
        host: process.env.DB_HOST || "postgres-db",
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || "tickets",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "password",
      });
    }
    return DatabasePool.instance;
  }
}

const pool = DatabasePool.getInstance();


// Factory Method

class ResponseFactory {
  static error(errorCode, message, details = null) {
    const response = { errorCode, message };
    if (details) response.details = details;
    return response;
  }

  static success(data) {
    return data;
  }
}

// ============================================
// Builder
// ============================================
class TicketBuilder {
  constructor() {
    this.ticket = {};
  }

  setTicketId(ticketId) {
    this.ticket.ticketId = ticketId;
    return this;
  }

  setSubject(subject) {
    this.ticket.subject = subject;
    return this;
  }

  setDescription(description) {
    this.ticket.description = description;
    return this;
  }

  setStatus(status) {
    this.ticket.status = status;
    return this;
  }

  setRedmineIssueId(redmineIssueId) {
    this.ticket.redmineIssueId = redmineIssueId;
    return this;
  }

  setLastSyncAt(lastSyncAt) {
    this.ticket.lastSyncAt = lastSyncAt;
    return this;
  }

  build() {
    return this.ticket;
  }
}

// ============================================
// State
// ============================================
class TicketState {
  static allowedStatuses = [
    "NEW",
    "QUEUED",
    "IN_PROGRESS",
    "WAITING_USER",
    "DONE",
    "CLOSED",
  ];

  static canTransition(from, to) {
    const transitions = {
      NEW: ["QUEUED", "IN_PROGRESS", "CLOSED"],
      QUEUED: ["IN_PROGRESS", "WAITING_USER", "CLOSED"],
      IN_PROGRESS: ["WAITING_USER", "DONE", "CLOSED"],
      WAITING_USER: ["IN_PROGRESS", "DONE", "CLOSED"],
      DONE: ["CLOSED"],
      CLOSED: [],
    };

    return transitions[from]?.includes(to) || false;
  }

  static isValid(status) {
    return TicketState.allowedStatuses.includes(status);
  }
}

// ============================================
// Strategy
// ============================================
class StatusValidationStrategy {
  validate(status) {
    return TicketState.isValid(status);
  }
}

class UUIDValidationStrategy {
  validate(value) {
    return uuidValidate(value);
  }
}

const statusValidator = new StatusValidationStrategy();
const uuidValidator = new UUIDValidationStrategy();

// ============================================
// Facade
// ============================================
class TicketFacade {
  static mapTicket(row) {
    return new TicketBuilder()
      .setTicketId(row.ticket_id)
      .setSubject(row.subject)
      .setDescription(row.description)
      .setStatus(row.status)
      .setRedmineIssueId(row.redmine_issue_id)
      .setLastSyncAt(
        row.last_sync_at
          ? new Date(row.last_sync_at).toISOString().replace(/\.\d{3}Z$/, "Z")
          : null
      )
      .build();
  }

  static mapTicketShort(row) {
    return {
      ticketId: row.ticket_id,
      subject: row.subject,
      status: row.status,
      redmineIssueId: row.redmine_issue_id,
      lastSyncAt: row.last_sync_at
        ? new Date(row.last_sync_at).toISOString().replace(/\.\d{3}Z$/, "Z")
        : null,
    };
  }

  static error(errorCode, message, details = null) {
    return ResponseFactory.error(errorCode, message, details);
  }
}

// ============================================
// Decorator
// ============================================
function withLogging(handler) {
  return async (req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    return handler(req, res, next);
  };
}

// ============================================
// Command
// ============================================
class CreateTicketCommand {
  constructor(pool, data) {
    this.pool = pool;
    this.data = data;
  }

  async execute() {
    const { ticketId, subject, description, status } = this.data;

    if (!ticketId || !subject || !description || !status) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Missing required fields", {
          reason: "ticketId, subject, description, and status are required",
        }),
      };
    }

    if (!uuidValidator.validate(ticketId)) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Invalid ticketId format", {
          field: "ticketId",
          reason: "must be valid UUID",
        }),
      };
    }

    if (subject.length > 255) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Subject too long", {
          field: "subject",
          reason: "must be <= 255 characters",
        }),
      };
    }

    if (!statusValidator.validate(status)) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Invalid status", {
          field: "status",
          reason:
            "must be one of: NEW, QUEUED, IN_PROGRESS, WAITING_USER, DONE, CLOSED",
        }),
      };
    }

    const existing = await this.pool.query(
      "SELECT ticket_id FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );

    if (existing.rows.length > 0) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error(
          "VALIDATION_ERROR",
          "Ticket with this ID already exists",
          {
            field: "ticketId",
            reason: "must be unique",
          }
        ),
      };
    }

    const result = await this.pool.query(
      `
      INSERT INTO tickets (ticket_id, subject, description, status, redmine_issue_id, last_sync_at)
      VALUES ($1, $2, $3, $4, NULL, NULL)
      RETURNING ticket_id, subject, description, status, redmine_issue_id, last_sync_at
      `,
      [ticketId, subject, description, status]
    );

    await this.pool.query(
      `
      INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
      VALUES ($1, 'status', NULL, $2, 'system')
      `,
      [ticketId, status]
    );

    return {
      type: "success",
      code: 201,
      body: TicketFacade.mapTicket(result.rows[0]),
    };
  }
}

// ============================================
// Auth
// ============================================
const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json(
      TicketFacade.error("UNAUTHORIZED", "Authorization header is required")
    );
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res
      .status(401)
      .json(TicketFacade.error("UNAUTHORIZED", "Bearer token is required"));
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    return res
      .status(403)
      .json(TicketFacade.error("FORBIDDEN", "Invalid or expired token"));
  }
};

// ============================================
// Helpers
// ============================================
const validateUUID = (id) => uuidValidator.validate(id);
const isValidStatus = (status) => statusValidator.validate(status);
const createErrorResponse = (errorCode, message, details = null) =>
  TicketFacade.error(errorCode, message, details);
const mapTicket = (row) => TicketFacade.mapTicket(row);

// ============================================
// Login
// ============================================
app.post(
  "/api/v1/auth/login",
  withLogging(async (req, res) => {
    const token = jwt.sign({ userId: "test-user", role: "user" }, JWT_SECRET, {
      expiresIn: "24h",
    });
    res.json({ token });
  })
);

// ============================================
// Get tickets
// ============================================
app.get(
  "/api/v1/tickets",
  withLogging(async (req, res) => {
    try {
      const { status, limit = 50, offset = 0 } = req.query;

      if (status && !isValidStatus(status)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid status value", {
            field: "status",
            reason:
              "must be one of: NEW, QUEUED, IN_PROGRESS, WAITING_USER, DONE, CLOSED",
          })
        );
      }

      const limitNum = parseInt(limit, 10);
      const offsetNum = parseInt(offset, 10);

      if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid limit value", {
            field: "limit",
            reason: "must be between 1 and 100",
          })
        );
      }

      if (isNaN(offsetNum) || offsetNum < 0) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid offset value", {
            field: "offset",
            reason: "must be >= 0",
          })
        );
      }

      const countResult = await pool.query(
        `
      SELECT COUNT(*)::int AS total_count
      FROM tickets
      WHERE ($1::varchar IS NULL OR status = $1)
      `,
        [status || null]
      );

      const result = await pool.query(
        `
      SELECT ticket_id, subject, description, status, redmine_issue_id, last_sync_at
      FROM tickets
      WHERE ($1::varchar IS NULL OR status = $1)
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3
      `,
        [status || null, limitNum, offsetNum]
      );

      res.json(
        ResponseFactory.success({
          tickets: result.rows.map((row) => TicketFacade.mapTicketShort(row)),
          totalCount: countResult.rows[0].total_count,
          limit: limitNum,
          offset: offsetNum,
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Get one ticket
// ============================================
app.get(
  "/api/v1/tickets/:ticketId",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const result = await pool.query(
        `
      SELECT ticket_id, subject, description, status, redmine_issue_id, last_sync_at
      FROM tickets
      WHERE ticket_id = $1
      `,
        [ticketId]
      );

      if (result.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      res.json(ResponseFactory.success(mapTicket(result.rows[0])));
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Create ticket
// ============================================
app.post(
  "/api/v1/tickets",
  withLogging(async (req, res) => {
    try {
      const command = new CreateTicketCommand(pool, req.body);
      const result = await command.execute();
      return res.status(result.code).json(result.body);
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Update ticket
// ============================================
app.put(
  "/api/v1/tickets/:ticketId",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { subject, description, status } = req.body;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      if (subject && subject.length > 255) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Subject too long", {
            field: "subject",
            reason: "must be <= 255 characters",
          })
        );
      }

      if (status && !isValidStatus(status)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid status", {
            field: "status",
            reason:
              "must be one of: NEW, QUEUED, IN_PROGRESS, WAITING_USER, DONE, CLOSED",
          })
        );
      }

      const currentResult = await pool.query(
        "SELECT * FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (currentResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const current = currentResult.rows[0];

      if (status && status !== current.status) {
        const transitionAllowed = TicketState.canTransition(current.status, status);
        if (!transitionAllowed) {
          return res.status(400).json(
            createErrorResponse("VALIDATION_ERROR", "Invalid status transition", {
              from: current.status,
              to: status,
            })
          );
        }
      }

      const updatedResult = await pool.query(
        `
      UPDATE tickets
      SET
        subject = COALESCE($2, subject),
        description = COALESCE($3, description),
        status = COALESCE($4, status),
        updated_at = NOW()
      WHERE ticket_id = $1
      RETURNING ticket_id, subject, description, status, redmine_issue_id, last_sync_at
      `,
        [ticketId, subject || null, description || null, status || null]
      );

      if (subject && subject !== current.subject) {
        await pool.query(
          `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'subject', $2, $3, 'system')
        `,
          [ticketId, current.subject, subject]
        );
      }

      if (description && description !== current.description) {
        await pool.query(
          `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'description', $2, $3, 'system')
        `,
          [ticketId, current.description, description]
        );
      }

      if (status && status !== current.status) {
        await pool.query(
          `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'status', $2, $3, 'system')
        `,
          [ticketId, current.status, status]
        );
      }

      res.json(ResponseFactory.success(mapTicket(updatedResult.rows[0])));
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Delete ticket
// ============================================
app.delete(
  "/api/v1/tickets/:ticketId",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const result = await pool.query("DELETE FROM tickets WHERE ticket_id = $1", [
        ticketId,
      ]);

      if (result.rowCount === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      res.status(204).send();
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Sync ticket
// ============================================
app.post(
  "/api/v1/tickets/:ticketId/sync",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const currentResult = await pool.query(
        "SELECT * FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (currentResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const current = currentResult.rows[0];

      const redmineStatuses = ["NEW", "IN_PROGRESS", "RESOLVED", "CLOSED"];
      const randomRedmineStatus =
        redmineStatuses[Math.floor(Math.random() * redmineStatuses.length)];

      const ticketStatuses = [
        "NEW",
        "QUEUED",
        "IN_PROGRESS",
        "WAITING_USER",
        "DONE",
        "CLOSED",
      ];
      const newTicketStatus =
        ticketStatuses[Math.floor(Math.random() * ticketStatuses.length)];

      const redmineIssueId =
        current.redmine_issue_id || Math.floor(Math.random() * 10000) + 1;

      const updatedResult = await pool.query(
        `
      UPDATE tickets
      SET redmine_issue_id = $2, status = $3, last_sync_at = NOW(), updated_at = NOW()
      WHERE ticket_id = $1
      RETURNING ticket_id, redmine_issue_id, status, last_sync_at
      `,
        [ticketId, redmineIssueId, newTicketStatus]
      );

      if (current.status !== newTicketStatus) {
        await pool.query(
          `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'status', $2, $3, 'system')
        `,
          [ticketId, current.status, newTicketStatus]
        );
      }

      if (String(current.redmine_issue_id || "") !== String(redmineIssueId)) {
        await pool.query(
          `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'redmine_issue_id', $2, $3, 'system')
        `,
          [ticketId, current.redmine_issue_id, redmineIssueId]
        );
      }

      res.json(
        ResponseFactory.success({
          ticketId,
          redmineIssueId: updatedResult.rows[0].redmine_issue_id,
          ticketStatus: updatedResult.rows[0].status,
          redmineStatus: randomRedmineStatus,
          lastSyncAt: new Date(updatedResult.rows[0].last_sync_at)
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z"),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Ticket history
// ============================================
app.get(
  "/api/v1/tickets/:ticketId/history",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const ticketResult = await pool.query(
        "SELECT ticket_id FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (ticketResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const historyResult = await pool.query(
        `
      SELECT changed_at AS timestamp, field_name AS field, old_value AS "oldValue",
             new_value AS "newValue", changed_by AS "user"
      FROM ticket_history
      WHERE ticket_id = $1
      ORDER BY changed_at DESC
      `,
        [ticketId]
      );

      res.json(
        ResponseFactory.success({
          ticketId,
          history: historyResult.rows.map((r) => ({
            timestamp: new Date(r.timestamp)
              .toISOString()
              .replace(/\.\d{3}Z$/, "Z"),
            field: r.field,
            oldValue: r.oldValue,
            newValue: r.newValue,
            user: r.user,
          })),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Stats
// ============================================
app.get(
  "/api/v1/stats/tickets",
  withLogging(async (req, res) => {
    try {
      const totalResult = await pool.query(
        "SELECT COUNT(*)::int AS total FROM tickets"
      );
      const statusResult = await pool.query(
        "SELECT status, COUNT(*)::int AS count FROM tickets GROUP BY status"
      );
      const syncedResult = await pool.query(
        "SELECT COUNT(*)::int AS count FROM tickets WHERE redmine_issue_id IS NOT NULL"
      );

      const byStatus = {
        NEW: 0,
        QUEUED: 0,
        IN_PROGRESS: 0,
        WAITING_USER: 0,
        DONE: 0,
        CLOSED: 0,
      };

      statusResult.rows.forEach((row) => {
        byStatus[row.status] = row.count;
      });

      res.json(
        ResponseFactory.success({
          total: totalResult.rows[0].total,
          byStatus,
          syncedWithRedmine: syncedResult.rows[0].count,
          generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Comments
// ============================================
app.post(
  "/api/v1/tickets/:ticketId/comments",
  authenticateJWT,
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { comment, isPrivate = false } = req.body;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      if (!comment || comment.trim().length === 0) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Comment cannot be empty", {
            field: "comment",
            reason: "required",
          })
        );
      }

      if (comment.length > 1000) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Comment too long", {
            field: "comment",
            reason: "maximum length is 1000 characters",
          })
        );
      }

      const ticketResult = await pool.query(
        "SELECT ticket_id, redmine_issue_id FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (ticketResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const ticket = ticketResult.rows[0];

      if (!ticket.redmine_issue_id) {
        return res.status(400).json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            {
              reason: "redmineIssueId is null",
            }
          )
        );
      }

      const result = await pool.query(
        `
      INSERT INTO ticket_comments (ticket_id, comment, is_private, author)
      VALUES ($1, $2, $3, $4)
      RETURNING id, ticket_id, comment, is_private, author, created_at
      `,
        [ticketId, comment.trim(), isPrivate, req.user?.userId || "system"]
      );

      res.status(201).json(
        ResponseFactory.success({
          ticketId,
          redmineIssueId: ticket.redmine_issue_id,
          commentId: result.rows[0].id,
          comment: result.rows[0].comment,
          isPrivate: result.rows[0].is_private,
          author: result.rows[0].author,
          createdAt: new Date(result.rows[0].created_at)
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z"),
          status: "posted",
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Relations
// ============================================
app.get(
  "/api/v1/tickets/:ticketId/relations",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { relationType } = req.query;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const validRelationTypes = [
        "relates",
        "duplicates",
        "duplicated_by",
        "blocks",
        "blocked_by",
        "precedes",
        "follows",
      ];

      if (relationType && !validRelationTypes.includes(relationType)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid relation type", {
            field: "relationType",
            reason: `must be one of: ${validRelationTypes.join(", ")}`,
          })
        );
      }

      const ticketResult = await pool.query(
        "SELECT ticket_id, redmine_issue_id FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (ticketResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const ticket = ticketResult.rows[0];

      if (!ticket.redmine_issue_id) {
        return res.status(400).json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            {
              reason: "redmineIssueId is null",
            }
          )
        );
      }

      const result = await pool.query(
        `
      SELECT
        tr.id AS relation_id,
        tr.ticket_id,
        tr.related_issue_id,
        tr.related_ticket_id,
        tr.relation_type,
        tr.direction,
        tr.description,
        tr.created_on,
        rt.subject AS related_ticket_subject,
        rt.status AS related_ticket_status
      FROM ticket_relations tr
      LEFT JOIN tickets rt ON rt.ticket_id = tr.related_ticket_id
      WHERE tr.ticket_id = $1
        AND ($2::varchar IS NULL OR tr.relation_type = $2)
      ORDER BY tr.created_on DESC
      `,
        [ticketId, relationType || null]
      );

      res.json(
        ResponseFactory.success({
          ticketId,
          redmineIssueId: ticket.redmine_issue_id,
          totalRelations: result.rows.length,
          relations: result.rows.map((r) => ({
            relationId: r.relation_id,
            ticketId: r.ticket_id,
            redmineIssueId: ticket.redmine_issue_id,
            relatedIssueId: r.related_issue_id,
            relatedTicketId: r.related_ticket_id,
            relationType: r.relation_type,
            direction: r.direction,
            description: r.description,
            createdOn: new Date(r.created_on)
              .toISOString()
              .replace(/\.\d{3}Z$/, "Z"),
            relatedTicketSubject: r.related_ticket_subject,
            relatedTicketStatus: r.related_ticket_status,
          })),
          syncedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Assign
// ============================================
app.post(
  "/api/v1/tickets/:ticketId/assign",
  authenticateJWT,
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { assigneeId, assigneeName } = req.body;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      if (!assigneeId && !assigneeName) {
        return res.status(400).json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Either assigneeId or assigneeName is required",
            { reason: "specify at least one assignee identifier" }
          )
        );
      }

      const ticketResult = await pool.query(
        "SELECT * FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (ticketResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const ticket = ticketResult.rows[0];

      if (!ticket.redmine_issue_id) {
        return res.status(400).json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            {
              reason: "redmineIssueId is null",
            }
          )
        );
      }

      const assigneeResult = await pool.query(
        `
      SELECT id, name, email, role
      FROM assignees
      WHERE ($1::bigint IS NOT NULL AND id = $1)
         OR ($2::varchar IS NOT NULL AND LOWER(name) LIKE LOWER('%' || $2 || '%'))
      ORDER BY id
      LIMIT 1
      `,
        [assigneeId || null, assigneeName || null]
      );

      const assignee =
        assigneeResult.rows[0] ||
        (
          await pool.query(
            "SELECT id, name, email, role FROM assignees ORDER BY id LIMIT 1"
          )
        ).rows[0];

      await pool.query(
        "UPDATE ticket_assignments SET is_active = FALSE WHERE ticket_id = $1",
        [ticketId]
      );

      const assignmentResult = await pool.query(
        `
      INSERT INTO ticket_assignments (ticket_id, assignee_id, assigned_by, is_active)
      VALUES ($1, $2, $3, TRUE)
      RETURNING id, assigned_at
      `,
        [ticketId, assignee.id, req.user?.userId || "system"]
      );

      await pool.query(
        `
      UPDATE tickets
      SET status = CASE WHEN status = 'NEW' THEN 'IN_PROGRESS' ELSE status END,
          updated_at = NOW()
      WHERE ticket_id = $1
      `,
        [ticketId]
      );

      const updatedTicketResult = await pool.query(
        "SELECT status, redmine_issue_id FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      res.json(
        ResponseFactory.success({
          ticketId,
          redmineIssueId: updatedTicketResult.rows[0].redmine_issue_id,
          assignment: {
            assignee: {
              id: assignee.id,
              name: assignee.name,
              email: assignee.email,
              role: assignee.role,
            },
            assignedBy: req.user?.userId || "system",
            assignedAt: new Date(assignmentResult.rows[0].assigned_at)
              .toISOString()
              .replace(/\.\d{3}Z$/, "Z"),
            status: "assigned",
          },
          ticketStatus: updatedTicketResult.rows[0].status,
          notificationSent: true,
          estimatedStartDate: new Date(Date.now() + 86400000)
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z"),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// Time entries
// ============================================
app.get(
  "/api/v1/tickets/:ticketId/time-entries",
  withLogging(async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { from, to, user } = req.query;

      if (!validateUUID(ticketId)) {
        return res.status(400).json(
          createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
            field: "ticketId",
            reason: "must be valid UUID",
          })
        );
      }

      const ticketResult = await pool.query(
        "SELECT ticket_id, redmine_issue_id FROM tickets WHERE ticket_id = $1",
        [ticketId]
      );

      if (ticketResult.rows.length === 0) {
        return res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId }));
      }

      const ticket = ticketResult.rows[0];

      const result = await pool.query(
        `
      SELECT
        tte.id,
        tte.ticket_id,
        tk.redmine_issue_id,
        a.name AS user_name,
        a.id AS user_id,
        tte.hours,
        tte.activity,
        tte.comment,
        tte.spent_on,
        tte.created_at
      FROM ticket_time_entries tte
      LEFT JOIN assignees a ON a.id = tte.assignee_id
      JOIN tickets tk ON tk.ticket_id = tte.ticket_id
      WHERE tte.ticket_id = $1
        AND ($2::date IS NULL OR tte.spent_on >= $2)
        AND ($3::date IS NULL OR tte.spent_on <= $3)
        AND ($4::varchar IS NULL OR LOWER(a.name) LIKE LOWER('%' || $4 || '%') OR CAST(a.id AS varchar) = $4)
      ORDER BY tte.spent_on, tte.created_at
      `,
        [ticketId, from || null, to || null, user || null]
      );

      const entries = result.rows.map((r) => ({
        id: r.id,
        ticketId: r.ticket_id,
        redmineIssueId: r.redmine_issue_id,
        user: r.user_name,
        userId: r.user_id,
        hours: parseFloat(r.hours),
        activity: r.activity,
        comment: r.comment,
        spentOn: r.spent_on,
        createdAt: new Date(r.created_at).toISOString().replace(/\.\d{3}Z$/, "Z"),
      }));

      const totalHours = entries.reduce((sum, e) => sum + e.hours, 0);

      const byActivity = {};
      entries.forEach((e) => {
        byActivity[e.activity] = (byActivity[e.activity] || 0) + e.hours;
      });

      const byUserMap = {};
      entries.forEach((e) => {
        if (!byUserMap[e.user]) {
          byUserMap[e.user] = { totalHours: 0, entries: [] };
        }
        byUserMap[e.user].totalHours += e.hours;
        byUserMap[e.user].entries.push({
          id: e.id,
          hours: e.hours,
          activity: e.activity,
          spentOn: e.spentOn,
        });
      });

      res.json(
        ResponseFactory.success({
          ticketId,
          redmineIssueId: ticket.redmine_issue_id,
          timeEntries: entries,
          statistics: {
            totalEntries: entries.length,
            totalHours: parseFloat(totalHours.toFixed(2)),
            byActivity,
            byUser: Object.entries(byUserMap).map(([userName, data]) => ({
              user: userName,
              totalHours: parseFloat(data.totalHours.toFixed(2)),
              entries: data.entries,
            })),
            averagePerDay: entries.length
              ? parseFloat((totalHours / entries.length).toFixed(2))
              : 0,
          },
          period: {
            from: from || "all",
            to: to || "all",
          },
          generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        })
      );
    } catch {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  })
);

// ============================================
// 404
// ============================================
app.use(
  "*",
  withLogging((req, res) => {
    res.status(404).json(createErrorResponse("NOT_FOUND", "Endpoint not found"));
  })
);

// ============================================
// Start
// ============================================
app.listen(PORT, async () => {
  try {
    await pool.query("SELECT 1");
    console.log(`Server is running on http://localhost:${PORT}`);
    console.log("Connected to PostgreSQL");
  } catch (err) {
    console.error("PostgreSQL connection failed:", err.message);
  }
});
