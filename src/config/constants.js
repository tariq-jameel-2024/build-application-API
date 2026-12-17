import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '../..');

export const PATHS = Object.freeze({
  originalMockJson: path.join(PROJECT_ROOT, 'data', 'original', 'mock-input.json'),
  originalPracticeCsv: path.join(PROJECT_ROOT, 'data', 'original', 'practice-data.csv'),
  originalDataDictionary: path.join(PROJECT_ROOT, 'data', 'original', 'data-dictionary.csv'),
  originalValidationTemplate: path.join(PROJECT_ROOT, 'data', 'original', 'validation-template.csv'),
  workingStore: path.join(PROJECT_ROOT, 'data', 'working', 'applications.json'),
  validationResults: path.join(PROJECT_ROOT, 'validation', 'validation-results.csv'),
  rootValidationTemplate: path.join(PROJECT_ROOT, 'validation-template.csv')
});

export const REQUIRED_FIELDS = Object.freeze([
  'application_id',
  'role',
  'status',
  'submitted_date',
  'reviewer_role'
]);

export const ALLOWED_VALUES = Object.freeze({
  role: Object.freeze(['owner', 'agent', 'requester']),
  status: Object.freeze(['open', 'pending', 'closed']),
  reviewer_role: Object.freeze(['recruiter', 'viewer'])
});

export const DEFAULT_PORT = 3000;
