import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PATHS } from '../src/config/constants.js';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(rows) {
  const header = ['test_id', 'test_case', 'expected', 'observed', 'pass_fail', 'evidence'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.test_id,
        row.test_case,
        row.expected,
        row.observed,
        row.pass_fail,
        row.evidence
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

async function requestJson(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function runVerification() {
  const health = await requestJson('/health');
  assert.equal(health.status, 200, `Server not healthy at ${BASE_URL}/health`);
  console.log(`[HEALTH] ${health.status} ${JSON.stringify(health.body)}`);

  const results = [];

  // Choose the next available synthetic APPLICATION-XXXX ID so repeated runs remain valid.
  const initialList = await requestJson('/applications');
  assert.equal(initialList.status, 200, 'Failed to list applications before verification');
  const existingIds = new Set(initialList.body.applications.map((item) => item.application_id));
  let nextNum = 25;
  while (existingIds.has(`APPLICATION-${String(nextNum).padStart(4, '0')}`)) {
    nextNum += 1;
  }
  const testAppId = `APPLICATION-${String(nextNum).padStart(4, '0')}`;

  // T01: Normal input
  {
    const createPayload = {
      application_id: testAppId,
      role: 'requester',
      status: 'pending',
      submitted_date: '2026-12-16T15:30:00Z',
      reviewer_role: 'recruiter'
    };

    const postRes = await requestJson('/applications', {
      method: 'POST',
      body: JSON.stringify(createPayload)
    });
    const getStatusRes = await requestJson(`/applications/${testAppId}/status`);
    const patchRes = await requestJson(`/applications/${testAppId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'open' })
    });
    const listFilteredRes = await requestJson('/applications?status=open&role=requester');

    let passed = false;
    try {
      assert.equal(postRes.status, 201);
      assert.deepEqual(postRes.body, createPayload);
      assert.equal(getStatusRes.status, 200);
      assert.deepEqual(getStatusRes.body, {
        application_id: testAppId,
        status: 'pending'
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.status, 'open');
      assert.equal(listFilteredRes.status, 200);
      assert.ok(
        listFilteredRes.body.applications.some((a) => a.application_id === testAppId)
      );
      passed = true;
    } catch (err) {
      console.error('[T01 ERROR]', err);
    }

    const evidence =
      `POST /applications -> HTTP ${postRes.status} ${JSON.stringify(postRes.body)}; ` +
      `GET /applications/${testAppId}/status -> HTTP ${getStatusRes.status} ${JSON.stringify(getStatusRes.body)}; ` +
      `PATCH /applications/${testAppId}/status -> HTTP ${patchRes.status} ${JSON.stringify(patchRes.body)}; ` +
      `GET /applications?status=open&role=requester -> HTTP ${listFilteredRes.status} (count=${listFilteredRes.body.count})`;

    console.log(`[T01] ${passed ? 'PASS' : 'FAIL'} | ${evidence}`);

    results.push({
      test_id: 'T01',
      test_case: 'Normal input',
      expected:
        `POST /applications returns 201 with created record; GET /:id/status returns 200 with pending; PATCH /:id/status returns 200 with open; filtered GET includes ${testAppId}`,
      observed: `POST ${postRes.status}, GET status ${getStatusRes.status} (${getStatusRes.body?.status}), PATCH ${patchRes.status} (${patchRes.body?.status}), filtered GET ${listFilteredRes.status} (count=${listFilteredRes.body?.count})`,
      pass_fail: passed ? 'PASS' : 'FAIL',
      evidence
    });
  }

  // T02: Missing or empty input
  {
    const beforeList = await requestJson('/applications');

    const missingRes = await requestJson('/applications', {
      method: 'POST',
      body: JSON.stringify({
        application_id: 'APPLICATION-0099',
        role: 'owner',
        status: 'open',
        submitted_date: 'Submitted Date 1'
      })
    });

    const emptyRes = await requestJson('/applications', {
      method: 'POST',
      body: JSON.stringify({
        application_id: 'APPLICATION-0099',
        role: '',
        status: 'open',
        submitted_date: 'Submitted Date 1',
        reviewer_role: 'recruiter'
      })
    });

    const afterList = await requestJson('/applications');

    let passed = false;
    try {
      assert.equal(missingRes.status, 400);
      assert.match(missingRes.body.error, /reviewer_role/);
      assert.equal(emptyRes.status, 400);
      assert.match(emptyRes.body.error, /role/);
      assert.equal(afterList.body.count, beforeList.body.count);
      passed = true;
    } catch (err) {
      console.error('[T02 ERROR]', err);
    }

    const evidence =
      `POST missing reviewer_role -> HTTP ${missingRes.status} ${JSON.stringify(missingRes.body)}; ` +
      `POST empty role -> HTTP ${emptyRes.status} ${JSON.stringify(emptyRes.body)}; ` +
      `Store count unchanged (${beforeList.body.count} -> ${afterList.body.count})`;

    console.log(`[T02] ${passed ? 'PASS' : 'FAIL'} | ${evidence}`);

    results.push({
      test_id: 'T02',
      test_case: 'Missing or empty input',
      expected:
        'Missing or empty required fields rejected with HTTP 400 and clear error message; working store count remains unchanged',
      observed: `Missing field HTTP ${missingRes.status}; Empty field HTTP ${emptyRes.status}; count ${beforeList.body?.count} -> ${afterList.body?.count}`,
      pass_fail: passed ? 'PASS' : 'FAIL',
      evidence
    });
  }

  // T03: Constraint violation
  {
    const beforeStoreRaw = await fs.readFile(PATHS.workingStore, 'utf8');

    const invalidRoleRes = await requestJson('/applications', {
      method: 'POST',
      body: JSON.stringify({
        application_id: 'APPLICATION-0098',
        role: 'admin',
        status: 'open',
        submitted_date: 'Submitted Date 2',
        reviewer_role: 'recruiter'
      })
    });

    const duplicateRes = await requestJson('/applications', {
      method: 'POST',
      body: JSON.stringify({
        application_id: 'APPLICATION-0001',
        role: 'owner',
        status: 'open',
        submitted_date: 'Submitted Date 1',
        reviewer_role: 'recruiter'
      })
    });

    const invalidPatchRes = await requestJson('/applications/APPLICATION-0001/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'approved' })
    });

    const afterStoreRaw = await fs.readFile(PATHS.workingStore, 'utf8');

    let passed = false;
    try {
      assert.equal(invalidRoleRes.status, 400);
      assert.match(invalidRoleRes.body.error, /Invalid 'role'/);
      assert.equal(duplicateRes.status, 409);
      assert.match(duplicateRes.body.error, /already exists/);
      assert.equal(invalidPatchRes.status, 400);
      assert.match(invalidPatchRes.body.error, /Invalid 'status'/);
      assert.equal(afterStoreRaw, beforeStoreRaw);
      passed = true;
    } catch (err) {
      console.error('[T03 ERROR]', err);
    }

    const evidence =
      `POST invalid role -> HTTP ${invalidRoleRes.status} ${JSON.stringify(invalidRoleRes.body)}; ` +
      `POST duplicate ID -> HTTP ${duplicateRes.status} ${JSON.stringify(duplicateRes.body)}; ` +
      `PATCH invalid status -> HTTP ${invalidPatchRes.status} ${JSON.stringify(invalidPatchRes.body)}; ` +
      `Working store byte-identical before/after`;

    console.log(`[T03] ${passed ? 'PASS' : 'FAIL'} | ${evidence}`);

    results.push({
      test_id: 'T03',
      test_case: 'Constraint violation',
      expected:
        'Invalid enum rejected with HTTP 400; duplicate application_id rejected with HTTP 409; invalid status PATCH rejected with HTTP 400; working dataset uncorrupted',
      observed: `Invalid role HTTP ${invalidRoleRes.status}; Duplicate ID HTTP ${duplicateRes.status}; Invalid PATCH HTTP ${invalidPatchRes.status}; working store unchanged`,
      pass_fail: passed ? 'PASS' : 'FAIL',
      evidence
    });
  }

  const csvContent = buildCsv(results);
  await fs.writeFile(PATHS.validationResults, csvContent, 'utf8');
  await fs.writeFile(PATHS.rootValidationTemplate, csvContent, 'utf8');
  console.log(`Wrote validation results to ${PATHS.validationResults} and ${PATHS.rootValidationTemplate}`);

  if (results.some((r) => r.pass_fail !== 'PASS')) {
    process.exitCode = 1;
  }
}

runVerification().catch((err) => {
  console.error('Verification script failed:', err);
  process.exit(1);
});
