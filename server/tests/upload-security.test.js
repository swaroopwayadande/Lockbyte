'use strict';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { registerUser, cleanup } from './helpers';
import { File, SecurityEvent } from '../models';

const require = createRequire(import.meta.url);
const config = require('../config');
const unique = (p) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
const originalTestResult = config.malware.testResult;

async function upload(client, name, content, mimeType) {
  const request = client.post('/api/files/upload');
  request.attach('files', Buffer.isBuffer(content) ? content : Buffer.from(content), {
    filename: name,
    contentType: mimeType || 'application/octet-stream',
  });
  return request;
}

async function makeZip(entries, password) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lb-zip-'));
  for (const [name, content] of Object.entries(entries)) {
    await fs.writeFile(path.join(dir, path.basename(name)), content);
  }
  const output = path.join(dir, 'archive.zip');
  const args = ['a', '-tzip', '-y', output];
  if (password) args.push(`-p${password}`);
  args.push(...Object.keys(entries).map((name) => path.join(dir, path.basename(name))));
  execFileSync('7z', args, { stdio: 'ignore' });
  return { dir, buffer: await fs.readFile(output) };
}

describe('Expanded upload validation and malware states', () => {
  beforeEach(async () => {
    await cleanup();
    config.malware.testResult = originalTestResult;
  });
  afterEach(() => { config.malware.testResult = originalTestResult; });

  it('accepts common formats across categories with policy metadata', async () => {
    const { client } = await registerUser('Formats', unique('formats'));
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100', 'hex');
    const samples = [
      ['script.py', '# harmless test script\nprint("hello")\n', 'code'],
      ['data.json', '{"a":1}', 'documents'],
      ['photo.png', png, 'images'],
      ['audio.mp3', (() => { const b = Buffer.alloc(512, 0xff); b.set(Buffer.from('fff39064', 'hex'), 0); return b; })(), 'audio'],
    ];
    for (const [name, content, category] of samples) {
      // eslint-disable-next-line no-await-in-loop
      const response = await upload(client, name, content);
      expect([name, response.status]).toEqual([name, 201]);
      const result = response.body.data.results[0];
      expect(result.file.status).toBe('CLEAN');
      expect(result.file.category).toBe(category);
      expect(result.file.signatureVerified).toBe(true);
    }
  });

  it('rejects high-risk executables when the category is disabled', async () => {
    const { client } = await registerUser('Risk', unique('risk'));
    const response = await upload(client, 'program.exe', Buffer.from('MZ\x90\x00binary'));
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/disabled by policy/i);
  });

  it('rejects declared MIME and magic-byte mismatches', async () => {
    const { client } = await registerUser('Mismatch', unique('mismatch'));
    expect((await upload(client, 'fake.txt', 'plain text', 'image/png')).status).toBe(400);
    expect((await upload(client, 'fake.png', 'this is not a png', 'image/png')).status).toBe(400);
  });

  it('keeps SVG download-only and never renders it inline', async () => {
    const { client } = await registerUser('Svg', unique('svg'));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const response = await upload(client, 'image.svg', svg, 'image/svg+xml');
    expect(response.status).toBe(201);
    const file = response.body.data.results[0].file;
    expect(file.previewPolicy).toBe('none');
    expect(file.activeContent).toBe(true);
    const preview = await client.get(`/api/files/${file._id}/preview`);
    expect(preview.status).toBe(200);
    expect(preview.headers['content-disposition']).toContain('attachment');
  });

  it('rejects password-protected archives that cannot be inspected', async () => {
    const { client } = await registerUser('Archive', unique('archive'));
    const zip = await makeZip({ 'secret.txt': 'hidden' }, 'password123');
    try {
      const response = await upload(client, 'secret.zip', zip.buffer, 'application/zip');
      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/password-protected/i);
    } finally {
      await fs.rm(zip.dir, { recursive: true, force: true });
    }
  });

  it('never marks an infected or failed scan CLEAN and blocks downloads/shares', async () => {
    const { client } = await registerUser('Infected', unique('infected'));
    config.malware.testResult = 'infected';
    const infected = await upload(client, 'bad.txt', 'harmless test content');
    expect(infected.status).toBe(201);
    const fileId = infected.body.data.results[0].file._id;
    const file = await File.findById(fileId);
    expect(file.status).toBe('QUARANTINED');
    expect((await client.get(`/api/files/${fileId}/download`)).status).toBe(403);
    expect((await client.post(`/api/files/${fileId}/links`).send({ expiresInHours: 1 })).status).toBe(403);
    expect(await SecurityEvent.findOne({ type: 'MALWARE_DETECTED' })).toBeTruthy();

    config.malware.testResult = 'error';
    const failed = await upload(client, 'failed.txt', 'another harmless file');
    const failedId = failed.body.data.results[0].file._id;
    expect((await File.findById(failedId)).status).toBe('ERROR');
    expect((await client.get(`/api/files/${failedId}/download`)).status).toBe(403);

    // A successful rescan is the only path that can make a file downloadable.
    config.malware.testResult = 'clean';
    const rescanned = await client.post(`/api/admin/files/${fileId}/rescan`);
    expect(rescanned.status).toBe(200);
    expect(rescanned.body.data.file.status).toBe('CLEAN');
    expect((await client.get(`/api/files/${fileId}/download`)).status).toBe(200);
  });
});
