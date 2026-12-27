export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export const EMPLOYEE_CACHE_PREFIX = 'employee:';
export const EMPLOYEES_LIST_CACHE_PREFIX = 'employees:';
export const DEPARTMENT_CACHE_PREFIX = 'department:';
export const DEPARTMENTS_LIST_CACHE_PREFIX = 'departments:';

export const RATE_LIMIT_LOGIN_PREFIX = 'rate-limit:login:';
export const RATE_LIMIT_PASSWORD_RESET_PREFIX = 'rate-limit:password-reset:';
export const REFRESH_TOKEN_PREFIX = 'refresh-token:user:';
export const PASSWORD_RESET_PREFIX = 'password-reset:';
export const PASSWORD_RESET_ATTEMPTS_PREFIX = 'password-reset-attempts:';

export const NOTIFICATION_IDEMPOTENCY_PREFIX = 'notification:event:';
export const NOTIFICATION_IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export const CACHE_TTL_SECONDS = 60;
export const LOGIN_RATE_LIMIT_MAX = 5;
export const LOGIN_RATE_LIMIT_WINDOW_SECONDS = 60;
export const PASSWORD_RESET_TTL_SECONDS = 600;
export const PASSWORD_RESET_MAX_ATTEMPTS = 5;
export const PASSWORD_RESET_RATE_LIMIT_MAX = 10;
export const PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS = 900;

export const NOTIFICATIONS_QUEUE = 'notifications';
export const EMAIL_QUEUE = 'email';
export const SMS_QUEUE = 'sms';
export const WEBHOOKS_QUEUE = 'webhooks';
export const REPORTS_QUEUE = 'reports';
