import {
  AppError,
  validateCreateApplicationPayload,
  validateListFilters,
  validateStatusUpdatePayload
} from '../utils/validation.js';

/**
 * Application domain service encapsulating validation, filtering, and persistence.
 */
export class ApplicationService {
  constructor(store) {
    this.store = store;
  }

  async createApplication(payload) {
    const validatedRecord = validateCreateApplicationPayload(payload);

    return this.store.create(validatedRecord, {
      onDuplicate: (duplicateId) => {
        throw new AppError(
          409,
          `Application with application_id '${duplicateId}' already exists.`
        );
      }
    });
  }

  async listApplications(query = {}) {
    const filters = validateListFilters(query);
    const records = await this.store.getAll();

    const filtered = records.filter((record) => {
      if (filters.status && record.status !== filters.status) {
        return false;
      }
      if (filters.role && record.role !== filters.role) {
        return false;
      }
      if (filters.reviewer_role && record.reviewer_role !== filters.reviewer_role) {
        return false;
      }
      return true;
    });

    return {
      count: filtered.length,
      filters,
      applications: filtered
    };
  }

  async getApplicationById(applicationId) {
    const record = await this.store.findById(applicationId);
    if (!record) {
      throw new AppError(404, `Application '${applicationId}' not found.`);
    }
    return record;
  }

  async getApplicationStatus(applicationId) {
    const record = await this.getApplicationById(applicationId);
    return {
      application_id: record.application_id,
      status: record.status
    };
  }

  async updateApplicationStatus(applicationId, payload) {
    const nextStatus = validateStatusUpdatePayload(payload);
    const updated = await this.store.updateStatus(applicationId, nextStatus);
    if (!updated) {
      throw new AppError(404, `Application '${applicationId}' not found.`);
    }
    return updated;
  }
}
