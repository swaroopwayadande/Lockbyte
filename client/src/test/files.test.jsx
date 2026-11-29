import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import FilesPage from '../pages/FilesPage';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  folders: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('../services/fileService', () => ({
  fileService: {
    list: (...args) => mocks.list(...args),
    folders: (...args) => mocks.folders(...args),
    upload: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
    createLink: vi.fn(),
    grant: vi.fn(),
    changePermission: vi.fn(),
    revoke: vi.fn(),
    createFolder: vi.fn(),
    deleteFolder: vi.fn(),
  },
}));

vi.mock('../context/UIContext', () => ({
  useUI: () => ({ toast: { success: mocks.success, error: mocks.error, warning: mocks.warning, info: mocks.info }, confirm: mocks.confirm }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isManager: true, user: { role: 'ADMIN' } }),
}));

function renderPage() {
  return render(<MemoryRouter><FilesPage /></MemoryRouter>);
}

describe('FilesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ files: [], total: 0, pages: 1 });
    mocks.folders.mockResolvedValue({ folders: [] });
  });

  it('renders an empty state when there are no files', async () => {
    renderPage();
    expect(await screen.findByText(/no files found/i)).toBeInTheDocument();
  });

  it('renders uploaded files from the API', async () => {
    mocks.list.mockResolvedValue({
      files: [{ _id: '1', originalName: 'contract.pdf', extension: 'pdf', size: 2048, status: 'CLEAN', createdAt: new Date().toISOString(), isStarred: false }],
      total: 1, pages: 1,
    });
    renderPage();
    expect(await screen.findByText('contract.pdf')).toBeInTheDocument();
    expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
  });

  it('opens the upload dialog from the Upload button', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    expect(await screen.findByText(/drop files here to upload/i)).toBeInTheDocument();
  });

  it('shows an error state when loading fails', async () => {
    mocks.list.mockRejectedValueOnce({ response: { data: { error: 'Network unavailable' } } });
    renderPage();
    expect(await screen.findByText('Network unavailable')).toBeInTheDocument();
  });
});
