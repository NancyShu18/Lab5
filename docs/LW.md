# Лабораторная работа №6

## Шаблоны проектирования GoF

### Порождающие шаблоны

#### 1. Singleton 

**Общее назначение**: Гарантирует, что класс имеет только один экземпляр, и предоставляет глобальную точку доступа к этому экземпляру.

**Назначение в проекте**: Обеспечивает единственный экземпляр подключения к базе данных PostgreSQL, предотвращая создание множественных соединений и экономя ресурсы системы.

**UML-диаграмма**:
![alt text](<images/Singleton.png>)

**Фрагмент кода**:
```javascript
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
```

#### 2. Factory Method

**Общее назначение**: Определяет интерфейс для создания объекта, но позволяет подклассам изменять тип создаваемых объектов.

**Назначение в проекте**: Создает стандартизированные объекты ответов API (успешные и с ошибками), обеспечивая единообразный формат ответов во всем приложении.

**UML-диаграмма**:
![alt text](<images/Factory Method.png>)

**Фрагмент кода**:
```javascript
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

// Пример использования
res.json(ResponseFactory.success({
  tickets: result.rows.map((row) => TicketFacade.mapTicketShort(row)),
  totalCount: countResult.rows[0].total_count
}));
```

#### 3. Builder

**Общее назначение**: Позволяет создавать сложные объекты пошагово, используя один и тот же строительный код для получения различных представлений объектов.

**Назначение в проекте**: Конструирует объекты тикетов с гибкой настройкой полей, позволяя создавать как полные, так и сокращенные представления.

**UML-диаграмма**:
![alt text](<images/Builder.png>)

**Фрагмент кода**:
```javascript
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

// Использование
static mapTicket(row) {
  return new TicketBuilder()
    .setTicketId(row.ticket_id)
    .setSubject(row.subject)
    .setDescription(row.description)
    .setStatus(row.status)
    .setRedmineIssueId(row.redmine_issue_id)
    .setLastSyncAt(row.last_sync_at ? 
      new Date(row.last_sync_at).toISOString().replace(/\.\d{3}Z$/, "Z") : null)
    .build();
}
```

### Структурные шаблоны

#### 1. Facade

**Общее назначение**: Предоставляет простой интерфейс к сложной системе классов, библиотеке или фреймворку.

**Назначение в проекте**: Предоставляет унифицированный интерфейс для работы с тикетами, включая маппинг данных из БД, создание ошибок и формирование ответов.

**UML-диаграмма**:
![alt text](<images/Facade.png>)

**Фрагмент кода**:
```javascript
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
```

#### 2. Decorator

**Общее назначение**: Динамически добавляет объекту новые обязанности, являясь гибкой альтернативой созданию подклассов для расширения функциональности.

**Назначение в проекте**: обавляет функциональность логирования к обработчикам HTTP-запросов без изменения их исходного кода.

**UML-диаграмма**:
![alt text](<images/Decorator.png>)

**Фрагмент кода**:
```javascript
// Базовый декоратор для логирования
function withLogging(handler) {
  return async (req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    return handler(req, res, next);
  };
}

// Декоратор для сбора метрик
function withMetrics(handler) {
  return async (req, res, next) => {
    const start = Date.now();
    const result = await handler(req, res, next);
    const duration = Date.now() - start;
    console.log(`Request to ${req.path} took ${duration}ms`);
    // Отправка метрик в систему мониторинга
    return result;
  };
}

// Декоратор для кеширования
function withCache(ttlSeconds = 60) {
  const cache = new Map();
  
  return function(handler) {
    return async (req, res, next) => {
      const cacheKey = `${req.method}:${req.path}:${JSON.stringify(req.query)}`;
      const cached = cache.get(cacheKey);
      
      if (cached && Date.now() - cached.timestamp < ttlSeconds * 1000) {
        return res.json(cached.data);
      }
      
      // Сохраняем оригинальный метод res.json для перехвата ответа
      const originalJson = res.json;
      res.json = function(data) {
        cache.set(cacheKey, { data, timestamp: Date.now() });
        return originalJson.call(this, data);
      };
      
      return handler(req, res, next);
    };
  };
}

// Использование декораторов
app.get(
  "/api/v1/tickets",
  withLogging,
  withMetrics,
  withCache(30), // кеширование на 30 секунд
  async (req, res) => {
    // Логика обработки запроса
  }
);
```

#### 3. Adapter

**Общее назначение**: Преобразует интерфейс одного класса в интерфейс другого, ожидаемый клиентом, обеспечивая совместную работу классов с несовместимыми интерфейсами.

**Назначение в проекте**: Адаптирует форматы дат между PostgreSQL (ISO) и JavaScript (Date), а также обеспечивает совместимость с внешними API.

**UML-диаграмма**:
![alt text](<images/Adapter.png>)

**Фрагмент кода**:
```javascript
// Интерфейс адаптера
class DateAdapterTarget {
  formatDate(date) {
    throw new Error('Method not implemented');
  }
  
  parseDate(dateString) {
    throw new Error('Method not implemented');
  }
}

// Адаптер для PostgreSQL формата
class PostgreSQLDateAdapter extends DateAdapterTarget {
  formatDate(date) {
    if (!date) return null;
    return date.toISOString();
  }
  
  parseDate(dateString) {
    if (!dateString) return null;
    return new Date(dateString);
  }
}

// Адаптер для Redmine формата (YYYY-MM-DD)
class RedmineDateAdapter extends DateAdapterTarget {
  formatDate(date) {
    if (!date) return null;
    return date.toISOString().split('T')[0];
  }
  
  parseDate(dateString) {
    if (!dateString) return null;
    return new Date(dateString + 'T00:00:00Z');
  }
}

// Фасад для работы с датами
class DateAdapter {
  static postgres = new PostgreSQLDateAdapter();
  static redmine = new RedmineDateAdapter();
  
  static toISOString(date) {
    return this.postgres.formatDate(date);
  }
  
  static toPostgresFormat(isoString) {
    return isoString;
  }
  
  static toRedmineFormat(date) {
    return this.redmine.formatDate(date);
  }
  
  static fromRedmineFormat(redmineDate) {
    return this.redmine.parseDate(redmineDate);
  }
}

// Использование в коде
lastSyncAt: DateAdapter.toISOString(row.last_sync_at)
```

#### 4. Proxy

**Общее назначение**: Предоставляет суррогатный объект, который контролирует доступ к другому объекту, перехватывая и фильтруя вызовы.

**Назначение в проекте**: Реализует кеширование запросов к базе данных и контроль доступа к тикетам на основе прав пользователя.

**UML-диаграмма**:
![alt text](<images/Proxy.png>)

**Фрагмент кода**:
```javascript
// Интерфейс репозитория
class TicketRepository {
  async findById(id) {
    throw new Error('Method not implemented');
  }
  
  async save(ticket) {
    throw new Error('Method not implemented');
  }
  
  async delete(id) {
    throw new Error('Method not implemented');
  }
}

// Реальная реализация
class RealTicketRepository extends TicketRepository {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async findById(id) {
    const result = await this.pool.query(
      'SELECT * FROM tickets WHERE ticket_id = $1',
      [id]
    );
    return result.rows[0] ? TicketFacade.mapTicket(result.rows[0]) : null;
  }

  async save(ticket) {
    const { ticketId, subject, description, status } = ticket;
    const result = await this.pool.query(
      `INSERT INTO tickets (ticket_id, subject, description, status)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (ticket_id) 
       DO UPDATE SET subject = $2, description = $3, status = $4, updated_at = NOW()
       RETURNING *`,
      [ticketId, subject, description, status]
    );
    return TicketFacade.mapTicket(result.rows[0]);
  }

  async delete(id) {
    const result = await this.pool.query(
      'DELETE FROM tickets WHERE ticket_id = $1',
      [id]
    );
    return result.rowCount > 0;
  }
}

// Прокси для кеширования
class CachingProxy extends TicketRepository {
  constructor(realRepository, cacheTimeout = 60000) {
    super();
    this.realRepository = realRepository;
    this.cache = new Map();
    this.cacheTimeout = cacheTimeout;
  }

  async findById(id) {
    // Проверка кеша
    const cached = this.cache.get(id);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      console.log(`Cache hit for ticket ${id}`);
      return cached.data;
    }

    // Запрос к реальному репозиторию
    console.log(`Cache miss for ticket ${id}`);
    const ticket = await this.realRepository.findById(id);
    
    if (ticket) {
      this.cache.set(id, { data: ticket, timestamp: Date.now() });
    }
    
    return ticket;
  }

  async save(ticket) {
    // При сохранении инвалидируем кеш
    const result = await this.realRepository.save(ticket);
    this.invalidateCache(ticket.ticketId);
    return result;
  }

  async delete(id) {
    const result = await this.realRepository.delete(id);
    this.invalidateCache(id);
    return result;
  }

  invalidateCache(id) {
    this.cache.delete(id);
  }
}

// Прокси для контроля доступа
class AccessControlProxy extends TicketRepository {
  constructor(realRepository, user) {
    super();
    this.realRepository = realRepository;
    this.user = user;
  }

  async findById(id) {
    if (!this.checkAccess('read', id)) {
      throw new Error('Access denied');
    }
    return this.realRepository.findById(id);
  }

  async save(ticket) {
    if (!this.checkAccess('write', ticket.ticketId)) {
      throw new Error('Access denied');
    }
    return this.realRepository.save(ticket);
  }

  async delete(id) {
    if (!this.checkAccess('delete', id)) {
      throw new Error('Access denied');
    }
    return this.realRepository.delete(id);
  }

  checkAccess(operation, ticketId) {
    // Логика проверки прав доступа
    // Например, только администраторы могут удалять
    if (operation === 'delete' && this.user?.role !== 'admin') {
      return false;
    }
    return true;
  }
}

// Использование прокси
const realRepo = new RealTicketRepository(pool);
const cachedRepo = new CachingProxy(realRepo, 30000); // 30 секунд кеширования

// В обработчике запроса
app.get("/api/v1/tickets/:ticketId", async (req, res) => {
  try {
    // Создаем прокси с контролем доступа для конкретного пользователя
    const accessProxy = new AccessControlProxy(cachedRepo, req.user);
    const ticket = await accessProxy.findById(req.params.ticketId);
    
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    
    res.json(ResponseFactory.success(ticket));
  } catch (error) {
    if (error.message === 'Access denied') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});
```

### Поведенческие шаблоны

#### 1. State

**Общее назначение**: Позволяет объекту изменять свое поведение при изменении его внутреннего состояния.

**Назначение в проекте**: Управляет переходами между статусами тикета, определяя допустимые переходы и предотвращая некорректные изменения состояния.

**UML-диаграмма**:
![alt text](<images/State.png>)

**Фрагмент кода**:
```javascript
class TicketState {
  static allowedStatuses = [
    "NEW",
    "QUEUED",
    "IN_PROGRESS",
    "WAITING_USER",
    "DONE",
    "CLOSED",
  ];

  static transitions = {
    NEW: ["QUEUED", "IN_PROGRESS", "CLOSED"],
    QUEUED: ["IN_PROGRESS", "WAITING_USER", "CLOSED"],
    IN_PROGRESS: ["WAITING_USER", "DONE", "CLOSED"],
    WAITING_USER: ["IN_PROGRESS", "DONE", "CLOSED"],
    DONE: ["CLOSED"],
    CLOSED: [],
  };

  static canTransition(from, to) {
    return this.transitions[from]?.includes(to) || false;
  }

  static isValid(status) {
    return TicketState.allowedStatuses.includes(status);
  }

  static getNextStates(status) {
    return this.transitions[status] || [];
  }
}

// Использование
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
```

#### 2. Strategy

**Общее назначение**: Определяет семейство алгоритмов, инкапсулирует каждый из них и делает их взаимозаменяемыми.

**Назначение в проекте**: Реализует различные стратегии валидации данных (статус, UUID), позволяя легко добавлять новые типы валидации.

**UML-диаграмма**:
![alt text](<images/Strategy.png>)

**Фрагмент кода**:
```javascript
// Интерфейс стратегии
class ValidationStrategy {
  validate(value) {
    throw new Error('Method must be implemented');
  }
}

// Конкретные стратегии
class StatusValidationStrategy extends ValidationStrategy {
  validate(status) {
    return TicketState.isValid(status);
  }
}

class UUIDValidationStrategy extends ValidationStrategy {
  validate(value) {
    return uuidValidate(value);
  }
}

class EmailValidationStrategy extends ValidationStrategy {
  validate(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

class PhoneValidationStrategy extends ValidationStrategy {
  validate(phone) {
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    return phoneRegex.test(phone);
  }
}

// Контекст использования стратегий
class ValidatorContext {
  constructor(strategy = null) {
    this.strategy = strategy;
  }

  setStrategy(strategy) {
    this.strategy = strategy;
  }

  validate(value) {
    if (!this.strategy) {
      throw new Error('No validation strategy set');
    }
    return this.strategy.validate(value);
  }
}

// Создание экземпляров стратегий
const statusValidator = new StatusValidationStrategy();
const uuidValidator = new UUIDValidationStrategy();
const emailValidator = new EmailValidationStrategy();

// Использование
if (!uuidValidator.validate(ticketId)) {
  return {
    type: "error",
    code: 400,
    body: TicketFacade.error("VALIDATION_ERROR", "Invalid ticketId format")
  };
}

const isValidStatus = (status) => statusValidator.validate(status);
```

#### 3. Command

**Общее назначение**: Превращает запросы в объекты, позволяя передавать их как аргументы при вызове методов, ставить запросы в очередь, логировать их, а также поддерживать отмену операций.

**Назначение в проекте**: Инкапсулирует операции над тикетами (создание, обновление, удаление) в отдельные классы, что позволяет унифицировать обработку и добавлять дополнительные возможности.

**UML-диаграмма**:
![alt text](<images/Command.png>)

**Фрагмент кода**:
```javascript
// Базовый интерфейс команды
class Command {
  async execute() {
    throw new Error('execute method must be implemented');
  }
  
  async undo() {
    throw new Error('undo method must be implemented');
  }
}

// Команда создания тикета
class CreateTicketCommand extends Command {
  constructor(pool, data) {
    super();
    this.pool = pool;
    this.data = data;
    this.createdTicketId = null;
    this.createdAt = null;
  }

  async execute() {
    const { ticketId, subject, description, status } = this.data;

    // Валидация
    if (!ticketId || !subject || !description || !status) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Missing required fields")
      };
    }

    if (!uuidValidator.validate(ticketId)) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Invalid ticketId format")
      };
    }

    // Проверка существования
    const existing = await this.pool.query(
      "SELECT ticket_id FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );

    if (existing.rows.length > 0) {
      return {
        type: "error",
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Ticket with this ID already exists")
      };
    }

    // Выполнение команды
    const result = await this.pool.query(
      `
      INSERT INTO tickets (ticket_id, subject, description, status, redmine_issue_id, last_sync_at)
      VALUES ($1, $2, $3, $4, NULL, NULL)
      RETURNING ticket_id, subject, description, status, redmine_issue_id, last_sync_at
      `,
      [ticketId, subject, description, status]
    );

    this.createdTicketId = ticketId;
    this.createdAt = new Date();

    return {
      type: "success",
      code: 201,
      body: TicketFacade.mapTicket(result.rows[0]),
    };
  }

  async undo() {
    if (!this.createdTicketId) {
      return false;
    }

    await this.pool.query(
      "DELETE FROM tickets WHERE ticket_id = $1",
      [this.createdTicketId]
    );
    
    return true;
  }
}

// Команда обновления тикета
class UpdateTicketCommand extends Command {
  constructor(pool, ticketId, newData) {
    super();
    this.pool = pool;
    this.ticketId = ticketId;
    this.newData = newData;
    this.oldData = null;
  }

  async execute() {
    // Сохраняем старые данные для возможности отмены
    const currentResult = await this.pool.query(
      "SELECT * FROM tickets WHERE ticket_id = $1",
      [this.ticketId]
    );

    if (currentResult.rows.length === 0) {
      return {
        type: "error",
        code: 404,
        body: TicketFacade.error("NOT_FOUND", "Ticket not found")
      };
    }

    this.oldData = currentResult.rows[0];

    const { subject, description, status } = this.newData;

    const updatedResult = await this.pool.query(
      `
      UPDATE tickets
      SET
        subject = COALESCE($2, subject),
        description = COALESCE($3, description),
        status = COALESCE($4, status),
        updated_at = NOW()
      WHERE ticket_id = $1
      RETURNING *
      `,
      [this.ticketId, subject || null, description || null, status || null]
    );

    return {
      type: "success",
      code: 200,
      body: TicketFacade.mapTicket(updatedResult.rows[0])
    };
  }

  async undo() {
    if (!this.oldData) {
      return false;
    }

    await this.pool.query(
      `
      UPDATE tickets
      SET subject = $2, description = $3, status = $4, updated_at = NOW()
      WHERE ticket_id = $1
      `,
      [this.ticketId, this.oldData.subject, this.oldData.description, this.oldData.status]
    );
    
    return true;
  }
}

// Инвокер команд
class CommandInvoker {
  constructor() {
    this.history = [];
  }

  async executeCommand(command) {
    const result = await command.execute();
    if (result.type === 'success') {
      this.history.push(command);
    }
    return result;
  }

  async undoLast() {
    if (this.history.length === 0) {
      return false;
    }
    
    const lastCommand = this.history.pop();
    return await lastCommand.undo();
  }

  getHistory() {
    return this.history.map((cmd, index) => ({
      index,
      type: cmd.constructor.name,
      timestamp: cmd.createdAt || cmd.updatedAt || new Date()
    }));
  }
}

// Использование
const invoker = new CommandInvoker();

app.post("/api/v1/tickets", withLogging(async (req, res) => {
  const command = new CreateTicketCommand(pool, req.body);
  const result = await invoker.executeCommand(command);
  return res.status(result.code).json(result.body);
}));

// Эндпоинт для отмены последней операции
app.post("/api/v1/undo", withLogging(async (req, res) => {
  const undone = await invoker.undoLast();
  res.json(ResponseFactory.success({ undone }));
}));
```

#### 4. Observer

**Общее назначение**: Определяет зависимость "один ко многим" между объектами, при которой изменение состояния одного объекта приводит к уведомлению и обновлению всех зависимых объектов.

**Назначение в проекте**: Реализует систему событий для отслеживания изменений тикетов, позволяя различным компонентам системы реагировать на эти изменения.

**UML-диаграмма**:
![alt text](<images/Observer.png>)

**Фрагмент кода**:
```javascript
// Интерфейс наблюдателя
class Observer {
  update(event, data) {
    throw new Error('Method must be implemented');
  }
}

// Субъект (издатель событий)
class TicketEventEmitter {
  constructor() {
    this.events = new Map();
  }

  on(event, observer) {
    if (!this.events.has(event)) {
      this.events.set(event, []);
    }
    this.events.get(event).push(observer);
  }

  off(event, observer) {
    if (!this.events.has(event)) return;
    
    const observers = this.events.get(event);
    const index = observers.indexOf(observer);
    if (index !== -1) {
      observers.splice(index, 1);
    }
  }

  emit(event, data) {
    if (!this.events.has(event)) return;
    
    this.events.get(event).forEach(observer => {
      observer.update(event, data);
    });
  }
}

// Конкретные наблюдатели

// Логирование событий
class LoggerObserver extends Observer {
  update(event, data) {
    console.log(`[${new Date().toISOString()}] Event: ${event}`, data);
    
    // Можно также писать в файл
    // fs.appendFileSync('events.log', `${new Date().toISOString()} - ${event}: ${JSON.stringify(data)}\n`);
  }
}

// Отправка уведомлений
class NotificationObserver extends Observer {
  async update(event, data) {
    const notifications = {
      'ticket.created': {
        subject: 'Новый тикет создан',
        message: `Тикет ${data.ticketId}: ${data.subject}`
      },
      'ticket.assigned': {
        subject: 'Тикет назначен',
        message: `Тикет ${data.ticketId} назначен пользователю ${data.assignee}`
      },
      'ticket.statusChanged': {
        subject: 'Статус тикета изменен',
        message: `Тикет ${data.ticketId}: ${data.oldStatus} → ${data.newStatus}`
      }
    };

    const notification = notifications[event];
    if (notification) {
      // Здесь была бы реальная отправка уведомлений
      console.log(`Sending notification: ${notification.subject} - ${notification.message}`);
      
      // Например, через WebSocket
      // websocket.broadcast(JSON.stringify({ event, data }));
    }
  }
}

// Запись в историю
class HistoryObserver extends Observer {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async update(event, data) {
    if (event === 'ticket.statusChanged') {
      await this.pool.query(
        `
        INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
        VALUES ($1, 'status', $2, $3, $4)
        `,
        [data.ticketId, data.oldStatus, data.newStatus, data.changedBy || 'system']
      );
    }
  }
}

// Сервис с поддержкой событий
class TicketService {
  constructor(pool, eventEmitter) {
    this.pool = pool;
    this.eventEmitter = eventEmitter;
  }

  async createTicket(data) {
    const { ticketId, subject, description, status } = data;
    
    const result = await this.pool.query(
      `
      INSERT INTO tickets (ticket_id, subject, description, status)
      VALUES ($1, $2, $3, $4)
      RETURNING *
      `,
      [ticketId, subject, description, status]
    );

    const ticket = TicketFacade.mapTicket(result.rows[0]);
    
    // Генерируем события
    this.eventEmitter.emit('ticket.created', {
      ticketId: ticket.ticketId,
      subject: ticket.subject,
      status: ticket.status,
      timestamp: new Date()
    });

    return ticket;
  }

  async updateTicket(ticketId, updates) {
    const currentResult = await this.pool.query(
      "SELECT * FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );

    if (currentResult.rows.length === 0) {
      throw new Error('Ticket not found');
    }

    const current = currentResult.rows[0];
    const { subject, description, status } = updates;

    const result = await this.pool.query(
      `
      UPDATE tickets
      SET
        subject = COALESCE($2, subject),
        description = COALESCE($3, description),
        status = COALESCE($4, status),
        updated_at = NOW()
      WHERE ticket_id = $1
      RETURNING *
      `,
      [ticketId, subject || null, description || null, status || null]
    );

    const updated = TicketFacade.mapTicket(result.rows[0]);

    // Генерируем события для измененных полей
    if (status && status !== current.status) {
      this.eventEmitter.emit('ticket.statusChanged', {
        ticketId,
        oldStatus: current.status,
        newStatus: status,
        timestamp: new Date()
      });
    }

    if (subject && subject !== current.subject) {
      this.eventEmitter.emit('ticket.updated', {
        ticketId,
        field: 'subject',
        oldValue: current.subject,
        newValue: subject,
        timestamp: new Date()
      });
    }

    return updated;
  }
}

// Инициализация и использование
const eventEmitter = new TicketEventEmitter();
const logger = new LoggerObserver();
const notifier = new NotificationObserver();
const history = new HistoryObserver(pool);

// Подписка наблюдателей
eventEmitter.on('ticket.created', logger);
eventEmitter.on('ticket.created', notifier);
eventEmitter.on('ticket.created', history);

eventEmitter.on('ticket.statusChanged', logger);
eventEmitter.on('ticket.statusChanged', notifier);
eventEmitter.on('ticket.statusChanged', history);

// Создание сервиса
const ticketService = new TicketService(pool, eventEmitter);

// Использование в обработчиках
app.post("/api/v1/tickets", withLogging(async (req, res) => {
  try {
    const ticket = await ticketService.createTicket(req.body);
    res.status(201).json(ResponseFactory.success(ticket));
  } catch (error) {
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", error.message));
  }
}));
```

#### 5. Template Method

**Общее назначение**: Определяет скелет алгоритма в методе, оставляя определение некоторых шагов подклассам, позволяя подклассам переопределять определенные шаги без изменения структуры алгоритма.

**Назначение в проекте**: Создает шаблон для обработки HTTP-запросов с общей логикой валидации, аутентификации и обработки ошибок, позволяя конкретным обработчикам реализовывать только специфичную логику.

**UML-диаграмма**:
![alt text](<images/Template Method.png>)

**Фрагмент кода**:
```javascript
// Базовый класс с шаблонным методом
class RequestHandler {
  async handle(req, res) {
    try {
      // Шаг 1: Проверка необходимости аутентификации
      if (this.requiresAuth()) {
        // Шаг 2: Аутентификация
        const authenticated = await this.authenticate(req);
        if (!authenticated) {
          return res.status(401).json(
            TicketFacade.error("UNAUTHORIZED", "Authentication required")
          );
        }
      }

      // Шаг 3: Валидация
      const validationError = await this.validate(req);
      if (validationError) {
        return res.status(validationError.code || 400).json(validationError.body);
      }

      // Шаг 4: Выполнение основного действия
      const result = await this.execute(req);
      
      // Шаг 5: Форматирование ответа
      return this.formatResponse(res, result);
      
    } catch (error) {
      // Шаг 6: Обработка ошибок
      return this.handleError(res, error);
    }
  }

  // Методы с реализацией по умолчанию (могут быть переопределены)
  requiresAuth() {
    return false;
  }

  async authenticate(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader) return false;

    const token = authHeader.split(' ')[1];
    if (!token) return false;

    try {
      req.user = jwt.verify(token, JWT_SECRET);
      return true;
    } catch {
      return false;
    }
  }

  async validate(req) {
    return null; // Нет ошибок валидации
  }

  formatResponse(res, data) {
    return res.json(ResponseFactory.success(data));
  }

  handleError(res, error) {
    console.error('Request handler error:', error);
    
    if (error.name === 'NotFoundError') {
      return res.status(404).json(
        TicketFacade.error("NOT_FOUND", error.message)
      );
    }
    
    if (error.name === 'ValidationError') {
      return res.status(400).json(
        TicketFacade.error("VALIDATION_ERROR", error.message, error.details)
      );
    }
    
    return res.status(500).json(
      TicketFacade.error("INTERNAL_ERROR", "Internal server error")
    );
  }

  // Абстрактный метод - должен быть реализован
  async execute(req) {
    throw new Error('execute method must be implemented');
  }
}

// Пользовательские ошибки
class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
  }
}

class ValidationError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

// Конкретная реализация для получения тикета
class GetTicketHandler extends RequestHandler {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async validate(req) {
    const { ticketId } = req.params;
    
    if (!uuidValidator.validate(ticketId)) {
      return {
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Invalid ticketId format", {
          field: "ticketId",
          reason: "must be valid UUID"
        })
      };
    }
    
    return null;
  }

  async execute(req) {
    const { ticketId } = req.params;
    
    const result = await this.pool.query(
      "SELECT * FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );
    
    if (result.rows.length === 0) {
      throw new NotFoundError(`Ticket ${ticketId} not found`);
    }
    
    return TicketFacade.mapTicket(result.rows[0]);
  }
}

// Конкретная реализация для создания тикета
class CreateTicketHandler extends RequestHandler {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  requiresAuth() {
    return true;
  }

  async validate(req) {
    const { ticketId, subject, description, status } = req.body;
    const errors = [];

    if (!ticketId) {
      errors.push({ field: 'ticketId', reason: 'required' });
    } else if (!uuidValidator.validate(ticketId)) {
      errors.push({ field: 'ticketId', reason: 'must be valid UUID' });
    }

    if (!subject) {
      errors.push({ field: 'subject', reason: 'required' });
    } else if (subject.length > 255) {
      errors.push({ field: 'subject', reason: 'must be <= 255 characters' });
    }

    if (!description) {
      errors.push({ field: 'description', reason: 'required' });
    }

    if (!status) {
      errors.push({ field: 'status', reason: 'required' });
    } else if (!TicketState.isValid(status)) {
      errors.push({ 
        field: 'status', 
        reason: `must be one of: ${TicketState.allowedStatuses.join(', ')}` 
      });
    }

    if (errors.length > 0) {
      return {
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Validation failed", { errors })
      };
    }

    // Проверка уникальности
    const existing = await this.pool.query(
      "SELECT ticket_id FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );

    if (existing.rows.length > 0) {
      return {
        code: 400,
        body: TicketFacade.error("VALIDATION_ERROR", "Ticket with this ID already exists", {
          field: "ticketId",
          reason: "must be unique"
        })
      };
    }

    return null;
  }

  async execute(req) {
    const { ticketId, subject, description, status } = req.body;
    
    const result = await this.pool.query(
      `
      INSERT INTO tickets (ticket_id, subject, description, status)
      VALUES ($1, $2, $3, $4)
      RETURNING *
      `,
      [ticketId, subject, description, status]
    );

    // Запись в историю
    await this.pool.query(
      `
      INSERT INTO ticket_history (ticket_id, field_name, old_value, new_value, changed_by)
      VALUES ($1, 'status', NULL, $2, $3)
      `,
      [ticketId, status, req.user?.userId || 'system']
    );

    return TicketFacade.mapTicket(result.rows[0]);
  }

  formatResponse(res, data) {
    return res.status(201).json(ResponseFactory.success(data));
  }
}

// Использование шаблонного метода
const getTicketHandler = new GetTicketHandler(pool);
const createTicketHandler = new CreateTicketHandler(pool);

app.get("/api/v1/tickets/:ticketId", withLogging((req, res) => 
  getTicketHandler.handle(req, res)
));

app.post("/api/v1/tickets", withLogging((req, res) => 
  createTicketHandler.handle(req, res)
));
```

## Шаблоны проектирования GRASP

### Роли (обязанности) классов

#### 1. Information Expert

**Проблема**: Распределение обязанностей между классами таким образом, чтобы каждый класс имел доступ к необходимой информации для выполнения своих функций.

**Решение**: Назначить обязанность тому классу, который обладает наибольшим объемом информации, необходимой для ее выполнения, что обеспечивает инкапсуляцию и минимизирует распространение данных.

**Фрагмент кода**:
```javascript
class TicketState {
  static allowedStatuses = [
    "NEW", "QUEUED", "IN_PROGRESS", 
    "WAITING_USER", "DONE", "CLOSED"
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
}
```

**Результаты**: Класс `TicketState` является экспертом по статусам тикетов и правилам переходов, что обеспечивает высокую связность и инкапсуляцию логики управления состояниями.

**Связь с другими паттернами**: Связан с паттерном **State** из GoF, который также делегирует поведение, зависящее от состояния, объекту, представляющему текущее состояние. Информационный эксперт определяет, почему логика переходов должна находиться именно в классе `TicketState`, а не распределяться по другим классам.

#### 2. Creator

**Проблема**: Определение класса, ответственного за создание экземпляров других классов, для обеспечения правильной инициализации и связывания объектов.

**Решение**: Класс B должен создавать экземпляры класса A, если выполняется одно или несколько условий: B агрегирует объекты A, B содержит объекты A, B записывает объекты A, B использует объекты A наиболее тесно, или B обладает инициализирующими данными для создания A.

**Фрагмент кода**:
```javascript
class TicketFacade {
  static mapTicket(row) {
    return new TicketBuilder() // Creator создает объекты TicketBuilder
      .setTicketId(row.ticket_id)
      .setSubject(row.subject)
      .setDescription(row.description)
      .setStatus(row.status)
      .setRedmineIssueId(row.redmine_issue_id)
      .setLastSyncAt(row.last_sync_at)
      .build();
  }
}
```

**Результаты**: `TicketFacade` выступает в роли создателя, конструируя объекты тикетов через `TicketBuilder`. Это обеспечивает централизованное место создания объектов и снижает связанность между клиентским кодом и процессом конструирования.

**Связь с другими паттернами**: Принцип Creator тесно связан с порождающими паттернами GoF, в частности с **Builder**, **Factory Method** и **Abstract Factory**. В данном случае Creator определяет, что `TicketFacade` должен создавать объекты через `TicketBuilder`, что является реализацией паттерна Builder.

#### 3. Controller

**Проблема**: Обработка входных системных событий, поступающих от пользовательского интерфейса или внешних систем, без смешивания логики представления с логикой предметной области.

**Решение**: Назначается класс, который отвечает за обработку системных событий, делегируя выполнение соответствующим сервисам или объектам предметной области. Контроллер выступает посредником между внешним миром и внутренней логикой системы.

**Фрагмент кода**:
```javascript
// Контроллер для работы с тикетами
app.get("/api/v1/tickets/:ticketId", withLogging(async (req, res) => {
  try {
    const { ticketId } = req.params;
    
    if (!validateUUID(ticketId)) {
      return res.status(400).json(
        createErrorResponse("VALIDATION_ERROR", "Invalid ticketId format")
      );
    }

    const result = await pool.query(
      "SELECT * FROM tickets WHERE ticket_id = $1",
      [ticketId]
    );

    if (result.rows.length === 0) {
      return res.status(404)
        .json(createErrorResponse("NOT_FOUND", "Ticket not found"));
    }

    res.json(ResponseFactory.success(mapTicket(result.rows[0])));
  } catch {
    res.status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Internal server error"));
  }
}));
```

**Результаты**: Контроллеры обрабатывают HTTP-запросы, выполняя валидацию входных данных, делегирование запросов к базе данных и формирование ответов. Это обеспечивает четкое разделение между уровнем представления (HTTP) и уровнем предметной области.

**Связь с другими паттернами**: Принцип Controller реализует паттерн **Front Controller** из J2EE и тесно связан с паттерном **MVC (Model-View-Controller)**. В контексте GoF, контроллеры часто используют паттерны **Command** для инкапсуляции запросов и **Facade** для упрощения работы со сложной подсистемой.

#### 4. Low Coupling

**Проблема**: Минимизация зависимостей между классами для повышения повторного использования, упрощения поддержки и снижения влияния изменений в одном классе на другие классы.

**Решение**: Обязанности распределяются таким образом, чтобы связанность между классами оставалась низкой. Классы должны зависеть от абстракций, а не от конкретных реализаций, и иметь минимальное количество связей с другими классами.

**Фрагмент кода**:
```javascript
// Низкая связанность - класс зависит только от абстракций
class CreateTicketCommand {
  constructor(pool, data) {
    this.pool = pool;      // Зависимость только от пула соединений
    this.data = data;      // и данных запроса
  }

  async execute() {
    // Команда не зависит от конкретных обработчиков запросов
    // или форматов ответов напрямую
    const result = await this.pool.query(
      "INSERT INTO tickets ... RETURNING *",
      [this.data.ticketId, this.data.subject, this.data.description, this.data.status]
    );
    
    return {
      type: "success",
      code: 201,
      body: TicketFacade.mapTicket(result.rows[0])
    };
  }
}
```

**Результаты**: Класс `CreateTicketCommand` имеет минимальные зависимости (только от пула соединений и данных запроса), что упрощает его тестирование, модификацию и повторное использование в различных контекстах.

**Связь с другими паттернами**: Принцип Low Coupling тесно связан с паттерном **Dependency Injection**, который предоставляет механизмы для внедрения зависимостей, и с принципом **Dependency Inversion**, который предписывает зависеть от абстракций. Также низкая связанность является предпосылкой для применения многих структурных паттернов, таких как **Adapter**, **Proxy** и **Facade**.

#### 5. High Cohesion

**Проблема**: Обеспечение того, чтобы классы имели четко определенные, сфокусированные обязанности и не становились "божественными объектами", выполняющими множество несвязанных функций.

**Решение**: Обязанности распределяются таким образом, чтобы каждый класс имел тесно связанные, логически сгруппированные функции. Класс должен иметь одну четкую цель и все его методы должны способствовать достижению этой цели.

**Фрагмент кода**:
```javascript
// Высокая связность - каждый класс занимается только валидацией
class StatusValidationStrategy {
  validate(status) {
    return TicketState.allowedStatuses.includes(status);
  }
}

class UUIDValidationStrategy {
  validate(value) {
    return uuidValidate(value);
  }
}

class EmailValidationStrategy {
  validate(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}
```

**Результаты**: Каждый класс имеет четко определенную, единственную ответственность (валидация конкретного типа данных), что делает код более понятным, тестируемым и поддерживаемым. Изменения в логике валидации одного типа не влияют на валидацию других типов.

**Связь с другими паттернами**: Принцип High Cohesion является основой для применения паттерна **Strategy**, где каждый класс стратегии инкапсулирует один конкретный алгоритм. Также он тесно связан с принципом **Single Responsibility** из SOLID и является предпосылкой для применения многих поведенческих паттернов.

### Принципы разработки

#### 1. Open/Closed Principle

**Проблема**: Необходимость проектирования модулей таким образом, чтобы они были открыты для расширения функциональности, но закрыты для модификации существующего кода, что предотвращает внесение ошибок при добавлении нового функционала.

**Решение**: Использование абстракций, интерфейсов и полиморфизма для добавления нового функционала через создание новых классов, реализующих существующие интерфейсы, без изменения уже написанного и протестированного кода.

**Фрагмент кода**:
```javascript
// Базовый класс стратегии валидации
class ValidationStrategy {
  validate(value) {
    throw new Error('Method must be implemented');
  }
}

// Расширение без изменения существующего кода
class StatusValidationStrategy extends ValidationStrategy {
  validate(status) {
    return TicketState.allowedStatuses.includes(status);
  }
}

class UUIDValidationStrategy extends ValidationStrategy {
  validate(value) {
    return uuidValidate(value);
  }
}

// Новые стратегии можно добавлять без изменения существующего кода
class EmailValidationStrategy extends ValidationStrategy {
  validate(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

class PhoneValidationStrategy extends ValidationStrategy {
  validate(phone) {
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    return phoneRegex.test(phone);
  }
}
```

**Результаты**: Система валидации легко расширяется новыми типами валидации без модификации существующих классов стратегий. Клиентский код, использующий базовый класс `ValidationStrategy`, продолжает работать без изменений при добавлении новых стратегий.

**Связь с другими паттернами**: Принцип Open/Closed тесно связан с паттерном **Strategy**, где каждый новый алгоритм реализуется как отдельный класс стратегии. Также он связан с паттерном **Template Method**, который определяет скелет алгоритма, позволяя подклассам переопределять отдельные шаги. Паттерн **Decorator** также следует этому принципу, позволяя добавлять новое поведение объектам без изменения их кода.

#### 2. Dependency Inversion Principle

**Проблема**: Высокоуровневые модули не должны зависеть от низкоуровневых модулей; оба типа модулей должны зависеть от абстракций. Абстракции не должны зависеть от деталей; детали должны зависеть от абстракций.

**Решение**: Введение интерфейсов или абстрактных классов, которые определяют контракт взаимодействия, и зависимость от этих абстракций, а не от конкретных реализаций. Конкретные реализации затем подставляются через механизмы внедрения зависимостей.

**Фрагмент кода**:
```javascript
// Абстракция (интерфейс)
class TicketRepository {
  async findById(id) {
    throw new Error('Method not implemented');
  }
  
  async save(ticket) {
    throw new Error('Method not implemented');
  }
}

// Конкретная реализация
class PostgresTicketRepository extends TicketRepository {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async findById(id) {
    const result = await this.pool.query(
      'SELECT * FROM tickets WHERE ticket_id = $1',
      [id]
    );
    return result.rows[0] ? TicketFacade.mapTicket(result.rows[0]) : null;
  }
}

// Класс зависит от абстракции, а не от конкретной реализации
class TicketService {
  constructor(repository) { // инверсия зависимости
    this.repository = repository;
  }

  async getTicket(id) {
    return this.repository.findById(id);
  }
}

// Использование
const repository = new PostgresTicketRepository(pool);
const service = new TicketService(repository); // внедрение зависимости
```

**Результаты**: Класс `TicketService` зависит только от абстракции `TicketRepository`, что позволяет легко подменять реализацию (например, на `MockTicketRepository` для тестирования или `RedisTicketRepository` для кеширования) без изменения кода сервиса.

**Связь с другими паттернами**: Принцип Dependency Inversion является основой для паттерна **Dependency Injection**, который предоставляет механизмы внедрения зависимостей. Также он тесно связан с паттерном **Factory**, который может создавать конкретные реализации абстракций, и с паттерном **Proxy**, который может выступать промежуточным слоем между клиентом и реальной реализацией.

#### 3. Single Responsibility Principle

**Проблема**: Классы не должны иметь более одной причины для изменения, что предотвращает появление "божественных" классов, которые сложно поддерживать, тестировать и модифицировать.

**Решение**: Каждый класс должен иметь только одну четко определенную ответственность. Если класс выполняет несколько функций, которые могут изменяться по разным причинам, эти функции должны быть вынесены в отдельные классы.

**Фрагмент кода**:
```javascript
// Класс отвечает только за построение объектов тикетов
class TicketBuilder {
  // Только методы построения
}

// Класс отвечает только за управление состояниями
class TicketState {
  // Только методы работы со статусами
}

// Класс отвечает только за валидацию UUID
class UUIDValidationStrategy {
  // Только валидация UUID
}

// Класс отвечает только за выполнение команды создания
class CreateTicketCommand {
  // Только логика создания тикета
}

// Класс отвечает только за фасадные операции
class TicketFacade {
  // Только методы-фасады
}
```

**Результаты**: Каждый класс имеет четкую, хорошо определенную ответственность, что делает код более понятным, тестируемым и поддерживаемым. Изменения в логике валидации не влияют на логику построения объектов, и наоборот.

**Связь с другими паттернами**: Принцип Single Responsibility является основополагающим для многих паттернов GoF. Паттерн **Strategy** выделяет каждый алгоритм в отдельный класс с единственной ответственностью. Паттерн **Command** инкапсулирует каждый запрос в отдельный класс. Паттерн **Observer** разделяет субъект и наблюдателей, каждый из которых имеет свою ответственность. Паттерн **Facade** имеет единственную ответственность - предоставление упрощенного интерфейса к сложной подсистеме.

### Свойство программы (цель)

#### Расширяемость

**Проблема**: Необходимость проектирования системы таким образом, чтобы она могла легко адаптироваться к новым требованиям, функциональности и изменениям в бизнес-логике без значительных изменений существующего кода и без риска внесения ошибок в работающую функциональность.

**Решение**: Применение комбинации паттернов проектирования, которые обеспечивают гибкую архитектуру, позволяющую добавлять новый функционал через расширение, а не модификацию существующего кода. Использование абстракций, интерфейсов и механизмов внедрения зависимостей для создания слабосвязанных компонентов.

**Фрагмент кода**:
```javascript
// 1. Расширяемость через Strategy паттерн
// Добавление новых стратегий валидации без изменения существующего кода
class PhoneValidationStrategy extends ValidationStrategy {
  validate(phone) {
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    return phoneRegex.test(phone);
  }
}

class DateValidationStrategy extends ValidationStrategy {
  validate(date) {
    return !isNaN(Date.parse(date));
  }
}

// Регистрация новых стратегий в контексте валидации
const validators = {
  phone: new PhoneValidationStrategy(),
  date: new DateValidationStrategy()
};

// 2. Расширяемость через State паттерн
// Добавление новых статусов и правил переходов
TicketState.allowedStatuses.push('REVIEW', 'APPROVED');
TicketState.transitions.REVIEW = ['APPROVED', 'IN_PROGRESS', 'CLOSED'];
TicketState.transitions.APPROVED = ['CLOSED'];
TicketState.transitions.IN_PROGRESS.push('REVIEW');

// 3. Расширяемость через Builder паттерн
// Добавление новых полей в тикет
class TicketBuilder {
  setPriority(priority) {
    this.ticket.priority = priority;
    return this;
  }
  
  setDueDate(dueDate) {
    this.ticket.dueDate = DateAdapter.toISOString(new Date(dueDate));
    return this;
  }
  
  setTags(tags) {
    this.ticket.tags = Array.isArray(tags) ? tags : [tags];
    return this;
  }
}

// 4. Расширяемость через Decorator
// Добавление новых декораторов для обработчиков запросов
function withRateLimit(maxRequests = 100, windowMs = 60000) {
  const requests = new Map();
  
  return function(handler) {
    return async (req, res, next) => {
      const clientIp = req.ip;
      const now = Date.now();
      
      if (!requests.has(clientIp)) {
        requests.set(clientIp, []);
      }
      
      const clientRequests = requests.get(clientIp);
      const windowStart = now - windowMs;
      
      // Очистка старых запросов
      while (clientRequests.length > 0 && clientRequests[0] < windowStart) {
        clientRequests.shift();
      }
      
      if (clientRequests.length >= maxRequests) {
        return res.status(429).json(
          TicketFacade.error("RATE_LIMIT_EXCEEDED", "Too many requests")
        );
      }
      
      clientRequests.push(now);
      return handler(req, res, next);
    };
  };
}

function withCompression(handler) {
  return async (req, res, next) => {
    // Проверка поддержки сжатия клиентом
    const acceptEncoding = req.headers['accept-encoding'] || '';
    
    if (acceptEncoding.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      // Здесь была бы реальная компрессия ответа
    }
    
    return handler(req, res, next);
  };
}

// Композиция декораторов для создания нового эндпоинта
app.get(
  "/api/v1/tickets/analytics",
  withLogging,
  withMetrics,
  withRateLimit(50, 60000),
  withCompression,
  async (req, res) => {
    // Новый функционал аналитики
    const stats = await pool.query(`
      SELECT 
        status,
        COUNT(*) as count,
        AVG(EXTRACT(EPOCH FROM (updated_at - created_at))) as avg_processing_time
      FROM tickets
      GROUP BY status
    `);
    
    res.json(ResponseFactory.success(stats.rows));
  }
);

// 5. Расширяемость через Observer
// Добавление новых наблюдателей без изменения существующего кода
class SlackNotificationObserver extends Observer {
  async update(event, data) {
    // Отправка уведомлений в Slack
    const messages = {
      'ticket.created': `🎫 Новый тикет создан: ${data.ticketId}`,
      'ticket.assigned': `👤 Тикет ${data.ticketId} назначен`,
      'ticket.statusChanged': `🔄 Статус тикета ${data.ticketId} изменен: ${data.oldStatus} → ${data.newStatus}`
    };
    
    if (messages[event]) {
      // Здесь была бы реальная отправка в Slack
      console.log(`[Slack] ${messages[event]}`);
    }
  }
}

class EmailNotificationObserver extends Observer {
  async update(event, data) {
    // Отправка email-уведомлений
    const emailTemplates = {
      'ticket.created': {
        subject: 'Новый тикет создан',
        body: `Тикет ${data.ticketId} был успешно создан.`
      }
    };
    
    if (emailTemplates[event]) {
      // Здесь была бы реальная отправка email
      console.log(`[Email] ${emailTemplates[event].subject}`);
    }
  }
}

// Регистрация новых наблюдателей
eventEmitter.on('ticket.created', new SlackNotificationObserver());
eventEmitter.on('ticket.statusChanged', new SlackNotificationObserver());
eventEmitter.on('ticket.created', new EmailNotificationObserver());

// 6. Расширяемость через Command
// Добавление новых команд без изменения инвокера
class AssignTicketCommand extends Command {
  constructor(pool, ticketId, assigneeId) {
    super();
    this.pool = pool;
    this.ticketId = ticketId;
    this.assigneeId = assigneeId;
    this.oldAssigneeId = null;
  }

  async execute() {
    // Сохранение текущего назначения для возможности отмены
    const current = await this.pool.query(
      "SELECT assignee_id FROM ticket_assignments WHERE ticket_id = $1 AND is_active = true",
      [this.ticketId]
    );
    
    if (current.rows.length > 0) {
      this.oldAssigneeId = current.rows[0].assignee_id;
    }
    
    // Деактивация текущего назначения
    await this.pool.query(
      "UPDATE ticket_assignments SET is_active = false WHERE ticket_id = $1",
      [this.ticketId]
    );
    
    // Создание нового назначения
    const result = await this.pool.query(
      `
      INSERT INTO ticket_assignments (ticket_id, assignee_id, assigned_by, is_active)
      VALUES ($1, $2, $3, true)
      RETURNING *
      `,
      [this.ticketId, this.assigneeId, 'system']
    );
    
    return {
      type: "success",
      code: 200,
      body: result.rows[0]
    };
  }

  async undo() {
    if (this.oldAssigneeId) {
      await this.pool.query(
        "UPDATE ticket_assignments SET is_active = false WHERE ticket_id = $1",
        [this.ticketId]
      );
      
      await this.pool.query(
        `
        INSERT INTO ticket_assignments (ticket_id, assignee_id, assigned_by, is_active)
        VALUES ($1, $2, $3, true)
        `,
        [this.ticketId, this.oldAssigneeId, 'system']
      );
      
      return true;
    }
    return false;
  }
}

// Использование новой команды
app.post("/api/v1/tickets/:ticketId/assign/:assigneeId", withLogging, async (req, res) => {
  const command = new AssignTicketCommand(pool, req.params.ticketId, req.params.assigneeId);
  const result = await invoker.executeCommand(command);
  res.status(result.code).json(result.body);
});
```

##### Результаты:

1. **Гибкость архитектуры**: Система позволяет добавлять новые типы валидации, новые статусы тикетов, новые поля в объекты, новое поведение обработчиков, новые реакции на события и новые операции без изменения существующего кода.

2. **Минимизация рисков**: Новый функционал добавляется через создание новых классов (стратегий, наблюдателей, команд, декораторов), что не требует модификации уже работающего и протестированного кода, снижая вероятность внесения ошибок.

3. **Повторное использование**: Существующие компоненты могут быть скомпонованы различными способами для создания новой функциональности, как показано на примере композиции декораторов.

4. **Масштабируемость**: Архитектура поддерживает рост системы без необходимости рефакторинга существующих компонентов при добавлении новой функциональности.

5. **Тестируемость**: Новые компоненты могут быть протестированы изолированно, а существующие тесты продолжают проходить, так как существующий код не изменяется.

##### Связь с другими паттернами:

1. **Strategy** обеспечивает расширяемость алгоритмов валидации и других вариативных поведений. Каждый новый алгоритм реализуется как отдельный класс стратегии, что позволяет легко добавлять новые способы валидации.

2. **State** обеспечивает расширяемость конечного автомата состояний тикета. Новые статусы и правила переходов могут быть добавлены без изменения логики обработки тикетов.

3. **Builder** обеспечивает расширяемость процесса конструирования объектов. Новые поля могут быть добавлены в объект через новые методы строителя без изменения существующего кода конструирования.

4. **Decorator** обеспечивает расширяемость поведения обработчиков запросов. Новые декораторы (логирование, метрики, кеширование, ограничение скорости, компрессия) могут быть добавлены и скомпонованы в любой последовательности.

5. **Observer** обеспечивает расширяемость реакций на события системы. Новые наблюдатели могут быть добавлены для выполнения различных действий при наступлении событий без изменения источника событий.

6. **Command** обеспечивает расширяемость операций над системой. Новые команды могут быть добавлены и использованы с существующим инвокером, поддерживающим историю и отмену операций.

7. **Factory Method** и **Abstract Factory** обеспечивают расширяемость создания семейств связанных объектов. Новые фабрики могут создавать новые типы объектов без изменения клиентского кода.

8. **Template Method** обеспечивает расширяемость алгоритмов путем переопределения отдельных шагов в подклассах без изменения структуры алгоритма.

9. **Proxy** обеспечивает расширяемость контроля доступа к объектам и их функциональности (кеширование, ленивая инициализация, проверка прав) без изменения реальных объектов.