'use strict';

import { describe, it, expect } from 'vitest';
import { enabledEngines, scanFileWithEngines } from '../services/malware/engines';
import yara from '../services/malware/engines/yara';
import config from '../config';

describe('Extensible scan interface', () => {
  it('keeps optional YARA disabled by default', () => {
    expect(yara.enabled()).toBe(false);
    expect(enabledEngines()).toEqual([]);
  });

  it('runs the primary engine through the interface', async () => {
    const result = await scanFileWithEngines(require('path').join(__dirname, 'fixtures', 'sample.txt'));
    expect(['CLEAN', 'ERROR']).toContain(result.status);
    if (config.isTest) expect(result.status).toBe('CLEAN');
  });
});
