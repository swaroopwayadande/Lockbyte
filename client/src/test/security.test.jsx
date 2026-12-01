import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SecurityCenterPage from '../pages/SecurityCenterPage';

const mocks = vi.hoisted(() => ({
  stats: vi.fn(),
  events: vi.fn(),
  rules: vi.fn(),
  scanner: vi.fn(),
  monitor: vi.fn(),
  backups: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('../services/platformService', () => ({
  platformService: {
    securityStats: (...args) => mocks.stats(...args),
    events: (...args) => mocks.events(...args),
    rules: (...args) => mocks.rules(...args),
    scannerHealth: (...args) => mocks.scanner(...args),
    monitorHealth: (...args) => mocks.monitor(...args),
    backupStatus: (...args) => mocks.backups(...args),
    updateEvent: vi.fn(),
    updateRule: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isAdmin: true }),
}));

vi.mock('../context/UIContext', () => ({
  useUI: () => ({ toast: { success: mocks.success, error: mocks.error } }),
}));

describe('SecurityCenterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.stats.mockResolvedValue({
      total: 4, critical: 1, failedLogins: 1, malwareDetections: 1,
      severity: { CRITICAL: 1, HIGH: 1, MEDIUM: 2 }, timeline: [], recent: [],
    });
    mocks.events.mockResolvedValue({
      events: [{
        _id: 'event-1', type: 'MALWARE_DETECTED', severity: 'CRITICAL', status: 'OPEN',
        title: 'Malware detected in upload', description: 'EICAR matched a signature.',
        userEmail: 'swaroop@lockbyte.local', occurredAt: new Date().toISOString(),
      }],
      total: 1, pages: 1,
    });
    mocks.rules.mockResolvedValue({ rules: [] });
    mocks.scanner.mockResolvedValue({ reachable: true, engineVersion: '1.4.6', signatureVersion: '28198', queue: { pending: 0, active: 0 } });
    mocks.monitor.mockResolvedValue({ available: false, error: 'disabled' });
    mocks.backups.mockResolvedValue({ available: false, error: 'not configured' });
  });

  it('renders alerts, health cards and the review dialog without crashing', async () => {
    render(<MemoryRouter><SecurityCenterPage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Security Center' })).toBeInTheDocument();
    expect(await screen.findByText('Malware detected in upload')).toBeInTheDocument();
    expect(await screen.findByText('ClamAV 1.4.6 · signatures 28198')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Review' }).length).toBe(1);
  });
});
