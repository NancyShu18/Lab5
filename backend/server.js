const express = require("express");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const bodyParser = require("body-parser");
const { validate: uuidValidate } = require("uuid");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(bodyParser.json());
const PORT = 3001;
const JWT_SECRET =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IjEyMzQ0MzIxMTIzNCIsImFkbWluIjp0cnVlLCJpYXQiOjE1MTYyMzkwMjJ9.Y4yJMrpR6P7QIJWy8jeTYUh92J-D1RPz7wuPsE-NRdg";

let mockTickets = [
  {
    ticketId: "b5c5b894-0c87-4c7a-8bfe-0d5e4ad3b001",
    subject: "Ошибка при входе",
    description: "Пользователь не может войти в систему А...",
    status: "NEW",
    redmineIssueId: null,
    lastSyncAt: null,
  },
  {
    ticketId: "c6d6c895-1d98-5d8b-9cfe-1e6f5be4c002",
    subject: "Проблема с печатью",
    description: "Принтер не отвечает на запросы",
    status: "IN_PROGRESS",
    redmineIssueId: 1234,
    lastSyncAt: "2026-01-26T10:30:00Z",
  },
  {
    ticketId: "d7e7d996-2e09-6e9c-8d0f-2f7g6cf5d003",
    subject: "Обновление ПО",
    description: "Требуется обновление драйверов",
    status: "QUEUED",
    redmineIssueId: null,
    lastSyncAt: null,
  },
  {
    ticketId: "e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004",
    subject: "Сбой сети",
    description: "Потеря соединения с сервером",
    status: "WAITING_USER",
    redmineIssueId: 5678,
    lastSyncAt: "2026-01-25T15:45:00Z",
  },
  {
    ticketId: "f9g9f198-4g21-8g1e-0f2h-4h9i8eh7f005",
    subject: "Завершенный тикет",
    description: "Проблема решена",
    status: "DONE",
    redmineIssueId: 9012,
    lastSyncAt: "2026-01-24T09:15:00Z",
  },
];

// Middleware для парсинга JSON
app.use(bodyParser.json());

// Middleware для логирования запросов
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Вспомогательная функция для проверки UUID
const validateUUID = (id) => {
  return uuidValidate(id);
};

// Вспомогательная функция для проверки статуса
const isValidStatus = (status) => {
  const validStatuses = [
    "NEW",
    "QUEUED",
    "IN_PROGRESS",
    "WAITING_USER",
    "DONE",
    "CLOSED",
  ];
  return validStatuses.includes(status);
};

// Вспомогательная функция для форматирования ошибок
const createErrorResponse = (errorCode, message, details = null) => {
  const response = { errorCode, message };
  if (details) {
    response.details = details;
  }
  return response;
};

// Маршрут для получения токена (тестовый)
app.post("/api/v1/auth/login", (req, res) => {
  // В реальном приложении здесь была бы проверка учетных данных
  const token = jwt.sign({ userId: "test-user", role: "user" }, JWT_SECRET, {
    expiresIn: "24h",
  });

  res.json({ token });
});

// 1. GET /api/v1/tickets - Получение списка тикетов с фильтрацией и пагинацией
app.get("/api/v1/tickets", (req, res) => {
  try {
    const { status, limit = 50, offset = 0 } = req.query;

    // Валидация параметров
    if (status && !isValidStatus(status)) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Invalid status value", {
          field: "status",
          reason:
            "must be one of: NEW, QUEUED, IN_PROGRESS, WAITING_USER, DONE, CLOSED",
        })
      );
    }

    const limitNum = parseInt(limit);
    const offsetNum = parseInt(offset);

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

    // Фильтрация по статусу
    let filteredTickets = mockTickets;
    if (status) {
      filteredTickets = mockTickets.filter((t) => t.status === status);
    }

    const totalCount = filteredTickets.length;

    // Пагинация
    const paginatedTickets = filteredTickets.slice(
      offsetNum,
      offsetNum + limitNum
    );

    res.json({
      tickets: paginatedTickets.map((t) => ({
        ticketId: t.ticketId,
        subject: t.subject,
        status: t.status,
        redmineIssueId: t.redmineIssueId,
        lastSyncAt: t.lastSyncAt,
      })),
      totalCount,
      limit: limitNum,
      offset: offsetNum,
    });
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 2. GET /api/v1/tickets/:ticketId - Получение детальной информации о тикете
app.get("/api/v1/tickets/:ticketId", (req, res) => {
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

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    res.json(ticket);
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 3. POST /api/v1/tickets - Создание нового тикета
app.post("/api/v1/tickets", (req, res) => {
  try {
    const { ticketId, subject, description, status } = req.body;

    // Валидация
    if (!ticketId || !subject || !description || !status) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Missing required fields", {
          reason: "ticketId, subject, description, and status are required",
        })
      );
    }

    if (!validateUUID(ticketId)) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format", {
          field: "ticketId",
          reason: "must be valid UUID",
        })
      );
    }

    if (subject.length > 255) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Subject too long", {
          field: "subject",
          reason: "must be <= 255 characters",
        })
      );
    }

    if (!isValidStatus(status)) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Invalid status", {
          field: "status",
          reason:
            "must be one of: NEW, QUEUED, IN_PROGRESS, WAITING_USER, DONE, CLOSED",
        })
      );
    }

    // Проверка уникальности ticketId
    if (mockTickets.some((t) => t.ticketId === ticketId)) {
      return res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket with this ID already exists",
            { field: "ticketId", reason: "must be unique" }
          )
        );
    }

    const newTicket = {
      ticketId,
      subject,
      description,
      status,
      redmineIssueId: null,
      lastSyncAt: null,
    };

    mockTickets.push(newTicket);

    res.status(201).json(newTicket);
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 4. PUT /api/v1/tickets/:ticketId - Обновление тикета
app.put("/api/v1/tickets/:ticketId", (req, res) => {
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

    const ticketIndex = mockTickets.findIndex((t) => t.ticketId === ticketId);

    if (ticketIndex === -1) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    // Валидация полей, если они предоставлены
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

    // Обновление только предоставленных полей
    if (subject) mockTickets[ticketIndex].subject = subject;
    if (description) mockTickets[ticketIndex].description = description;
    if (status) mockTickets[ticketIndex].status = status;

    res.json(mockTickets[ticketIndex]);
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 5. DELETE /api/v1/tickets/:ticketId - Удаление тикета
app.delete("/api/v1/tickets/:ticketId", (req, res) => {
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

    const ticketIndex = mockTickets.findIndex((t) => t.ticketId === ticketId);

    if (ticketIndex === -1) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    // Логическое удаление (удаляем из массива)
    mockTickets.splice(ticketIndex, 1);

    res.status(204).send();
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 6. POST /api/v1/tickets/:ticketId/sync - Синхронизация с Redmine
app.post("/api/v1/tickets/:ticketId/sync", (req, res) => {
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

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    // Моковая синхронизация с Redmine
    const redmineStatuses = ["NEW", "IN_PROGRESS", "RESOLVED", "CLOSED"];
    const randomRedmineStatus =
      redmineStatuses[Math.floor(Math.random() * redmineStatuses.length)];
    const redmineIssueId =
      ticket.redmineIssueId || Math.floor(Math.random() * 10000) + 1;

    // Обновление статуса тикета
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

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

    // Обновление тикета
    const ticketIndex = mockTickets.findIndex((t) => t.ticketId === ticketId);
    mockTickets[ticketIndex] = {
      ...ticket,
      redmineIssueId,
      status: newTicketStatus,
      lastSyncAt: now,
    };

    res.json({
      ticketId,
      redmineIssueId,
      ticketStatus: newTicketStatus,
      redmineStatus: randomRedmineStatus,
      lastSyncAt: now,
    });
  } catch (error) {
    // Моковая ошибка Redmine (примерно в 10% случаев)
    if (Math.random() < 0.1) {
      return res
        .status(502)
        .json(
          createErrorResponse(
            "REDMINE_UNAVAILABLE",
            "Redmine API is temporarily unavailable"
          )
        );
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// Дополнительные ручки для полноты API

// 7. GET /api/v1/tickets/:ticketId/history - Получение истории изменений тикета
app.get("/api/v1/tickets/:ticketId/history", (req, res) => {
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

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    // Моковая история изменений
    const history = [
      {
        timestamp: "2026-01-27T10:00:00Z",
        field: "status",
        oldValue: "NEW",
        newValue: "QUEUED",
        user: "system",
      },
      {
        timestamp: "2026-01-27T11:30:00Z",
        field: "redmineIssueId",
        oldValue: null,
        newValue: "1234",
        user: "system",
      },
      {
        timestamp: "2026-01-27T12:15:00Z",
        field: "status",
        oldValue: "QUEUED",
        newValue: "IN_PROGRESS",
        user: "operator",
      },
    ];

    res.json({
      ticketId,
      history,
    });
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 8. GET /api/v1/stats/tickets - Получение статистики по тикетам
app.get("/api/v1/stats/tickets", (req, res) => {
  try {
    // Моковая статистика
    const stats = {
      total: mockTickets.length,
      byStatus: {
        NEW: mockTickets.filter((t) => t.status === "NEW").length,
        QUEUED: mockTickets.filter((t) => t.status === "QUEUED").length,
        IN_PROGRESS: mockTickets.filter((t) => t.status === "IN_PROGRESS")
          .length,
        WAITING_USER: mockTickets.filter((t) => t.status === "WAITING_USER")
          .length,
        DONE: mockTickets.filter((t) => t.status === "DONE").length,
        CLOSED: mockTickets.filter((t) => t.status === "CLOSED").length,
      },
      syncedWithRedmine: mockTickets.filter((t) => t.redmineIssueId !== null)
        .length,
      lastSyncStats: {
        last24h: 3,
        last7d: 15,
        last30d: 42,
      },
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    };

    res.json(stats);
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// Обработка 404 для несуществующих маршрутов
app.use("*", (req, res) => {
  res.status(404).json(createErrorResponse("NOT_FOUND", "Endpoint not found"));
});

// 9. POST /api/v1/tickets/:ticketId/comments - Добавление комментария к тикету в Redmine
app.post("/api/v1/tickets/:ticketId/comments", (req, res) => {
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

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    if (!ticket.redmineIssueId) {
      return res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            { reason: "redmineIssueId is null" }
          )
        );
    }

    // Валидация комментария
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

    // Моковый ответ после добавления комментария
    const commentId = Math.floor(Math.random() * 1000000);
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

    res.status(201).json({
      ticketId,
      redmineIssueId: ticket.redmineIssueId,
      commentId,
      comment: comment.trim(),
      isPrivate,
      author: req.user?.userId || "system",
      createdAt: now,
      status: "posted",
    });
  } catch (error) {
    // Моковая ошибка Redmine API
    if (Math.random() < 0.1) {
      return res
        .status(502)
        .json(
          createErrorResponse(
            "REDMINE_UNAVAILABLE",
            "Unable to post comment to Redmine",
            { details: "Redmine API timeout" }
          )
        );
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 10. GET /api/v1/tickets/:ticketId/relations - Получение связанных задач из Redmine
app.get("/api/v1/tickets/:ticketId/relations", (req, res) => {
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

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    if (!ticket.redmineIssueId) {
      return res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            { reason: "redmineIssueId is null" }
          )
        );
    }

    // Валидация типа связи (если указан)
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

    // Моковые связанные задачи
    const mockRelations = [
      {
        relationId: 1001,
        ticketId: ticket.ticketId,
        redmineIssueId: ticket.redmineIssueId,
        relatedIssueId: 5678,
        relatedTicketId: "e8f8e097-3f10-7f0d-9e1g-3g8h7dg6e004",
        relationType: "blocks",
        direction: "outgoing",
        description: "Блокирует задачу #5678",
        createdOn: "2026-01-25T10:30:00Z",
      },
      {
        relationId: 1002,
        ticketId: ticket.ticketId,
        redmineIssueId: ticket.redmineIssueId,
        relatedIssueId: 9012,
        relatedTicketId: "f9g9f198-4g21-8g1e-0f2h-4h9i8eh7f005",
        relationType: "relates",
        direction: "incoming",
        description: "Связана с задачей #9012",
        createdOn: "2026-01-26T14:15:00Z",
      },
      {
        relationId: 1003,
        ticketId: ticket.ticketId,
        redmineIssueId: ticket.redmineIssueId,
        relatedIssueId: 3456,
        relatedTicketId: null, // Задача не синхронизирована с нашим API
        relationType: "duplicates",
        direction: "outgoing",
        description: "Дублирует задачу #3456",
        createdOn: "2026-01-27T09:45:00Z",
      },
    ];

    // Фильтрация по типу связи
    let filteredRelations = mockRelations;
    if (relationType) {
      filteredRelations = mockRelations.filter(
        (r) => r.relationType === relationType
      );
    }

    // Обогащаем данные информацией о связанных тикетах из нашей системы
    const enrichedRelations = filteredRelations.map((relation) => {
      if (relation.relatedTicketId) {
        const relatedTicket = mockTickets.find(
          (t) => t.ticketId === relation.relatedTicketId
        );
        if (relatedTicket) {
          return {
            ...relation,
            relatedTicketSubject: relatedTicket.subject,
            relatedTicketStatus: relatedTicket.status,
          };
        }
      }
      return relation;
    });

    res.json({
      ticketId,
      redmineIssueId: ticket.redmineIssueId,
      totalRelations: filteredRelations.length,
      relations: enrichedRelations,
      syncedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    });
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 11. POST /api/v1/tickets/:ticketId/assign - Назначение исполнителя на тикет в Redmine
app.post("/api/v1/tickets/:ticketId/assign", (req, res) => {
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
      return res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Either assigneeId or assigneeName is required",
            { reason: "specify at least one assignee identifier" }
          )
        );
    }

    const ticket = mockTickets.find((t) => t.ticketId === ticketId);

    if (!ticket) {
      return res
        .status(404)
        .json(
          createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
        );
    }

    if (!ticket.redmineIssueId) {
      return res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Ticket is not synced with Redmine",
            { reason: "redmineIssueId is null" }
          )
        );
    }

    // Моковые данные исполнителей
    const mockAssignees = [
      {
        id: 101,
        name: "Иван Петров",
        email: "ivan.petrov@example.com",
        role: "developer",
      },
      {
        id: 102,
        name: "Мария Сидорова",
        email: "maria.sidorova@example.com",
        role: "tester",
      },
      {
        id: 103,
        name: "Алексей Смирнов",
        email: "alexey.smirnov@example.com",
        role: "teamlead",
      },
      {
        id: 104,
        name: "Елена Козлова",
        email: "elena.kozlova@example.com",
        role: "analyst",
      },
    ];

    // Находим исполнителя по ID или имени
    let assignee = null;
    if (assigneeId) {
      assignee = mockAssignees.find((a) => a.id === parseInt(assigneeId));
    } else if (assigneeName) {
      assignee = mockAssignees.find((a) =>
        a.name.toLowerCase().includes(assigneeName.toLowerCase())
      );
    }

    // Если исполнитель не найден, используем первого из списка
    if (!assignee) {
      assignee = mockAssignees[0];
    }

    const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

    // Обновляем статус тикета на IN_PROGRESS при назначении
    const ticketIndex = mockTickets.findIndex((t) => t.ticketId === ticketId);
    if (ticketIndex !== -1 && mockTickets[ticketIndex].status === "NEW") {
      mockTickets[ticketIndex].status = "IN_PROGRESS";
    }

    res.json({
      ticketId,
      redmineIssueId: ticket.redmineIssueId,
      assignment: {
        assignee: {
          id: assignee.id,
          name: assignee.name,
          email: assignee.email,
          role: assignee.role,
        },
        assignedBy: req.user?.userId || "system",
        assignedAt: now,
        status: "assigned",
      },
      ticketStatus: mockTickets[ticketIndex]?.status || ticket.status,
      notificationSent: true,
      estimatedStartDate: new Date(Date.now() + 86400000)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z"), // +1 день
    });
  } catch (error) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
});

// 12. GET /api/v1/tickets/:ticketId/time-entries - Получение временных затрат по тикету
app.get(
  "/api/v1/tickets/:ticketId/time-entries",
  (req, res) => {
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

      const ticket = mockTickets.find((t) => t.ticketId === ticketId);

      if (!ticket) {
        return res
          .status(404)
          .json(
            createErrorResponse("NOT_FOUND", "Ticket not found", { ticketId })
          );
      }

      // Моковые временные затраты
      const mockTimeEntries = [
        {
          id: 5001,
          ticketId: ticket.ticketId,
          redmineIssueId: ticket.redmineIssueId || 1234,
          user: "Иван Петров",
          userId: 101,
          hours: 2.5,
          activity: "Разработка",
          comment: "Анализ проблемы и написание кода",
          spentOn: "2026-01-25",
          createdAt: "2026-01-25T10:15:00Z",
        },
        {
          id: 5002,
          ticketId: ticket.ticketId,
          redmineIssueId: ticket.redmineIssueId || 1234,
          user: "Мария Сидорова",
          userId: 102,
          hours: 1.0,
          activity: "Тестирование",
          comment: "Проверка исправлений",
          spentOn: "2026-01-26",
          createdAt: "2026-01-26T14:30:00Z",
        },
        {
          id: 5003,
          ticketId: ticket.ticketId,
          redmineIssueId: ticket.redmineIssueId || 1234,
          user: "Иван Петров",
          userId: 101,
          hours: 3.0,
          activity: "Разработка",
          comment: "Доработка по результатам тестирования",
          spentOn: "2026-01-27",
          createdAt: "2026-01-27T11:45:00Z",
        },
        {
          id: 5004,
          ticketId: ticket.ticketId,
          redmineIssueId: ticket.redmineIssueId || 1234,
          user: "Алексей Смирнов",
          userId: 103,
          hours: 0.5,
          activity: "Код-ревью",
          comment: "Проверка кода",
          spentOn: "2026-01-27",
          createdAt: "2026-01-27T16:20:00Z",
        },
      ];

      // Фильтрация по датам
      let filteredEntries = mockTimeEntries;
      if (from) {
        const fromDate = new Date(from);
        filteredEntries = filteredEntries.filter(
          (e) => new Date(e.spentOn) >= fromDate
        );
      }
      if (to) {
        const toDate = new Date(to);
        filteredEntries = filteredEntries.filter(
          (e) => new Date(e.spentOn) <= toDate
        );
      }
      if (user) {
        filteredEntries = filteredEntries.filter(
          (e) =>
            e.user.toLowerCase().includes(user.toLowerCase()) ||
            e.userId.toString() === user
        );
      }

      // Расчет статистики
      const totalHours = filteredEntries.reduce(
        (sum, entry) => sum + entry.hours,
        0
      );
      const byActivity = filteredEntries.reduce((acc, entry) => {
        acc[entry.activity] = (acc[entry.activity] || 0) + entry.hours;
        return acc;
      }, {});
      const byUser = filteredEntries.reduce((acc, entry) => {
        if (!acc[entry.user]) {
          acc[entry.user] = { total: 0, entries: [] };
        }
        acc[entry.user].total += entry.hours;
        acc[entry.user].entries.push({
          id: entry.id,
          hours: entry.hours,
          activity: entry.activity,
          spentOn: entry.spentOn,
        });
        return acc;
      }, {});

      res.json({
        ticketId,
        redmineIssueId: ticket.redmineIssueId,
        timeEntries: filteredEntries,
        statistics: {
          totalEntries: filteredEntries.length,
          totalHours: parseFloat(totalHours.toFixed(2)),
          byActivity,
          byUser: Object.keys(byUser).map((user) => ({
            user,
            totalHours: parseFloat(byUser[user].total.toFixed(2)),
            entries: byUser[user].entries,
          })),
          averagePerDay:
            filteredEntries.length > 0
              ? parseFloat((totalHours / filteredEntries.length).toFixed(2))
              : 0,
        },
        period: {
          from: from || "all",
          to: to || "all",
        },
        generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      });
    } catch (error) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
    }
  }
);

// Запуск сервера
app.listen(PORT, () => {
  console.log("\n" + "=".repeat(60));
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
  console.log("=".repeat(60));

  console.log("\n📋 Available endpoints:\n");

  console.log("🔐 Authentication:");
  console.log("  POST   /api/v1/auth/login");
  console.log("  └─ Get JWT token for authorization\n");

  console.log("🎫 Core Ticket Operations:");
  console.log("  GET    /api/v1/tickets");
  console.log("  └─ List tickets with filters (status, limit, offset)");
  console.log("  GET    /api/v1/tickets/:ticketId");
  console.log("  └─ Get detailed ticket information");
  console.log("  POST   /api/v1/tickets");
  console.log("  └─ Create a new ticket");
  console.log("  PUT    /api/v1/tickets/:ticketId");
  console.log("  └─ Update existing ticket");
  console.log("  DELETE /api/v1/tickets/:ticketId");
  console.log("  └─ Delete ticket\n");

  console.log("🔄 Redmine Integration:");
  console.log("  POST   /api/v1/tickets/:ticketId/sync");
  console.log("  └─ Sync ticket with Redmine (create/update issue)");
  console.log("  POST   /api/v1/tickets/:ticketId/comments");
  console.log("  └─ Add comment to Redmine ticket");
  console.log("  GET    /api/v1/tickets/:ticketId/relations");
  console.log("  └─ Get related Redmine issues");
  console.log("  POST   /api/v1/tickets/:ticketId/assign");
  console.log("  └─ Assign user to ticket in Redmine");
  console.log("  GET    /api/v1/tickets/:ticketId/time-entries");
  console.log("  └─ Get time tracking information\n");

  console.log("📊 Analytics & History:");
  console.log("  GET    /api/v1/tickets/:ticketId/history");
  console.log("  └─ Get ticket change history");
  console.log("  GET    /api/v1/stats/tickets");
  console.log("  └─ Get ticket statistics\n");

  console.log("=".repeat(60));
  console.log("✨ API is ready to handle requests");
  console.log("=".repeat(60) + "\n");
});
