export type { SocialProvider } from '../api/auth';
export type RegistrationRole = 'employee' | 'employer';

/** Employee onboarding form; the hourly rate is set by the employer and is not part of it. */
export interface EmployeeProfileDraft {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  residence: string;
  passportNumber: string;
  iban: string;
}

export interface EmployerApplicationDraft {
  contactFirstName: string;
  contactLastName: string;
  workEmail: string;
  phone: string;
  companyName: string;
  registrationNumber: string;
  address: string;
  country: string;
  industry: string;
  employeeCount: string;
  comment: string;
}
