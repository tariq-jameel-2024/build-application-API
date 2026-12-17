import { ALLOWED_VALUES, REQUIRED_FIELDS } from '../config/constants.js';

/**
 * Structured HTTP error carrying an explicit status code and optional details.
 */
export class AppError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

const PRACTICE_DATE_LABEL_REGEX = /^Submitted Date [1-9]\d*$/;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validates `submitted_date` against both the practice label format
 * (`Submitted Date 1` .. `Submitted Date N`) and strict ISO 8601 date/datetime strings.
 */
export function isValidSubmittedDate(value) {
  if (typeof value !== 'string') {
    return false;
  }

  if (PRACTICE_DATE_LABEL_REGEX.test(value)) {
    return true;
  }

  const dateOnlyMatch = ISO_DATE_ONLY_REGEX.exec(value);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return isValidCalendarDate(Number(y), Number(m), Number(d));
  }

  const dateTimeMatch = ISO_DATETIME_REGEX.exec(value);
  if (dateTimeMatch) {
    const [, y, m, d, hh, mm, ss] = dateTimeMatch;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) {
      return false;
    }
    if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59) {
      return false;
    }
    return Number.isFinite(Date.parse(value));
  }

  return false;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateRequiredNonEmptyString(payload, field) {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) {
    return `Missing required field '${field}'.`;
  }
  const value = payload[field];
  if (value === null || value === undefined) {
    return `Field '${field}' cannot be null or undefined.`;
  }
  if (typeof value !== 'string') {
    return `Field '${field}' must be a non-empty string.`;
  }
  if (value.trim().length === 0) {
    return `Field '${field}' cannot be empty or whitespace-only.`;
  }
  return null;
}

function validateEnumField(field, value) {
  const allowed = ALLOWED_VALUES[field];
  if (!allowed.includes(value)) {
    return `Invalid '${field}' value '${value}'. Allowed values: ${allowed.join(', ')}.`;
  }
  return null;
}

/**
 * Validates the request body for creating a new synthetic application record.
 * Never silently fills or coerces missing/invalid values.
 */
export function validateCreateApplicationPayload(payload) {
  if (!isPlainObject(payload)) {
    throw new AppError(400, 'Request body must be a JSON object.');
  }

  const missingOrEmptyErrors = [];
  for (const field of REQUIRED_FIELDS) {
    const err = validateRequiredNonEmptyString(payload, field);
    if (err) {
      missingOrEmptyErrors.push(err);
    }
  }

  if (missingOrEmptyErrors.length > 0) {
    throw new AppError(
      400,
      `Validation failed: ${missingOrEmptyErrors.join(' ')}`,
      { errors: missingOrEmptyErrors }
    );
  }

  const constraintErrors = [];

  for (const enumField of ['role', 'status', 'reviewer_role']) {
    const err = validateEnumField(enumField, payload[enumField]);
    if (err) {
      constraintErrors.push(err);
    }
  }

  if (!isValidSubmittedDate(payload.submitted_date)) {
    constraintErrors.push(
      "Invalid 'submitted_date' value. Expected a practice label (e.g., 'Submitted Date 1') or an ISO 8601 date/time string (e.g., '2026-12-16' or '2026-12-16T10:30:00Z')."
    );
  }

  if (constraintErrors.length > 0) {
    throw new AppError(
      400,
      `Constraint validation failed: ${constraintErrors.join(' ')}`,
      { errors: constraintErrors }
    );
  }

  return {
    application_id: payload.application_id,
    role: payload.role,
    status: payload.status,
    submitted_date: payload.submitted_date,
    reviewer_role: payload.reviewer_role
  };
}

/**
 * Validates the request body for updating an application's status.
 */
export function validateStatusUpdatePayload(payload) {
  if (!isPlainObject(payload)) {
    throw new AppError(400, 'Request body must be a JSON object.');
  }

  const missingErr = validateRequiredNonEmptyString(payload, 'status');
  if (missingErr) {
    throw new AppError(400, `Validation failed: ${missingErr}`, {
      errors: [missingErr]
    });
  }

  const enumErr = validateEnumField('status', payload.status);
  if (enumErr) {
    throw new AppError(400, `Constraint validation failed: ${enumErr}`, {
      errors: [enumErr]
    });
  }

  return payload.status;
}

/**
 * Validates optional query parameters (`status`, `role`, `reviewer_role`) for GET /applications.
 */
export function validateListFilters(query) {
  const filters = {};
  const errors = [];

  for (const field of ['status', 'role', 'reviewer_role']) {
    if (query[field] === undefined) {
      continue;
    }
    const rawValue = query[field];
    if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
      errors.push(`Query parameter '${field}' must be a non-empty string.`);
      continue;
    }
    const enumErr = validateEnumField(field, rawValue);
    if (enumErr) {
      errors.push(enumErr);
      continue;
    }
    filters[field] = rawValue;
  }

  if (errors.length > 0) {
    throw new AppError(400, `Invalid query filter(s): ${errors.join(' ')}`, {
      errors
    });
  }

  return filters;
}
