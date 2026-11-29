import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authService } from '../services/authService';
import { initCsrf } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [security, setSecurity] = useState(null);
  const [initializing, setInitializing] = useState(true);

  const applySession = useCallback((data) => {
    if (!data) return;
    setUser(data.user || null);
    if (data.organization) setOrganization(data.organization);
    if (data.security) setSecurity(data.security);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await initCsrf();
        const data = await authService.me();
        if (active) applySession(data);
      } catch {
        if (active) {
          setUser(null);
          setOrganization(null);
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    load();
    const onExpired = () => {
      setUser(null);
      setOrganization(null);
    };
    window.addEventListener('lockbyte:session-expired', onExpired);
    return () => {
      active = false;
      window.removeEventListener('lockbyte:session-expired', onExpired);
    };
  }, [applySession]);

  const login = useCallback(async (payload) => {
    const data = await authService.login(payload);
    if (data.mfaRequired) return { mfaRequired: true };
    applySession({ ...data, organization: organization || data.organization });
    const me = await authService.me();
    applySession(me);
    return { mfaRequired: false };
  }, [applySession, organization]);

  const register = useCallback(async (payload) => {
    const data = await authService.register(payload);
    applySession({ ...data, organization: data.organization });
    return data;
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
      setOrganization(null);
      setSecurity(null);
    }
  }, []);

  const value = useMemo(() => ({
    user,
    organization,
    security,
    initializing,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'ADMIN',
    isManager: user?.role === 'ADMIN' || user?.role === 'MANAGER',
    login,
    register,
    logout,
    refreshMe: async () => applySession(await authService.me()),
    setUser,
  }), [user, organization, security, initializing, login, register, logout, applySession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
