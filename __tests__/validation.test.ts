import { EmployeeProfileDraft, EmployerApplicationDraft } from '../src/auth/authTypes';
import en from '../src/locales/en.json';
import ka from '../src/locales/ka.json';
import ru from '../src/locales/ru.json';
import {
  validateCashRequestForm,
  validateDate,
  validateDuration,
  validateEditRequestForm,
  validateEmail,
  validateEmployeeProfile,
  validateEmployerApplication,
  validateIntegerPoints,
  validateInviteForm,
  validateMoney,
  validateNotes,
  validatePhone,
  validateRequiredNoteForm,
  validateTime,
  validateTimeOffForm,
} from '../src/utils/validation';

const employee: EmployeeProfileDraft = {
  firstName: 'Nino',
  lastName: 'Kvaratskhelia',
  email: 'employee@ezywork.ge',
  phone: '+995 599 123 456',
  residence: 'Tbilisi',
  passportNumber: 'AA1234567',
  iban: 'GE29NB0000000101904917',
};

const employer: EmployerApplicationDraft = {
  contactFirstName: 'Ana',
  contactLastName: 'Manager',
  workEmail: 'ana@company.ge',
  phone: '+995 599 555 444',
  companyName: 'Demo Hospitality LLC',
  registrationNumber: 'GE-123456',
  address: 'Rustaveli Ave 1',
  country: 'Georgia',
  industry: 'Hospitality',
  employeeCount: '45',
  comment: '',
};

describe('onboarding validation', () => {
  test('accepts valid employee profile drafts', () => {
    expect(validateEmployeeProfile(employee)).toEqual({});
  });

  test('flags required employee payment and identity fields', () => {
    expect(validateEmployeeProfile({ ...employee, iban: 'BAD', passportNumber: '' })).toMatchObject({
      iban: expect.any(String),
      passportNumber: expect.any(String),
    });
  });

  test('accepts valid employer applications', () => {
    expect(validateEmployerApplication(employer)).toEqual({});
  });

  test('flags required employer company fields', () => {
    expect(validateEmployerApplication({ ...employer, companyName: '', workEmail: 'bad' })).toMatchObject({
      companyName: expect.any(String),
      workEmail: expect.any(String),
    });
  });
});

describe('CR-012 shared field validators', () => {
  test('valid date passes and invalid calendar date fails', () => {
    expect(validateDate('2026-05-20', { required: true })).toEqual({ valid: true });
    expect(validateDate('2026-02-30', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidDate' });
  });

  test('valid time passes and invalid hour or minute fails', () => {
    expect(validateTime('09:30', { required: true })).toEqual({ valid: true });
    expect(validateTime('24:01', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidTime' });
    expect(validateTime('12:60', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidTime' });
  });

  test('valid duration passes and malformed duration fails', () => {
    expect(validateDuration('90', { required: true })).toEqual({ valid: true });
    expect(validateDuration('NaN', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidDuration' });
    expect(validateDuration('1 hour', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidDuration' });
  });

  test('valid money passes while negative and malformed amounts fail', () => {
    expect(validateMoney('15.25', { required: true })).toEqual({ valid: true });
    expect(validateMoney('-1', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidMoney' });
    expect(validateMoney('12abc', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidMoney' });
  });

  test('integer points pass while decimals fail', () => {
    expect(validateIntegerPoints('3', { required: true, min: 1 })).toEqual({ valid: true });
    expect(validateIntegerPoints('1.9', { required: true, min: 1 })).toMatchObject({ valid: false, errorKey: 'integerRequired' });
  });

  test('normal email passes and malformed email fails', () => {
    expect(validateEmail(' employee@easywork.ge ', { required: true })).toEqual({ valid: true });
    expect(validateEmail('bad@', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidEmail' });
  });

  test('supported phone passes and malformed phone fails', () => {
    expect(validatePhone('+995 599 123 456', { required: true })).toEqual({ valid: true });
    expect(validatePhone('+995 ABC 123', { required: true })).toMatchObject({ valid: false, errorKey: 'invalidPhone' });
  });

  test('required notes reject whitespace and accept valid notes', () => {
    expect(validateNotes('   ', { required: true })).toMatchObject({ valid: false, errorKey: 'required' });
    expect(validateNotes('Valid reason', { required: true })).toEqual({ valid: true });
  });

  test('notes maximum length is enforced when configured', () => {
    expect(validateNotes('abcdef', { maxLength: 5 })).toMatchObject({ valid: false, errorKey: 'notesTooLong' });
  });
});

describe('CR-012 role form validation helpers', () => {
  test('Employee time-off form uses shared date and notes validation', () => {
    const invalid = validateTimeOffForm({ startDate: '2026-05-22', endDate: '2026-05-20', note: '' });
    expect(invalid.endDate).toMatchObject({ valid: false, errorKey: 'dateRangeOrder' });

    const valid = validateTimeOffForm({ startDate: '2026-05-20', endDate: '2026-05-22', note: 'Optional note' });
    expect(valid.startDate.valid && valid.endDate.valid && valid.note.valid).toBe(true);
  });

  test('Employee edit request blocks invalid submit and enables valid submit', () => {
    const invalid = validateEditRequestForm({ clockIn: '09:00', clockOut: '08:00', note: 'too short' });
    expect(invalid.clockOut).toMatchObject({ valid: false, errorKey: 'timeRangeOrder' });
    expect(invalid.note).toMatchObject({ valid: false, errorKey: 'notesTooShort' });

    const valid = validateEditRequestForm({
      clockIn: '09:00',
      clockOut: '17:00',
      note: 'A detailed correction reason.',
    });
    expect(valid.clockIn.valid && valid.clockOut.valid && valid.note.valid).toBe(true);
  });

  test('Manager cash request uses shared money and notes validation', () => {
    const invalid = validateCashRequestForm({ amount: '10abc', comment: '   ' });
    expect(invalid.amount).toMatchObject({ valid: false, errorKey: 'invalidMoney' });
    expect(invalid.comment).toMatchObject({ valid: false, errorKey: 'required' });

    const valid = validateCashRequestForm({ amount: '10.50', comment: 'Register cash' });
    expect(valid.amount.valid && valid.comment.valid).toBe(true);
  });

  test('Manager invite uses shared email and phone validation', () => {
    expect(validateInviteForm({ type: 'email', value: 'bad', comment: '' }).value).toMatchObject({
      valid: false,
      errorKey: 'invalidEmail',
    });
    expect(validateInviteForm({ type: 'phone', value: '+995 599 555 444', comment: '' }).value.valid).toBe(true);
  });

  test('Owner rejection form uses shared required notes validation', () => {
    expect(validateRequiredNoteForm({ note: 'no' }, 5).note).toMatchObject({
      valid: false,
      errorKey: 'notesTooShort',
    });
    expect(validateRequiredNoteForm({ note: 'Valid reason' }, 5).note.valid).toBe(true);
  });

  test('en, ka, and ru validation locale keys remain in parity', () => {
    expect(Object.keys(ka.validation).sort()).toEqual(Object.keys(en.validation).sort());
    expect(Object.keys(ru.validation).sort()).toEqual(Object.keys(en.validation).sort());
  });
});
