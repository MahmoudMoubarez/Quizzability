import type { AuthUser } from '../types/api';

/**
 * Placeholder user shape before /api/bootstrap hydrates the authenticated session.
 * All quiz definitions, question bank items, answer keys, explanations, and curated articles
 * are served exclusively by the Go backend — never bundled into client JavaScript.
 */
export const EMPTY_AUTH_USER: AuthUser = {
  id: '',
  name: '',
  initials: '',
  email: '',
  phone: '',
  organisation: '',
  website: '',
  companyId: '',
  cohort: '',
  role: 'learner',
};

export const SUSTAINABILITY_AREAS = [
  'Institutional Dynamics',
  'Human and Social Growth',
  'Life Conditions',
  'Economic Development',
  'Wildlife and the Biosphere',
] as const;
