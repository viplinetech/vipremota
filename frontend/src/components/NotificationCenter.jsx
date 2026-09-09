// NotificationCenter.jsx
// Self-contained bell + dropdown + full "See all" modal, shared by every
// dashboard (User/job-seeker, Influencer) so the notification UX and its
// bulk-select/mark-read/delete behavior only ever needs to be built once
// and stays identical everywhere. Normalizes whatever shape of notification
// object the caller passes in (raw backend row OR an already-normalized
// one) rather than assuming one specific shape.
import React, { useState, useRef, useEffect } from 'react';

const fmtRelTime = (iso) => {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
};

const TYPE_ICON = {
  job_alert: '💼', withdrawal_requested: '💰', referral_converted: '🎉',
  account: '👤', bonus: '🎁', subscription: '⭐', default: '🔔',
};

const normalize = (n) => ({
  id: n.id,
  type: n.type || 'default',
  title: n.title || (n.message || n.text || '').slice(0, 60) || 'Notification',
  text: n.message || n.text || '',
  created_at: n.created_at,
  unread: n.unread !== undefined ? n.unread : !n.is_read,
});

const Checkbox = ({ checked, indeterminate, onChange, accent, border, size = 17 }) => {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!indeterminate && !checked; }, [indeterminate, checked]);
  const active = checked || indeterminate;
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
      <input ref={ref} type="checkbox" checked={!!checked} onChange={onChange}
        style={{ position: 'absolute', opacity: 0, width: size, height: size, margin: 0, cursor: 'pointer' }} />
      <span style={{
        width: size, height: size, borderRadius: 5, flexShrink: 0,
        border: `1.5px solid ${active ? accent : border}`,
        background: active ? accent : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s',
      }}>
        {checked && (
          <svg width={size - 6} height={size - 6} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        )}
        {indeterminate && !checked && <span style={{ width: size - 9, height: 2, borderRadius: 1, background: '#fff' }} />}
      </span>
    </label>
  );
};

const NotificationCenter = ({ notifications, unreadCount, token, notificationsBase, t, onNotificationsChange, accentColor }) => {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(null);
  const accent = accentColor || t.accent;

  const list = (notifications || []).map(normalize);
  const authHeaders = () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

  useEffect(() => { if (!showAll) setSelected(new Set()); }, [showAll]);

  const patchLocal = (updater) => onNotificationsChange && onNotificationsChange(updater(notifications || []));

  const markOneRead = (id) => {
    const prev = notifications || [];
    patchLocal(list_ => list_.map(n => n.id === id ? { ...n, is_read: true, unread: false } : n));
    fetch(`${notificationsBase}/${id}/read`, { method: 'PUT', headers: authHeaders() })
      .then(res => { if (!res.ok) throw new Error('failed'); })
      .catch(() => { onNotificationsChange && onNotificationsChange(prev); });
  };

  const markAllRead = () => {
    const prev = notifications || [];
    patchLocal(list_ => list_.map(n => ({ ...n, is_read: true, unread: false })));
    fetch(`${notificationsBase}/read-all`, { method: 'PUT', headers: authHeaders() })
      .then(res => { if (!res.ok) throw new Error('failed'); })
      .catch(() => { onNotificationsChange && onNotificationsChange(prev); });
  };

  const clearAll = async () => {
    const ids = list.map(n => n.id);
    if (!ids.length) return;
    if (!window.confirm(`Delete all ${ids.length} notification${ids.length !== 1 ? 's' : ''}? This cannot be undone.`)) return;
    const prev = notifications || [];
    setBusy('clear-all');
    try {
      patchLocal(() => []);
      const res = await fetch(`${notificationsBase}/bulk-delete`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ids }) });
      if (!res.ok) throw new Error('failed');
      setSelected(new Set());
    } catch {
      onNotificationsChange && onNotificationsChange(prev);
      alert('Could not delete notifications. Please try again.');
    }
    finally { setBusy(null); }
  };

  const toggleOne = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const allSelected = list.length > 0 && list.every(n => selected.has(n.id));
  const someSelected = list.some(n => selected.has(n.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(list.map(n => n.id)));

  const runBulk = async (action) => {
    const ids = [...selected];
    if (!ids.length) return;
    if (action === 'delete' && !window.confirm(`Delete ${ids.length} notification${ids.length !== 1 ? 's' : ''}? This cannot be undone.`)) return;
    const prev = notifications || [];
    setBusy(action);
    try {
      let res;
      if (action === 'read') {
        patchLocal(list_ => list_.map(n => ids.includes(n.id) ? { ...n, is_read: true, unread: false } : n));
        res = await fetch(`${notificationsBase}/bulk-read`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ ids }) });
      } else {
        patchLocal(list_ => list_.filter(n => !ids.includes(n.id)));
        res = await fetch(`${notificationsBase}/bulk-delete`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ ids }) });
      }
      if (!res.ok) throw new Error('failed');
      setSelected(new Set());
    } catch {
      onNotificationsChange && onNotificationsChange(prev);
      alert('Could not update those notifications. Please try again.');
    }
    finally { setBusy(null); }
  };

  const recent = list.slice(0, 8);

  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)} style={{
        background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '10px',
        width: '38px', height: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', fontSize: '16px', position: 'relative',
      }}>
        🔔
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute', top: '-4px', right: '-4px', background: t.danger, color: '#fff',
            fontSize: '10px', fontWeight: 700, width: '18px', height: '18px', borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${t.navBg || t.bgCard}`,
          }}>{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 198 }} />
          <div className="vr-notif-panel" style={{
            position: 'absolute', top: 'calc(100% + 10px)', right: 0, width: '380px', maxWidth: '92vw',
            background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '16px',
            boxShadow: '0 16px 48px rgba(0,0,0,0.22)', zIndex: 199, overflow: 'hidden', animation: 'vr-notif-in 0.15s ease',
          }}>
            <style>{`
              @keyframes vr-notif-in{from{opacity:0;transform:translateY(-6px);}to{opacity:1;transform:translateY(0);}}
              /* A button-anchored dropdown ('right: 0' relative to the bell
                 icon) only stays fully on-screen if the bell sits at the
                 very edge of the header. On both dashboards other controls
                 (profile menu, theme toggle) sit after it, so this could run
                 off the right edge on narrow phones. Below 640px it becomes
                 a fixed, centered panel instead - positioned relative to the
                 viewport, not the button, so it's guaranteed fully visible
                 on any screen size regardless of where the bell actually is. */
              @media (max-width:640px){
                .vr-notif-panel{
                  position:fixed!important;top:72px!important;
                  left:12px!important;right:12px!important;
                  width:auto!important;max-width:none!important;
                  max-height:calc(100vh - 96px)!important;
                  display:flex!important;flex-direction:column!important;
                }
                .vr-notif-list{max-height:none!important;flex:1!important;min-height:0!important;}
              }
            `}</style>
            <div style={{ padding: '16px 18px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${t.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: t.text }}>Notifications</span>
                {unreadCount > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: t.danger, borderRadius: 20, padding: '2px 9px' }}>{unreadCount} new</span>}
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {unreadCount > 0 && <button onClick={markAllRead} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: accent, fontWeight: 700, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>Mark all read</button>}
                {list.length > 0 && <button onClick={clearAll} disabled={busy === 'clear-all'} style={{ background: 'none', border: 'none', cursor: busy === 'clear-all' ? 'wait' : 'pointer', fontSize: 12, color: t.danger, fontWeight: 700, fontFamily: 'inherit', whiteSpace: 'nowrap', opacity: busy === 'clear-all' ? 0.6 : 1 }}>{busy === 'clear-all' ? 'Clearing…' : 'Clear all'}</button>}
                <button onClick={() => { setShowAll(true); setOpen(false); }} style={{ background: `${accent}15`, border: 'none', cursor: 'pointer', fontSize: 11, color: accent, fontWeight: 700, fontFamily: 'inherit', padding: '5px 11px', borderRadius: 8, whiteSpace: 'nowrap' }}>See all →</button>
              </div>
            </div>
            <div className="vr-notif-list" style={{ maxHeight: 380, overflowY: 'auto' }}>
              {recent.length === 0 ? (
                <div style={{ padding: '32px 20px', textAlign: 'center' }}>
                  <p style={{ fontSize: 28, marginBottom: 8 }}>🔔</p>
                  <p style={{ fontSize: 12, color: t.textMuted }}>No notifications yet</p>
                </div>
              ) : recent.map(n => (
                <div key={n.id} onClick={() => n.unread && markOneRead(n.id)} style={{
                  padding: '14px 18px', borderBottom: `1px solid ${t.border}`, cursor: n.unread ? 'pointer' : 'default',
                  background: n.unread ? `${accent}08` : 'transparent', display: 'flex', gap: 10,
                }}>
                  <span style={{ fontSize: 18, flexShrink: 0 }}>{TYPE_ICON[n.type] || TYPE_ICON.default}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: t.text }}>{n.title}</span>
                      <span style={{ fontSize: 10, color: t.textFaint, whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtRelTime(n.created_at)}</span>
                    </div>
                    <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5, margin: 0 }}>{n.text}</p>
                  </div>
                  {n.unread && <span style={{ width: 7, height: 7, borderRadius: '50%', background: accent, flexShrink: 0, marginTop: 5 }} />}
                </div>
              ))}
            </div>
            {list.length > 8 && (
              <button onClick={() => { setShowAll(true); setOpen(false); }} style={{ width: '100%', padding: '11px', background: 'none', border: 'none', borderTop: `1px solid ${t.border}`, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: accent, fontFamily: 'inherit' }}>
                View all {list.length} notifications →
              </button>
            )}
          </div>
        </>
      )}

      {showAll && (
        <div onClick={() => setShowAll(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 500, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '5vh 16px' }}>
          <div onClick={e => e.stopPropagation()} style={{
            background: t.bg, border: `1px solid ${t.border}`, borderRadius: 18, width: '100%', maxWidth: 560,
            maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 70px rgba(0,0,0,0.4)',
          }}>
            <div style={{ padding: '20px 24px', borderBottom: `1px solid ${t.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800, color: t.text, margin: 0 }}>All Notifications</h2>
                <p style={{ fontSize: 12, color: t.textMuted, margin: '4px 0 0' }}>{list.length} total · {unreadCount} unread</p>
              </div>
              <button onClick={() => setShowAll(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: t.textFaint }}>✕</button>
            </div>

            <div style={{ padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${t.border}` }}>
              <Checkbox checked={allSelected} indeterminate={someSelected} onChange={toggleAll} accent={accent} border={t.border} />
              <span style={{ fontSize: 12, fontWeight: 600, color: t.textMuted }}>{someSelected ? `${selected.size} selected` : 'Select all'}</span>
              {someSelected && (
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  <button onClick={() => runBulk('read')} disabled={!!busy} style={{ padding: '7px 13px', borderRadius: 8, border: 'none', background: accent, color: '#fff', fontSize: 12, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit', opacity: busy && busy !== 'read' ? 0.5 : 1 }}>
                    {busy === 'read' ? 'Marking…' : '✓ Mark as read'}
                  </button>
                  <button onClick={() => runBulk('delete')} disabled={!!busy} style={{ padding: '7px 13px', borderRadius: 8, border: `1px solid ${t.danger}`, background: 'transparent', color: t.danger, fontSize: 12, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit', opacity: busy && busy !== 'delete' ? 0.5 : 1 }}>
                    {busy === 'delete' ? 'Deleting…' : '🗑 Delete'}
                  </button>
                </div>
              )}
              {!someSelected && (
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 12, alignItems: 'center' }}>
                  {unreadCount > 0 && <button onClick={markAllRead} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: accent, fontWeight: 700, fontFamily: 'inherit' }}>Mark all read</button>}
                  {list.length > 0 && <button onClick={clearAll} disabled={busy === 'clear-all'} style={{ background: 'none', border: 'none', cursor: busy === 'clear-all' ? 'wait' : 'pointer', fontSize: 12, color: t.danger, fontWeight: 700, fontFamily: 'inherit', opacity: busy === 'clear-all' ? 0.6 : 1 }}>{busy === 'clear-all' ? 'Clearing…' : 'Clear all'}</button>}
                </div>
              )}
            </div>

            <div style={{ flex: 1, overflowY: 'auto' }}>
              {list.length === 0 ? (
                <div style={{ padding: '48px 20px', textAlign: 'center' }}>
                  <p style={{ fontSize: 32, marginBottom: 10 }}>🔔</p>
                  <p style={{ fontSize: 13, color: t.textMuted }}>No notifications yet</p>
                </div>
              ) : list.map(n => (
                <div key={n.id} onClick={() => toggleOne(n.id)} style={{
                  padding: '14px 24px', borderBottom: `1px solid ${t.border}`, cursor: 'pointer', display: 'flex', gap: 12,
                  background: selected.has(n.id) ? `${accent}10` : (n.unread ? `${accent}05` : 'transparent'),
                }}>
                  <div onClick={e => e.stopPropagation()} style={{ paddingTop: 2 }}>
                    <Checkbox checked={selected.has(n.id)} onChange={() => toggleOne(n.id)} accent={accent} border={t.border} />
                  </div>
                  <span style={{ fontSize: 18, flexShrink: 0 }}>{TYPE_ICON[n.type] || TYPE_ICON.default}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: t.text }}>{n.title}</span>
                      <span style={{ fontSize: 10, color: t.textFaint, whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtRelTime(n.created_at)}</span>
                    </div>
                    <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.55, margin: 0 }}>{n.text}</p>
                  </div>
                  {n.unread && <span style={{ width: 7, height: 7, borderRadius: '50%', background: accent, flexShrink: 0, marginTop: 5 }} />}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationCenter;
