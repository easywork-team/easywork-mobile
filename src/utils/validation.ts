import { EmployeeProfileDraft, EmployerApplicationDraft } from '../auth/authTypes';
import i18n from '../i18n';
import en from '../locales/en.json';

export type ValidationErrors<T> = Partial<Record<keyof T, string>>;

export type ValidationErrorKey = keyof typeof en.validation;
export type ValidationResult =
  | { valid: true }
  | { valid: false; errorKey: ValidationErrorKey };

export const validResult: ValidationResult = { valid: true };

const invalid = (errorKey: ValidationErrorKey): ValidationResult => ({ valid: false, errorKey });

const isBlank = (value: string) => value.trim().length === 0;

export const validationErrorKey = (result: ValidationResult) =>
  result.valid ? undefined : result.errorKey;

export const validationText = (key: ValidationErrorKey) =>
  i18n.isInitialized ? i18n.t(`validation.${key}`) : en.validation[key];

export const validationMessage = (result: ValidationResult) =>
  result.valid ? undefined : validationText(result.errorKey);

export const validateRequired = (value: string): ValidationResult =>
  isBlank(value) ? invalid('required') : validResult;

const parseIsoDateParts = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
};

export const validateDate = (
  value: string,
  options: { required?: boolean; min?: string; max?: string } = {},
): ValidationResult => {
  if (isBlank(value)) return options.required ? invalid('required') : validResult;

  const parts = parseIsoDateParts(value);
  if (!parts) return invalid('invalidDate');

  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const isRealDate =
    date.getUTCFullYear() === parts.year &&
    date.getUTCMonth() === parts.month - 1 &&
    date.getUTCDate() === parts.day;

  if (!isRealDate) return invalid('invalidDate');
  if (options.min && value.trim() < options.min) return invalid('dateTooEarly');
  if (options.max && value.trim() > options.max) return invalid('dateTooLate');

  return validResult;
};

export const validateDateRange = (
  start: string,
  end: string,
  options: { required?: boolean } = {},
): { start: ValidationResult; end: ValidationResult } => {
  const startResult = validateDate(start, options);
  const endResult = validateDate(end, options);
  if (startResult.valid && endResult.valid && start.trim() && end.trim() && start.trim() > end.trim()) {
    return { start: startResult, end: invalid('dateRangeOrder') };
  }
  return { start: startResult, end: endResult };
};

export const validateTime = (value: string, options: { required?: boolean } = {}): ValidationResult => {
  if (isBlank(value)) return options.required ? invalid('required') : validResult;

  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? validResult : invalid('invalidTime');
};

export const timeToMinutes = (value: string) => {
  if (!validateTime(value, { required: true }).valid) return undefined;
  const [hours, minutes] = value.trim().split(':').map(Number);
  return hours * 60 + minutes;
};

export const validateTimeRange = (
  start: string,
  end: string,
  options: { required?: boolean; allowOvernight?: boolean } = {},
): { start: ValidationResult; end: ValidationResult } => {
  const startResult = validateTime(start, options);
  const endResult = validateTime(end, options);
  const startMinutes = timeToMinutes(start);
  const endMinutes = timeToMinutes(end);

  if (
    startResult.valid &&
    endResult.valid &&
    startMinutes !== undefined &&
    endMinutes !== undefined &&
    !options.allowOvernight &&
    endMinutes <= startMinutes
  ) {
    return { start: startResult, end: invalid('timeRangeOrder') };
  }

  return { start: startResult, end: endResult };
};

export const validateDuration = (
  value: string | number,
  options: { required?: boolean; min?: number; max?: number } = {},
): ValidationResult => {
  const raw = String(value).trim();
  if (!raw) return options.required ? invalid('required') : validResult;
  if (!/^\d+(\.\d+)?$/.test(raw)) return invalid('invalidDuration');

  const duration = Number(raw);
  if (!Number.isFinite(duration)) return invalid('invalidDuration');
  if (options.min !== undefined && duration < options.min) return invalid('durationTooSmall');
  if (options.max !== undefined && duration > options.max) return invalid('durationTooLarge');

  return validResult;
};

export const validateMoney = (
  value: string,
  options: { required?: boolean; min?: number; allowZero?: boolean; max?: number } = {},
): ValidationResult => {
  const raw = value.trim();
  if (!raw) return options.required ? invalid('required') : validResult;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return invalid('invalidMoney');

  const amount = Number(raw);
  if (!Number.isFinite(amount)) return invalid('invalidMoney');
  const min = options.min ?? (options.allowZero ? 0 : Number.MIN_VALUE);
  if (amount < min || (!options.allowZero && amount === 0)) return invalid('moneyTooSmall');
  if (options.max !== undefined && amount > options.max) return invalid('moneyTooLarge');

  return validResult;
};

export const parseValidMoney = (value: string) =>
  validateMoney(value, { required: true }).valid ? Number(value.trim()) : undefined;

export const validateIntegerPoints = (
  value: string,
  options: { required?: boolean; min?: number; max?: number } = {},
): ValidationResult => {
  const raw = value.trim();
  if (!raw) return options.required ? invalid('required') : validResult;
  if (!/^\d+$/.test(raw)) return invalid('integerRequired');

  const points = Number(raw);
  if (!Number.isSafeInteger(points)) return invalid('integerRequired');
  if (options.min !== undefined && points < options.min) return invalid('integerTooSmall');
  if (options.max !== undefined && points > options.max) return invalid('integerTooLarge');

  return validResult;
};

export const parseValidInteger = (value: string) =>
  validateIntegerPoints(value, { required: true }).valid ? Number(value.trim()) : undefined;

export const validateEmail = (value: string, options: { required?: boolean } = {}): ValidationResult => {
  const raw = value.trim();
  if (!raw) return options.required ? invalid('required') : validResult;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) ? validResult : invalid('invalidEmail');
};

export const normalizePhone = (value: string) => value.trim().replace(/[\s().-]/g, '');

export const validatePhone = (value: string, options: { required?: boolean } = {}): ValidationResult => {
  const raw = value.trim();
  if (!raw) return options.required ? invalid('required') : validResult;
  const normalized = normalizePhone(raw);
  if (!/^\+?\d+$/.test(normalized)) return invalid('invalidPhone');
  const digits = normalized.replace(/^\+/, '');
  return digits.length >= 9 && digits.length <= 15 ? validResult : invalid('invalidPhone');
};

export const validateNotes = (
  value: string,
  options: { required?: boolean; minLength?: number; maxLength?: number } = {},
): ValidationResult => {
  const trimmed = value.trim();
  if (!trimmed) return options.required ? invalid('required') : validResult;
  if (options.minLength !== undefined && trimmed.length < options.minLength) return invalid('notesTooShort');
  if (options.maxLength !== undefined && trimmed.length > options.maxLength) return invalid('notesTooLong');
  return validResult;
};

export const validationResultToMessage = (result?: ValidationResult) =>
  result ? validationMessage(result) : undefined;

export const isEmail = (value: string) => validateEmail(value, { required: true }).valid;

/** Normalized Georgian IBAN (GE + 2 check digits + 2-letter bank code + 16 digits, mod-97 valid), or null. */
export const normalizeGeorgianIban = (value: string): string | null => {
  if (value.length > 128) return null;
  const iban = value.replace(/\s/g, '').toUpperCase();
  if (!/^GE\d{2}[A-Z]{2}\d{16}$/.test(iban)) return null;
  let remainder = 0;
  for (const character of `${iban.slice(4)}${iban.slice(0, 4)}`) {
    const digits = /[A-Z]/.test(character) ? String(character.charCodeAt(0) - 55) : character;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1 ? iban : null;
};

export const isGeorgianIban = (value: string) => normalizeGeorgianIban(value) !== null;

export const isPhone = (value: string) => validatePhone(value, { required: true }).valid;

export const validateEmployeeProfile = (draft: EmployeeProfileDraft) => {
  const errors: ValidationErrors<EmployeeProfileDraft> = {};
  if (!draft.firstName.trim()) errors.firstName = validationText('firstNameRequired');
  if (!draft.lastName.trim()) errors.lastName = validationText('lastNameRequired');
  if (!isEmail(draft.email)) errors.email = validationText('validEmailRequired');
  if (!isPhone(draft.phone)) errors.phone = validationText('validPhoneRequired');
  if (!draft.residence.trim()) errors.residence = validationText('residenceRequired');
  if (!draft.passportNumber.trim()) errors.passportNumber = validationText('passportRequired');
  if (!isGeorgianIban(draft.iban)) errors.iban = validationText('georgianIbanRequired');
  return errors;
};

export const validateEmployerApplication = (draft: EmployerApplicationDraft) => {
  const errors: ValidationErrors<EmployerApplicationDraft> = {};
  if (!draft.contactFirstName.trim()) errors.contactFirstName = validationText('firstNameRequired');
  if (!draft.contactLastName.trim()) errors.contactLastName = validationText('lastNameRequired');
  if (!isEmail(draft.workEmail)) errors.workEmail = validationText('validWorkEmailRequired');
  if (!isPhone(draft.phone)) errors.phone = validationText('validPhoneRequired');
  if (!draft.companyName.trim()) errors.companyName = validationText('companyNameRequired');
  if (!draft.registrationNumber.trim()) errors.registrationNumber = validationText('registrationNumberRequired');
  if (!draft.address.trim()) errors.address = validationText('companyAddressRequired');
  if (!draft.country.trim()) errors.country = validationText('countryRequired');
  if (!draft.industry.trim()) errors.industry = validationText('industryRequired');
  return errors;
};

export const validateTimeOffForm = (draft: { startDate: string; endDate: string; note: string }) => {
  const range = validateDateRange(draft.startDate, draft.endDate, { required: true });
  return {
    startDate: range.start,
    endDate: range.end,
    note: validateNotes(draft.note, { maxLength: 500 }),
  };
};

export const validateEditRequestForm = (draft: { clockIn: string; clockOut: string; note: string }, options: { allowOvernight?: boolean } = {}) => {
  const range = validateTimeRange(draft.clockIn, draft.clockOut, { required: true, allowOvernight: options.allowOvernight });
  return {
    clockIn: range.start,
    clockOut: range.end,
    note: validateNotes(draft.note, { required: true, minLength: 20, maxLength: 500 }),
  };
};

export const validateCashRequestForm = (draft: { amount: string; comment: string }) => ({
  amount: validateMoney(draft.amount, { required: true }),
  comment: validateNotes(draft.comment, { required: true, maxLength: 500 }),
});

export const validateInviteForm = (draft: { type: 'email' | 'phone'; value: string; comment: string }) => ({
  value: draft.type === 'email'
    ? validateEmail(draft.value, { required: true })
    : validatePhone(draft.value, { required: true }),
  comment: validateNotes(draft.comment, { maxLength: 500 }),
});

export const validatePenaltyForm = (draft: { amount: string; comment: string }) => ({
  amount: validateMoney(draft.amount, { required: true }),
  comment: validateNotes(draft.comment, { required: true, maxLength: 500 }),
});

export const validatePointsForm = (draft: { points: string; comment: string }) => ({
  points: validateIntegerPoints(draft.points, { required: true, min: 1 }),
  comment: validateNotes(draft.comment, { required: true, maxLength: 500 }),
});

export const validatePeriodSettingsForm = (draft: { pointsPerMonth: string }) => ({
  pointsPerMonth: validateIntegerPoints(draft.pointsPerMonth, { required: true, min: 1 }),
});

export const validateCustomDateRangeForm = (draft: { from: string; to: string }) => {
  const range = validateDateRange(draft.from, draft.to, { required: true });
  return { from: range.start, to: range.end };
};

export const validateRequiredNoteForm = (draft: { note: string }, minLength = 5) => ({
  note: validateNotes(draft.note, { required: true, minLength, maxLength: 500 }),
});
