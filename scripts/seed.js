import fs from 'node:fs/promises';
import { PATHS } from '../src/config/constants.js';
import { ApplicationStore } from '../src/store/applicationStore.js';

function parseCsvRecords(csvText) {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .trim()
    .split('\n');
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const values = line.split(',');
    const record = {};
    headers.forEach((header, index) => {
      record[header] = values[index];
    });
    return record;
  });
}

async function run() {
  const force = process.argv.includes('--force');

  // Verify original mock-input.json and practice-data.csv remain aligned (read-only check).
  const [jsonRaw, csvRaw] = await Promise.all([
    fs.readFile(PATHS.originalMockJson, 'utf8'),
    fs.readFile(PATHS.originalPracticeCsv, 'utf8')
  ]);
  const jsonRecords = JSON.parse(jsonRaw);
  const csvRecords = parseCsvRecords(csvRaw);

  if (JSON.stringify(jsonRecords) !== JSON.stringify(csvRecords)) {
    throw new Error('Mismatch detected between data/original/mock-input.json and practice-data.csv.');
  }

  const store = new ApplicationStore();
  const result = await store.ensureSeeded({ force });

  if (result.seeded) {
    console.log(
      `Seeded ${result.count} synthetic records from ${PATHS.originalMockJson} -> ${result.storePath}`
    );
  } else {
    console.log(
      `Working store already exists at ${result.storePath} (${result.count} records). ` +
        'Pass --force to reset from original inputs.'
    );
  }
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
