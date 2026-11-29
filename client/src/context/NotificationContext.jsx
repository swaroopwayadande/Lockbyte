import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { platformService } from '../services/platformService';
import { useAuth } from './AuthContext';
import { useUI } from './UIContext';

const NotificationContext = createContext(null);
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { toast } = useUI();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      const data = await platformService.notifications({ limit: 30 });
      setItems(data.notifications || []);
      setUnread(data.unread || 0);
    } catch {
      // Silent: notifications are secondary to the page being viewed.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setUnread(0);
      return undefined;
    }
    refresh();
    const socket = io(SOCKET_URL, { withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('notification:new', (payload) => {
      setUnread((count) => count + 1);
      setItems((list) => [payload, ...list].slice(0, 30));
      if (payload.type === 'SECURITY_ALERT' || payload.type === 'MALWARE_DETECTED') {
        toast.warning(payload.title, payload.message);
      } else {
        toast.info(payload.title, payload.message);
      }
      refresh();
    });
    socket.on('connect_error', () => { /* reconnect handled by socket.io */ });
    return () => socket.disconnect();
  }, [user, refresh, toast]);

  const markRead = useCallback(async (id) => {
    await platformService.markRead(id);
    setItems((list) => list.map((n) => (n._id === id ? { ...n, read: true } : n)));
    setUnread((count) => Math.max(0, count - 1));
  }, []);

  const markAllRead = useCallback(async () => {
    await platformService.markAllRead();
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }, []);

  const value = useMemo(() => ({ items, unread, loading, refresh, markRead, markAllRead }), [items, unread, loading, refresh, markRead, markAllRead]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within NotificationProvider');
  return context;
}
