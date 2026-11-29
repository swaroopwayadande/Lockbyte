import { useState } from 'react';
import { Bell, CheckCheck, Trash2, ShieldAlert, Share2, UserPlus, LockKeyhole } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { useUI } from '../context/UIContext';
import { EmptyState, ErrorState, Skeleton } from '../components/common/Feedback';
import Button from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { formatDate, timeAgo } from '../utils/format';
import { errorMessage } from '../services/api';

const ICONS = {
  SECURITY_ALERT: ShieldAlert,
  MALWARE_DETECTED: ShieldAlert,
  FILE_SHARED: Share2,
  FILE_ACCESS_REVOKED: LockKeyhole,
  PERMISSION_CHANGED: LockKeyhole,
  NEW_TEAM_MEMBER: UserPlus,
};

export default function NotificationsPage() {
  const { items, unread, loading, markRead, markAllRead, removeNotification } = useNotifications();
  const { toast } = useUI();
  const [filter, setFilter] = useState('all');

  const visible = filter === 'unread' ? items.filter((item) => !item.read) : items;

  async function safeRun(action, message) {
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error('Action failed', errorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-muted">Real-time alerts delivered over authenticated Socket.IO connections.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}>{filter === 'all' ? 'Show unread only' : 'Show all'}</Button>
          <Button variant="primary" onClick={() => safeRun(markAllRead, 'All notifications marked as read')} disabled={!unread}><CheckCheck className="h-4 w-4" /> Mark all read</Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? <div className="space-y-2 p-5">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}</div> : visible.length === 0 ? (
          <EmptyState icon={Bell} title="You're all caught up" message={filter === 'unread' ? 'No unread notifications.' : 'Notifications about sharing, access changes and security alerts will appear here.'} />
        ) : (
          <div className="divide-y divide-line/60">
            {visible.map((item) => {
              const Icon = ICONS[item.type] || Bell;
              return (
                <div key={item._id} className={`flex items-start gap-4 px-5 py-4 ${item.read ? '' : 'bg-accent/[.03]'}`}>
                  <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${item.type.includes('SECURITY') || item.type.includes('MALWARE') ? 'border-red-500/30 bg-red-500/10 text-red-700' : 'border-sky-500/30 bg-sky-500/10 text-sky-700'}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-800">{item.title}</p>
                      {!item.read && <Badge color="sky">New</Badge>}
                    </div>
                    <p className="mt-1 break-words text-xs leading-relaxed text-muted">{item.message}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500" title={formatDate(item.createdAt)}>{timeAgo(item.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {!item.read && <button onClick={() => safeRun(() => markRead(item._id), 'Marked as read')} className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-sky-700" title="Mark as read"><CheckCheck className="h-4 w-4" /></button>}
                    <button onClick={() => safeRun(() => removeNotification(item._id), 'Notification removed')} className="rounded-md p-1.5 text-muted hover:bg-red-500/10 hover:text-red-700" title="Delete"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
