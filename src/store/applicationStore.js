import fs from 'node:fs/promises';
import path from 'node:path';
import { PATHS } from '../config/constants.js';

/**
 * File-backed JSON store for synthetic application records.
 * Keeps original input files untouched and persists mutations atomically to a working store.
 */
export class ApplicationStore {
  constructor(options = {}) {
    this.storePath = options.storePath || PATHS.workingStore;
    this.seedSourcePath = options.seedSourcePath || PATHS.originalMockJson;
    this._writeQueue = Promise.resolve();
  }

  /**
   * Serializes mutating operations in-process to prevent lost updates on concurrent requests.
   */
  _enqueue(task) {
    const run = this._writeQueue.then(task, task);
    this._writeQueue = run.catch(() => {});
    return run;
  }

  async _fileExists(filePath) {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async _writeAtomic(records) {
    const dir = path.dirname(this.storePath);
    await fs.mkdir(dir, { recursive: true });
    const tempPath = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
    const serialized = `${JSON.stringify(records, null, 2)}\n`;
    await fs.writeFile(tempPath, serialized, 'utf8');
    await fs.rename(tempPath, this.storePath);
  }

  /**
   * Copies synthetic seed records from `seedSourcePath` into `storePath`.
   * By default does not overwrite an existing working store unless `force: true`.
   */
  async ensureSeeded({ force = false } = {}) {
    return this._enqueue(async () => {
      const exists = await this._fileExists(this.storePath);
      if (exists && !force) {
        const existing = await this._readRaw();
        return { seeded: false, count: existing.length, storePath: this.storePath };
      }

      const rawSeed = await fs.readFile(this.seedSourcePath, 'utf8');
      const parsed = JSON.parse(rawSeed);
      if (!Array.isArray(parsed)) {
        throw new Error(`Seed source at ${this.seedSourcePath} must contain a JSON array.`);
      }

      await this._writeAtomic(parsed);
      return { seeded: true, count: parsed.length, storePath: this.storePath };
    });
  }

  async _readRaw() {
    const raw = await fs.readFile(this.storePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`Working store at ${this.storePath} must contain a JSON array.`);
    }
    return parsed;
  }

  async getAll() {
    if (!(await this._fileExists(this.storePath))) {
      await this.ensureSeeded();
    }
    return this._readRaw();
  }

  async findById(applicationId) {
    const records = await this.getAll();
    return records.find((item) => item.application_id === applicationId) || null;
  }

  async create(record, { onDuplicate } = {}) {
    return this._enqueue(async () => {
      if (!(await this._fileExists(this.storePath))) {
        const rawSeed = await fs.readFile(this.seedSourcePath, 'utf8');
        await this._writeAtomic(JSON.parse(rawSeed));
      }

      const records = await this._readRaw();
      const exists = records.some((item) => item.application_id === record.application_id);
      if (exists) {
        if (onDuplicate) {
          onDuplicate(record.application_id);
        }
        throw new Error(`Duplicate application_id: ${record.application_id}`);
      }

      const updated = [...records, record];
      await this._writeAtomic(updated);
      return record;
    });
  }

  async updateStatus(applicationId, newStatus) {
    return this._enqueue(async () => {
      if (!(await this._fileExists(this.storePath))) {
        const rawSeed = await fs.readFile(this.seedSourcePath, 'utf8');
        await this._writeAtomic(JSON.parse(rawSeed));
      }

      const records = await this._readRaw();
      const index = records.findIndex((item) => item.application_id === applicationId);
      if (index === -1) {
        return null;
      }

      const updatedRecord = {
        ...records[index],
        status: newStatus
      };
      const updatedList = [...records];
      updatedList[index] = updatedRecord;
      await this._writeAtomic(updatedList);
      return updatedRecord;
    });
  }
}
