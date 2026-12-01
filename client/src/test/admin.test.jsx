import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminOverviewPage from '../pages/admin/AdminOverviewPage';

const mocks = vi.hoisted(() => ({ overview: vi.fn() }));

vi.mock('../services/platformService', () => ({
  platformService: {
    adminOverview: (...args) => mocks.overview(...args),
    securityStats: vi.fn(),
    links: vi.fn(),
    users: vi.fn(),
    audit: vi.fn(),
  },
}));

describe('AdminOverviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.overview.mockResolvedValue({
      users: 12, files: 48, storageBytes: 2 * 1024 * 1024, activeLinks: 5,
      alerts: 3, malwareDetections: 1, recentActivity: [], filesByStatus: [{ _id: 'CLEAN', count: 48 }],
    });
  });

  it('renders real aggregated metrics from the backend', async () => {
    render(<MemoryRouter><AdminOverviewPage /></MemoryRouter>);
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getAllByText('48').length).toBeGreaterThan(0);
    expect(screen.getByText('2.0 MB')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Files · CLEAN')).toBeInTheDocument();
  });

  it('shows an error state when the API fails', async () => {
    mocks.overview.mockRejectedValueOnce({ response: { data: { error: 'Forbidden' } } });
    render(<MemoryRouter><AdminOverviewPage /></MemoryRouter>);
    expect(await screen.findByText('Forbidden')).toBeInTheDocument();
  });
});
