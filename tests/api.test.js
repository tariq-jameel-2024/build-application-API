import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { PATHS } from '../src/config/constants.js';

describe('Application API integration tests', () => {
  let tempDir;
  let tempStorePath;
  let server;
  let baseUrl;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'app-api-test-'));
    tempStorePath = path.join(tempDir, 'applications.json');

    const { app, store } = createApp({
      storePath: tempStorePath,
      seedSourcePath: PATHS.originalMockJson
    });
    await store.ensureSeeded({ force: true });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('GET /health returns local-first synthetic status', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.mode, 'local-first-synthetic');
  });

  it('GET /applications returns all 24 seeded records and supports filtering', async () => {
    const resAll = await fetch(`${baseUrl}/applications`);
    const bodyAll = await resAll.json();
    assert.equal(resAll.status, 200);
    assert.equal(bodyAll.count, 24);
    assert.equal(bodyAll.applications.length, 24);

    const resFiltered = await fetch(
      `${baseUrl}/applications?status=open&role=owner&reviewer_role=recruiter`
    );
    const bodyFiltered = await resFiltered.json();
    assert.equal(resFiltered.status, 200);
    assert.ok(bodyFiltered.count > 0);
    for (const item of bodyFiltered.applications) {
      assert.equal(item.status, 'open');
      assert.equal(item.role, 'owner');
      assert.equal(item.reviewer_role, 'recruiter');
    }

    const resInvalidFilter = await fetch(`${baseUrl}/applications?status=archived`);
    assert.equal(resInvalidFilter.status, 400);
  });

  it('T01 (Normal input): POST /applications creates record and status endpoints read/update it', async () => {
    const newRecord = {
      application_id: 'APPLICATION-0025',
      role: 'requester',
      status: 'pending',
      submitted_date: '2026-12-16T15:00:00Z',
      reviewer_role: 'recruiter'
    };

    const createRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRecord)
    });
    const created = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.deepEqual(created, newRecord);

    const statusRes = await fetch(`${baseUrl}/applications/APPLICATION-0025/status`);
    const statusBody = await statusRes.json();
    assert.equal(statusRes.status, 200);
    assert.deepEqual(statusBody, {
      application_id: 'APPLICATION-0025',
      status: 'pending'
    });

    const patchRes = await fetch(`${baseUrl}/applications/APPLICATION-0025/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'open' })
    });
    const patched = await patchRes.json();
    assert.equal(patchRes.status, 200);
    assert.equal(patched.status, 'open');
    assert.equal(patched.application_id, 'APPLICATION-0025');
  });

  it('POST /applications accepts practice dataset submitted_date labels', async () => {
    const practiceRecord = {
      application_id: 'APPLICATION-0026',
      role: 'agent',
      status: 'open',
      submitted_date: 'Submitted Date 5',
      reviewer_role: 'viewer'
    };

    const res = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(practiceRecord)
    });
    const body = await res.json();
    assert.equal(res.status, 201);
    assert.deepEqual(body, practiceRecord);
  });

  it('T02 (Missing or empty input): rejects missing/empty fields with 400 and does not mutate store', async () => {
    const beforeList = await (await fetch(`${baseUrl}/applications`)).json();

    const missingFieldRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application_id: 'APPLICATION-0099',
        role: 'owner',
        status: 'open',
        submitted_date: 'Submitted Date 1'
      })
    });
    const missingBody = await missingFieldRes.json();
    assert.equal(missingFieldRes.status, 400);
    assert.match(missingBody.error, /reviewer_role/);

    const emptyFieldRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application_id: 'APPLICATION-0099',
        role: '   ',
        status: 'open',
        submitted_date: 'Submitted Date 1',
        reviewer_role: 'recruiter'
      })
    });
    const emptyBody = await emptyFieldRes.json();
    assert.equal(emptyFieldRes.status, 400);
    assert.match(emptyBody.error, /role/);

    const emptyStatusPatch = await fetch(`${baseUrl}/applications/APPLICATION-0001/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: '' })
    });
    assert.equal(emptyStatusPatch.status, 400);

    const afterList = await (await fetch(`${baseUrl}/applications`)).json();
    assert.equal(afterList.count, beforeList.count);
  });

  it('T03 (Constraint violation): rejects invalid enums, invalid dates, and duplicate IDs without corrupting store', async () => {
    const beforeRaw = await fs.readFile(tempStorePath, 'utf8');

    const invalidEnumRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application_id: 'APPLICATION-0098',
        role: 'admin',
        status: 'open',
        submitted_date: 'Submitted Date 2',
        reviewer_role: 'recruiter'
      })
    });
    const invalidEnumBody = await invalidEnumRes.json();
    assert.equal(invalidEnumRes.status, 400);
    assert.match(invalidEnumBody.error, /Invalid 'role'/);

    const invalidDateRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application_id: 'APPLICATION-0097',
        role: 'owner',
        status: 'open',
        submitted_date: '2026-02-30',
        reviewer_role: 'recruiter'
      })
    });
    assert.equal(invalidDateRes.status, 400);

    const duplicateRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application_id: 'APPLICATION-0001',
        role: 'owner',
        status: 'open',
        submitted_date: 'Submitted Date 1',
        reviewer_role: 'recruiter'
      })
    });
    const duplicateBody = await duplicateRes.json();
    assert.equal(duplicateRes.status, 409);
    assert.match(duplicateBody.error, /already exists/);

    const invalidPatchRes = await fetch(`${baseUrl}/applications/APPLICATION-0001/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved' })
    });
    assert.equal(invalidPatchRes.status, 400);

    const afterRaw = await fs.readFile(tempStorePath, 'utf8');
    assert.equal(afterRaw, beforeRaw);
  });

  it('Returns 404 for unknown application IDs and 400 for malformed JSON', async () => {
    const statusNotFound = await fetch(`${baseUrl}/applications/APPLICATION-9999/status`);
    assert.equal(statusNotFound.status, 404);

    const patchNotFound = await fetch(`${baseUrl}/applications/APPLICATION-9999/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'closed' })
    });
    assert.equal(patchNotFound.status, 404);

    const malformedJson = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json'
    });
    const malformedBody = await malformedJson.json();
    assert.equal(malformedJson.status, 400);
    assert.match(malformedBody.error, /Invalid JSON/);
  });
});
