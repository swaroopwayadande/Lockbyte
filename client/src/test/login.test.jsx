import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from '../pages/auth/LoginPage';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ login: mocks.login, isAuthenticated: false, initializing: false }),
}));

vi.mock('../context/UIContext', () => ({
  useUI: () => ({ toast: { success: mocks.success, info: mocks.info, error: vi.fn(), warning: vi.fn() } }),
}));

function renderPage() {
  return render(<MemoryRouter><LoginPage /></MemoryRouter>);
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.login.mockResolvedValue({ mfaRequired: false });
  });

  it('submits email and password', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/work email/i), 'alex@example.com');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith(expect.objectContaining({ email: 'alex@example.com', password: 'StrongPass123' })));
    expect(mocks.success).toHaveBeenCalledWith('Welcome back');
  });

  it('switches to the MFA step when required', async () => {
    const user = userEvent.setup();
    mocks.login.mockResolvedValueOnce({ mfaRequired: true }).mockResolvedValueOnce({ mfaRequired: false });
    renderPage();
    await user.type(screen.getByLabelText(/work email/i), 'alex@example.com');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/two-factor verification/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/authenticator code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify and continue/i }));
    await waitFor(() => expect(mocks.login).toHaveBeenLastCalledWith(expect.objectContaining({ mfaCode: '123456' })));
  });

  it('shows backend validation errors', async () => {
    const user = userEvent.setup();
    mocks.login.mockRejectedValueOnce({ response: { data: { error: 'Invalid email or password' } } });
    renderPage();
    await user.type(screen.getByLabelText(/work email/i), 'alex@example.com');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });
});
