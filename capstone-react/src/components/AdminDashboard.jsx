import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useBlocker } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getApiUrl } from '../lib/api';
import { applyTheme } from '../lib/theme';

const SECTIONS = [
  { key: 'verification',    label: 'Verification Queue',    icon: 'fa-solid fa-user-check' },
  { key: 'circle_requests', label: 'Circle Requests',       icon: 'fa-solid fa-paper-plane' },
  { key: 'reports',         label: 'Reports',               icon: 'fa-solid fa-triangle-exclamation' },
  { key: 'support',         label: 'Support Tickets',       icon: 'fa-solid fa-headset' },
  { key: 'pending_deletions', label: 'Pending Deletions',   icon: 'fa-solid fa-clock-rotate-left' },
  { key: 'users',           label: 'All Users',             icon: 'fa-solid fa-users' },
  { key: 'communities',     label: 'Circles',               icon: 'fa-solid fa-network-wired' },
  { key: 'analytics',       label: 'Analytics',             icon: 'fa-solid fa-chart-line' },
  { key: 'events',          label: 'Campus Events',         icon: 'fa-solid fa-calendar-days' },
  { key: 'announcements',   label: 'Campus Feed Posts',     icon: 'fa-solid fa-bullhorn' },
  { key: 'globalfeed',      label: 'Global Feed',           icon: 'fa-solid fa-message' },
  { key: 'auditions',       label: 'Audition Applications', icon: 'fa-solid fa-microphone' },
  { key: 'user_flags',      label: 'User Flags',            icon: 'fa-solid fa-flag' },
  { key: 'moderation',      label: 'Content Monitor',       icon: 'fa-solid fa-shield' },
  { key: 'appeals',         label: 'Warning Appeals',       icon: 'fa-solid fa-gavel' },
];

// ── helpers ──────────────────────────────────────────────────────────────────
function toDateInput(d) {
  return d.toISOString().slice(0, 10);
}

function getPresetRange(preset) {
  const now = new Date();
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  let start = new Date(now);
  if (preset === 'today')  { start.setHours(0, 0, 0, 0); }
  if (preset === 'week')   { start.setDate(now.getDate() - 6); start.setHours(0,0,0,0); }
  if (preset === 'month')  { start.setDate(1); start.setHours(0,0,0,0); }
  if (preset === 'year')   { start = new Date(now.getFullYear(), 0, 1); }
  return { start, end };
}

function countInRange(items, dateField, start, end) {
  return items.filter(i => {
    const d = new Date(i[dateField]);
    return d >= start && d <= end;
  }).length;
}

// Simple bar chart — no external lib needed
function MiniBarChart({ data, color }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="analytics-bar-chart">
      {data.map((d, i) => (
        <div key={i} className="analytics-bar-col">
          <div className="analytics-bar-wrap">
            <div
              className="analytics-bar"
              style={{ height: `${Math.round((d.value / max) * 100)}%`, background: color }}
              title={`${d.label}: ${d.value}`}
            />
          </div>
          <div className="analytics-bar-label">{d.label}</div>
        </div>
      ))}
    </div>
  );
}

function AnalyticsStatCard({ label, value, sub, color, icon }) {
  return (
    <div className="analytics-stat-card">
      <div className="analytics-stat-icon" style={{ background: `${color}18`, color }}>
        <i className={icon}></i>
      </div>
      <div>
        <div className="analytics-stat-val" style={{ color }}>{value}</div>
        <div className="analytics-stat-lbl">{label}</div>
        {sub && <div className="analytics-stat-sub">{sub}</div>}
      </div>
    </div>
  );
}

function StatCard({ label, value, color, icon }) {
  return (
    <div className="adm-stat-card">
      <div className="adm-stat-icon" style={{ background: `${color}18`, color }}>
        <i className={icon}></i>
      </div>
      <div>
        <div className="adm-stat-val" style={{ color }}>{value}</div>
        <div className="adm-stat-lbl">{label}</div>
      </div>
    </div>
  );
}

// Inappropriate words filter (basic list — expand as needed)
const BAD_WORDS = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'damn', 'crap', 'puta', 'gago', 'bobo', 'tanga', 'putangina', 'leche', 'pakshet', 'ulol'];

const AUTO_MOD_REASON = 'Auto-detected: inappropriate language';

function containsBadWord(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return BAD_WORDS.some(w => lower.includes(w));
}

// ── USER FLAGS SECTION (extracted to avoid hooks-in-IIFE) ────────────────────
function UserFlagsSection({ admin }) {
  const [flags, setFlags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedFlag, setSelectedFlag] = useState(null);
  const [issuing, setIssuing] = useState(false);
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => {
    const loadFlags = async () => {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      try {
        const res = await fetch(getApiUrl('/api/admin-data?type=flags'), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const d = await res.json();
          setFlags(d.userFlags || []);
        }
      } catch { /* silent */ }
      setLoading(false);
    };
    loadFlags();
  }, []);

  const severityColors = { minor: 'var(--orange)', moderate: 'var(--cyber-yellow)', severe: 'var(--red)', critical: '#ff0000' };

  const issueWarning = async (flagId, severity, pointsToDeduct) => {
    if (!selectedFlag) return;
    setIssuing(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          action: 'issue_flag_warning',
          flag_id: flagId,
          user_id: selectedFlag.flagged_user_id,
          admin_id: admin?.id,
          severity,
          points_deducted: pointsToDeduct,
          community_id: selectedFlag.community_id,
          reason: selectedFlag.reason,
        }),
      });
      if (res.ok) {
        setFlags(prev => prev.map(f => f.id === flagId ? { ...f, status: 'warning_issued' } : f));
        setSelectedFlag(null);
        alert('Warning issued successfully!');
      } else { alert('Failed to issue warning'); }
    } catch (err) { console.error(err); alert('Failed to issue warning'); }
    setIssuing(false);
  };

  const dismissFlag = async (flagId) => {
    const token = localStorage.getItem('accessToken');
    await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'dismiss_flag', flag_id: flagId, admin_id: admin?.id }),
    });
    setFlags(prev => prev.map(f => f.id === flagId ? { ...f, status: 'dismissed' } : f));
    setSelectedFlag(null);
  };

  const pendingFlags = flags.filter(f => f.status === 'pending');
  const reviewedFlags = flags.filter(f => f.status !== 'pending');

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <span>User Flags</span>
          <SectionInfoPanel sectionKey="user_flags" show={showInfo} onToggle={() => setShowInfo(v => !v)} />
        </div>
        <span style={{ fontSize: 12, color: 'var(--cyber-yellow)' }}>{pendingFlags.length} pending</span>
      </div>
      {loading ? <div className="adm-empty"><i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 24 }}></i><div style={{ marginTop: 10 }}>Loading flags...</div></div>
      : flags.length === 0 ? <div className="adm-empty"><i className="fa-solid fa-circle-check" style={{ fontSize: 32, marginBottom: 10 }}></i><div>No flags yet</div></div>
      : (
        <>
          {pendingFlags.length > 0 && (
            <>
              <div style={{ padding: '12px 20px', background: 'rgba(252,238,10,0.05)', borderBottom: '1px solid rgba(252,238,10,0.2)', fontSize: 11, fontWeight: 700, letterSpacing: 2, color: 'var(--cyber-yellow)' }}>PENDING REVIEW — {pendingFlags.length}</div>
              {pendingFlags.map(flag => (
                <div key={flag.id} style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ display: 'flex', gap: 14, marginBottom: 12 }}>
                    <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(252,238,10,0.1)', border: '2px solid var(--cyber-yellow)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800, overflow: 'hidden' }}>
                      {flag.flagged_user?.avatar_url ? <img src={flag.flagged_user.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : flag.flagged_user?.full_name?.[0]?.toUpperCase() || '?'}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{flag.flagged_user?.full_name || 'Unknown'}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>ID: {flag.flagged_user?.ctu_id} · Circle: {flag.community?.name || 'N/A'}</div>
                      <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: `${severityColors[flag.severity]}15`, border: `1px solid ${severityColors[flag.severity]}`, borderRadius: 6, fontSize: 10, fontWeight: 700, color: severityColors[flag.severity], textTransform: 'uppercase', letterSpacing: 1 }}>{flag.severity}</div>
                    </div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '10px 12px', marginBottom: 12, fontSize: 13, color: 'var(--text-muted)' }}><strong style={{ color: 'white' }}>Reason:</strong> {flag.reason}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>Flagged by: {flag.flagger?.full_name} ({flag.flagger?.ctu_id}) · {new Date(flag.created_at).toLocaleString()}</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="cyber-btn" onClick={() => setSelectedFlag(flag)} style={{ flex: 1, background: 'rgba(252,238,10,0.15)', color: 'var(--cyber-yellow)', border: '1px solid var(--cyber-yellow)' }}><i className="fa-solid fa-gavel" style={{ marginRight: 6 }}></i>Issue Warning</button>
                    <button className="cyber-btn secondary" onClick={() => dismissFlag(flag.id)} style={{ flex: 1 }}>Dismiss</button>
                  </div>
                </div>
              ))}
            </>
          )}
          {reviewedFlags.length > 0 && (
            <>
              <div style={{ padding: '12px 20px', background: 'rgba(0,240,255,0.05)', borderBottom: '1px solid rgba(0,240,255,0.2)', fontSize: 11, fontWeight: 700, letterSpacing: 2, color: 'var(--cyber-cyan)', marginTop: 16 }}>REVIEWED — {reviewedFlags.length}</div>
              {reviewedFlags.slice(0, 10).map(flag => (
                <div key={flag.id} style={{ padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', opacity: 0.6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span>{flag.flagged_user?.full_name} · {flag.community?.name}</span>
                    <span style={{ color: flag.status === 'warning_issued' ? 'var(--cyber-yellow)' : 'var(--text-muted)' }}>{flag.status === 'warning_issued' ? 'Warning Issued' : 'Dismissed'}</span>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
      {selectedFlag && (
        <div className="modal-overlay" onClick={() => setSelectedFlag(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h3 style={{ marginBottom: 16, color: 'var(--cyber-yellow)' }}><i className="fa-solid fa-gavel" style={{ marginRight: 8 }}></i>Issue Official Warning</h3>
            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{selectedFlag.flagged_user?.full_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>ID: {selectedFlag.flagged_user?.ctu_id}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}><strong style={{ color: 'white' }}>Reason:</strong> {selectedFlag.reason}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[{ severity: 'minor', points: 1, label: 'Minor (-1 point)', desc: 'Small violation' }, { severity: 'moderate', points: 3, label: 'Moderate (-3 points)', desc: 'Concerning behavior' }, { severity: 'severe', points: 5, label: 'Severe (-5 points)', desc: 'Serious violation' }, { severity: 'critical', points: 10, label: 'Critical (-10 points)', desc: 'Extreme violation' }].map(opt => (
                <button key={opt.severity} className="cyber-btn" onClick={() => issueWarning(selectedFlag.id, opt.severity, opt.points)} disabled={issuing} style={{ background: `${severityColors[opt.severity]}15`, color: severityColors[opt.severity], border: `1px solid ${severityColors[opt.severity]}`, justifyContent: 'space-between', textAlign: 'left' }}>
                  <div><div style={{ fontWeight: 700 }}>{opt.label}</div><div style={{ fontSize: 10, opacity: 0.7 }}>{opt.desc}</div></div>
                  <i className="fa-solid fa-gavel"></i>
                </button>
              ))}
            </div>
            <button className="cyber-btn secondary" onClick={() => setSelectedFlag(null)} style={{ width: '100%', marginTop: 16 }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── SECTION INFO PANEL ───────────────────────────────────────────────────────
const SECTION_INFO = {
  verification:       'New students waiting for their CTU ID to be verified by admin. Approve to grant platform access or reject to remove their registration.',
  circle_requests:    'Circle creation requests submitted by students. Approve to create the circle on the platform or reject with a reason.',
  reports:            'Content reports submitted by users. Pending = waiting for admin action. Use ✓ to mark reviewed, ⚠ to escalate to deletion warning, or 🗑 to remove the content.',
  support:            'Support tickets submitted by students through the Help Center. Resolve when the issue is addressed, Close to dismiss without action.',
  pending_deletions:  'Accounts and circles flagged for deletion with a 7-day appeal window. Confirm Delete for permanent removal or Dismiss to clear the flag.',
  users:              'All registered student accounts. Click a row to view full profile, ID photo, and take moderation actions (warn, ban, flag for deletion).',
  communities:        'All circles on the platform. Verify to mark official, toggle Audition on/off, or flag for deletion. Forming = circle has not yet reached 3 members.',
  auditions:          'Read-only overview of all circle applications across the platform. Use the filter to view by status. Acceptance and rejection are handled by circle leaders.',
  user_flags:         'Flags submitted by circle leaders to report problematic members. Admin can issue a formal warning or dismiss the flag.',
  moderation:         'Auto-detected posts and messages containing inappropriate language. These were flagged automatically by the bad word filter.',
  appeals:            'Warning appeals submitted by students who believe a warning was issued incorrectly. Approve to overturn the warning and restore trust points.',
};

function SectionInfoPanel({ sectionKey, show, onToggle }) {
  const text = SECTION_INFO[sectionKey];
  if (!text) return null;
  return (
    <>
      <button onClick={onToggle}
        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, padding: 0, marginLeft: 6,
          color: show ? 'var(--cyber-cyan)' : 'var(--text-muted)', transition: 'color 0.15s' }}
        title="What is this section?">
        <i className="fa-solid fa-circle-info"></i>
      </button>
      {show && (
        <div style={{ gridColumn: '1/-1', margin: '0 20px 12px', padding: '12px 16px', background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>
          <i className="fa-solid fa-circle-info" style={{ marginRight: 8, color: 'var(--cyber-cyan)' }}></i>{text}
        </div>
      )}
    </>
  );
}

// ── FLAG FOR DELETION MODAL ──────────────────────────────────────────────────
const USER_DELETION_REASONS = [
  'Fake or fraudulent identity',
  'Repeated harassment',
  'Spam or bot account',
  'Severe community guideline violation',
  'Requested by user',
  'Other',
];
const CIRCLE_DELETION_REASONS = [
  'Inactive or abandoned circle',
  'Circle used for harmful content',
  'Severe community guideline violation',
  'Circle created for spam/misinformation',
  'Duplicate or test circle',
  'Other',
];

function FlagForDeletionModal({ target, onConfirm, onCancel }) {
  const reasons = target.type === 'user' ? USER_DELETION_REASONS : CIRCLE_DELETION_REASONS;
  const [reason, setReason] = useState(reasons[0]);
  const [customReason, setCustomReason] = useState('');

  const finalReason = reason === 'Other' ? customReason.trim() : reason;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-box" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <h3 style={{ color: '#a855f7', marginBottom: 6 }}>
          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 8 }}></i>
          Flag for Deletion
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          <strong style={{ color: 'var(--text-primary)' }}>{target.name}</strong> will be notified and given <strong>7 days</strong> to appeal via Support Ticket. The {target.type === 'user' ? 'account' : 'circle'} will NOT be deleted yet.
        </p>

        <div className="input-group">
          <label>REASON FOR FLAGGING</label>
          {reasons.map(r => (
            <label key={r} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', cursor: 'pointer', fontSize: 13, color: reason === r ? 'var(--text-primary)' : 'var(--text-muted)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)}
                style={{ accentColor: '#a855f7', width: 15, height: 15, flexShrink: 0, cursor: 'pointer' }} />
              {r}
            </label>
          ))}
        </div>

        {reason === 'Other' && (
          <div className="input-group" style={{ marginTop: 10 }}>
            <label>SPECIFY REASON</label>
            <textarea
              value={customReason}
              onChange={e => setCustomReason(e.target.value)}
              placeholder="Describe the reason..."
              rows={3}
              style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: 8, padding: '10px 12px', color: 'white', fontSize: 13, fontFamily: 'inherit', resize: 'none' }}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button
            className="cyber-btn"
            style={{ flex: 1, background: 'rgba(168,85,247,0.15)', borderColor: '#a855f7', color: '#a855f7' }}
            disabled={!finalReason}
            onClick={() => onConfirm(finalReason)}>
            <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 6 }}></i>Send Warning
          </button>
          <button className="cyber-btn secondary" style={{ flex: 1 }} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── SUPPORT TICKETS SECTION (extracted to avoid hooks-in-IIFE) ───────────────
function SupportTicketsSection() {
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    fetch(getApiUrl('/api/admin-data'), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(r => r.json())
      .then(d => { setTickets(d.tickets || []); setLoadingTickets(false); })
      .catch(() => setLoadingTickets(false));
  }, []);

  const updateStatus = async (id, status, userId) => {
    const token = localStorage.getItem('accessToken');
    await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'update_ticket', id, status, user_id: userId }),
    });
    setTickets(prev => prev.map(t => t.id === id ? { ...t, status } : t));
  };

  const statusColor = { open: 'var(--orange)', resolved: 'var(--green)', closed: 'var(--text-muted)' };
  const categoryColor = {
    'Bug Report':         { color: 'var(--red)',          bg: 'rgba(247,95,95,0.08)',     border: 'rgba(247,95,95,0.3)' },
    'Account Issue':      { color: 'var(--cyber-yellow)', bg: 'rgba(252,238,10,0.08)',    border: 'rgba(252,238,10,0.3)' },
    'General Question':   { color: 'var(--cyber-cyan)',   bg: 'rgba(0,240,255,0.08)',     border: 'rgba(0,240,255,0.2)' },
    'Circle Problem':     { color: '#a855f7',             bg: 'rgba(168,85,247,0.08)',    border: 'rgba(168,85,247,0.3)' },
    'Other':              { color: 'var(--text-muted)',   bg: 'rgba(255,255,255,0.05)',   border: 'rgba(255,255,255,0.1)' },
    'Ban Appeal':         { color: '#ff4444',             bg: 'rgba(255,68,68,0.12)',     border: 'rgba(255,68,68,0.4)' },
    'Suspension Appeal':  { color: 'var(--orange)',       bg: 'rgba(247,169,79,0.12)',    border: 'rgba(247,169,79,0.4)' },
    'Deletion Appeal':    { color: '#a855f7',             bg: 'rgba(168,85,247,0.12)',    border: 'rgba(168,85,247,0.4)' },
  };

  const supportTickets = tickets.filter(t => t.category !== 'Ban Appeal' && t.category !== 'Suspension Appeal');

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2><i className="fa-solid fa-headset" style={{ marginRight: 10 }}></i>Support Tickets</h2>
          <button onClick={() => setShowInfo(v => !v)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: showInfo ? 'var(--cyber-cyan)' : 'var(--text-muted)', fontSize: 15, padding: 0 }} title="What do these statuses mean?">
            <i className="fa-solid fa-circle-info"></i>
          </button>
        </div>
        <span className="adm-badge">{supportTickets.filter(t => t.status === 'open').length} open</span>
      </div>
      {showInfo && (
        <div style={{ margin: '0 20px 12px', padding: '12px 16px', background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, fontSize: 12 }}>
          <div style={{ fontWeight: 700, color: 'var(--cyber-cyan)', marginBottom: 8 }}>Status Guide</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div><span style={{ color: 'var(--orange)', fontWeight: 700 }}>OPEN</span> — Ticket is waiting for admin action. Newly submitted tickets start here.</div>
            <div><span style={{ color: 'var(--green)', fontWeight: 700 }}>RESOLVED</span> — Issue was addressed and solved. User gets notified that their ticket is resolved.</div>
            <div><span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>CLOSED</span> — Ticket dismissed without action (e.g. spam, duplicate, not a real issue). User gets notified.</div>
          </div>
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8 }}>
            <i className="fa-solid fa-lightbulb" style={{ marginRight: 5, color: 'var(--cyber-yellow)' }}></i>
            Use <strong>Resolve</strong> when you've actually fixed the problem. Use <strong>Close</strong> when the ticket doesn't need action.
          </div>
        </div>
      )}
      {loadingTickets ? <div className="adm-empty">Loading...</div>
      : supportTickets.length === 0 ? <div className="adm-empty">No support tickets yet.</div>
      : (
        <div style={{ overflowY: 'auto', maxHeight: '65vh' }}>
          <table className="adm-table">
            <thead><tr><th>USER</th><th>CATEGORY</th><th>MESSAGE</th><th>STATUS</th><th>DATE</th><th>ACTIONS</th></tr></thead>
            <tbody>
              {supportTickets.map(t => (
                <tr key={t.id}>
                  <td style={{ fontSize: 11 }}>
                    <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{t.accounts?.full_name || '—'}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{t.accounts?.ctu_id}</div>
                  </td>
                  <td><span className="adm-tag" style={{ color: categoryColor[t.category]?.color, background: categoryColor[t.category]?.bg, borderColor: categoryColor[t.category]?.border }}>{t.category}</span></td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 260, cursor: 'pointer' }} onClick={() => setSelectedTicket(t)} title="Click to view full message">
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.message}</div>
                    <div style={{ fontSize: 10, color: 'var(--cyber-cyan)', marginTop: 2 }}>Click to expand</div>
                  </td>
                  <td><span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20, color: statusColor[t.status] || 'var(--text-muted)', border: `1px solid ${statusColor[t.status] || '#333'}` }}>{t.status?.toUpperCase()}</span></td>
                  <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{new Date(t.created_at).toLocaleDateString()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {t.status === 'open' && <button className="adm-btn" style={{ color: 'var(--green)', borderColor: 'var(--green)', background: 'rgba(62,207,142,0.08)', fontSize: 10 }} onClick={() => updateStatus(t.id, 'resolved', t.user_id)}><i className="fa-solid fa-check"></i> Resolve</button>}
                      {t.status !== 'closed' && <button className="adm-btn" style={{ color: 'var(--text-muted)', borderColor: '#333', fontSize: 10 }} onClick={() => updateStatus(t.id, 'closed', t.user_id)}>Close</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {/* Full message modal */}
      {selectedTicket && (
        <div className="modal-overlay" onClick={() => setSelectedTicket(null)}>
          <div className="adm-modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 500, width: '90vw', padding: 28, borderRadius: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text-primary)' }}>{selectedTicket.accounts?.full_name || '—'}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{selectedTicket.accounts?.ctu_id} · {new Date(selectedTicket.created_at).toLocaleDateString()}</div>
              </div>
              <span className="adm-tag" style={{ color: categoryColor[selectedTicket.category]?.color, background: categoryColor[selectedTicket.category]?.bg, borderColor: categoryColor[selectedTicket.category]?.border }}>{selectedTicket.category}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '14px 16px', marginBottom: 16 }}>
              {selectedTicket.message}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {selectedTicket.status === 'open' && (
                <button className="adm-btn" style={{ color: 'var(--green)', borderColor: 'var(--green)', background: 'rgba(62,207,142,0.08)' }}
                  onClick={() => { updateStatus(selectedTicket.id, 'resolved', selectedTicket.user_id); setSelectedTicket(null); }}>
                  <i className="fa-solid fa-check" style={{ marginRight: 5 }} />Resolve
                </button>
              )}
              {selectedTicket.status !== 'closed' && (
                <button className="adm-btn" style={{ color: 'var(--text-muted)', borderColor: '#333' }}
                  onClick={() => { updateStatus(selectedTicket.id, 'closed', selectedTicket.user_id); setSelectedTicket(null); }}>
                  Close
                </button>
              )}
              <button className="adm-btn" onClick={() => setSelectedTicket(null)}>Dismiss</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const admin = JSON.parse(localStorage.getItem('currentUser'));
  const [adminTermsAccepted, setAdminTermsAccepted] = useState(
    () => !!localStorage.getItem('nexo-admin-terms-accepted')
  );
  const [showAdminAgreement, setShowAdminAgreement] = useState(false);
  const [section, setSection] = useState('analytics');
  const [students, setStudents] = useState([]);
  const [communities, setCommunities] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [globalMessages, setGlobalMessages] = useState([]);
  const [auditions, setAuditions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [selectedCircle, setSelectedCircle] = useState(null);
  const [circleMembers, setCircleMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [reports, setReports] = useState([]);
  const [allMessages, setAllMessages] = useState([]);
  const [allCircleAnnouncements, setAllCircleAnnouncements] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [circleRequests, setCircleRequests] = useState([]);
  const [pendingAppealsCount, setPendingAppealsCount] = useState(0);
  const [showFlagModal, setShowFlagModal] = useState(null); // { type: 'user'|'circle', id, name, leaderId? }
  const [audFilter, setAudFilter] = useState('all');
  const [showSectionInfo, setShowSectionInfo] = useState(false);
  const [togglingOfficialId, setTogglingOfficialId] = useState(null);
  const [processingRequestId, setProcessingRequestId] = useState(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(() => {
    // LandingWrapper appends ?back=1 when admin presses Back and lands on /
    const params = new URLSearchParams(window.location.search);
    if (params.get('back') === '1') {
      // Clean the URL so refreshing doesn't re-open the modal
      window.history.replaceState({}, '', '/admin');
      return true;
    }
    return false;
  });

  // ── Analytics state ──────────────────────────────────────────────────────
  const [preset, setPreset] = useState('week');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd]   = useState('');
  const [useCustom, setUseCustom]   = useState(false);

  // ── Campus Feed post composer state ──────────────────────────────────────
  const [newAdminPost, setNewAdminPost] = useState({ title: '', content: '', post_type: 'announcement' });
  const [postingAdminPost, setPostingAdminPost] = useState(false);
  // -- Campus Events state
  const [campusEvents, setCampusEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [newEvent, setNewEvent] = useState({ title: '', description: '', category: 'general', event_date: '', event_end_date: '', event_time: '', location: '' });
  const [postingEvent, setPostingEvent] = useState(false);
  const [evTab, setEvTab] = useState('upcoming');

  // ── Navigation blocker: intercepts ALL navigation away from /admin ──────────
  const adminLeavingRef = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !adminLeavingRef.current &&
    currentLocation.pathname === '/admin' &&
    nextLocation.pathname !== '/admin'
  );

  useEffect(() => {
    if (blocker.state === 'blocked') setShowLogoutConfirm(true);
  }, [blocker.state]);

  const confirmAdminLogout = () => {
    adminLeavingRef.current = true;
    setShowLogoutConfirm(false);
    localStorage.removeItem('currentUser');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    if (blocker.state === 'blocked') {
      blocker.proceed();
    } else {
      navigate('/auth', { replace: true });
    }
  };

  const handleCancelAdminLogout = () => {
    setShowLogoutConfirm(false);
    if (blocker.state === 'blocked') blocker.reset();
  };

  // ── beforeunload guard (tab close / refresh / external URL) ──────────────
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (adminLeavingRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const adminNavTo = (newSection) => {
    setSection(newSection);
    setSelectedCircle(null);
    setShowSectionInfo(false);
  };

  const EVENT_CATS = [
    { key: 'semester',   label: 'Semester',           color: '#facc15' },
    { key: 'exam',       label: 'Exam Schedules',      color: '#f87171' },
    { key: 'enrollment', label: 'Enrollment',          color: '#34d399' },
    { key: 'holiday',    label: 'Holidays',            color: '#fb923c' },
    { key: 'sports',     label: 'Sports / Intramural', color: '#a78bfa' },
    { key: 'cultural',   label: 'Cultural',            color: '#f472b6' },
    { key: 'seminar',    label: 'Seminar',             color: '#22d3ee' },
    { key: 'general',    label: 'General',             color: '#94a3b8' },
  ];

  const loadCampusEvents = async () => {
    setEventsLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(getApiUrl('/api/admin-data'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) { const d = await res.json(); setCampusEvents(d.campusEvents || []); }
    } catch { setCampusEvents([]); }
    setEventsLoading(false);
  };

  const submitEvent = async () => {
    if (!newEvent.title.trim() || !newEvent.event_date) return;
    setPostingEvent(true);
    const token = localStorage.getItem('accessToken');
    try {
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          action: 'add_event',
          title: newEvent.title.trim(),
          description: newEvent.description.trim(),
          category: newEvent.category,
          event_date: newEvent.event_date,
          event_end_date: newEvent.event_end_date || newEvent.event_date,
          event_time: newEvent.event_time || null,
          location: newEvent.location.trim() || null,
          poster_id: admin?.id || null,
        }),
      });
      if (res.ok) {
        setNewEvent({ title: '', description: '', category: 'general', event_date: '', event_end_date: '', event_time: '', location: '' });
        setShowEventForm(false);
        loadCampusEvents();
        showToast('Event added.');
      } else showToast('Failed to add event.');
    } catch { showToast('Network error.'); }
    setPostingEvent(false);
  };

  const deleteEvent = async (id) => {
    if (!confirm('Delete this event?')) return;
    const token = localStorage.getItem('accessToken');
    try {
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'delete_event', id }),
      });
      if (res.ok) { loadCampusEvents(); showToast('Event deleted.'); }
      else showToast('Failed to delete event.');
    } catch { showToast('Network error.'); }
  };

  const submitAdminPost = async () => {
    if (!newAdminPost.title.trim() || !newAdminPost.content.trim()) return;
    setPostingAdminPost(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          action: 'admin_post',
          admin_id: admin?.id,
          admin_name: admin?.full_name || 'Admin',
          title: newAdminPost.title.trim(),
          content: newAdminPost.content.trim(),
          post_type: newAdminPost.post_type,
        }),
      });
      if (res.ok) {
        setNewAdminPost({ title: '', content: '', post_type: 'announcement' });
        showToast('Post published.');
        fetchData();
      } else showToast('Failed to post.');
    } catch { showToast('Failed to post.'); }
    setPostingAdminPost(false);
  };

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const fetchData = useCallback(async () => {
    setLoading(true);
    const token = localStorage.getItem('accessToken');
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const [commRes, adminRes, appealsRes] = await Promise.all([
        fetch(getApiUrl('/api/communities'), { headers: authHeaders }),
        fetch(getApiUrl('/api/admin-data'), { headers: authHeaders }),
        fetch(getApiUrl('/api/admin-data?type=appeals'), { headers: authHeaders }),
      ]);
      const adminData = adminRes.ok ? await adminRes.json() : {};
      if (appealsRes.ok) {
        const appealsData = await appealsRes.json();
        const pendingWarnings = (appealsData.appeals || []).filter(a => a.status === 'pending').length;
        setPendingAppealsCount(pendingWarnings);
      }
      setCommunities(commRes.ok ? await commRes.json() : []);
      setStudents((adminData.students || []).map(s => {
        // account_status and account_details may come back as an array or object
        const asRaw = Array.isArray(s.account_status) ? s.account_status[0] : s.account_status;
        const { id: _asId, ...accountStatus } = asRaw || {};
        const adRaw = Array.isArray(s.account_details) ? s.account_details[0] : s.account_details;
        const { id: _adId, ...accountDetails } = adRaw || {};
        // accounts table uses ctu_id, map it to student_id for display consistency
        return { ...s, ...accountStatus, ...accountDetails, student_id: s.student_id || s.ctu_id };
      }));
      setAnnouncements(adminData.announcements || []);
      setAuditions(adminData.auditions || []);
      setGlobalMessages(adminData.messages || []);
      setMemberships(adminData.memberships || []);
      setReports(adminData.reports || []);
      setAllMessages(adminData.allMessages || []);
      setAllCircleAnnouncements(adminData.circleAnnouncements || []);
      setCampusEvents(adminData.campusEvents || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, []);

  const fetchCircleRequests = useCallback(async () => {
    try {
      const res = await fetch(getApiUrl('/api/circle-requests'));
      const data = await res.json();
      setCircleRequests(Array.isArray(data) ? data : []);
    } catch { setCircleRequests([]); }
  }, []);

  const approveCircleRequest = async (req) => {
    if (processingRequestId === req.id) return;
    setProcessingRequestId(req.id);
    try {
      const res = await fetch(getApiUrl('/api/circle-requests/approve'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: req.id, adminId: admin?.id }),
      });
      
      if (!res.ok) { 
        const d = await res.json().catch(() => ({ message: 'Unknown error' })); 
        showToast(d.message || 'Failed to approve.'); 
        await fetchCircleRequests();
        return; 
      }
      
      await res.json();
      showToast(`Circle "${req.name}" approved.`);
      await fetchCircleRequests();
      await fetchData();
    } catch (err) { 
      console.error('[APPROVE ERROR]', err);
      showToast('Network error.'); 
    } finally {
      setProcessingRequestId(null);
    }
  };

  const rejectCircleRequest = async (req, note) => {
    if (processingRequestId === req.id) return;
    setProcessingRequestId(req.id);
    try {
      await fetch(getApiUrl('/api/circle-requests/reject'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: req.id, adminId: admin?.id, note }),
      });
      showToast('Circle request rejected.');
      await fetchCircleRequests();
    } catch { showToast('Network error.'); }
    finally { setProcessingRequestId(null); }
  };

  const deleteCircleRequest = async (id) => {
    if (!confirm('Delete this circle request record? This only removes the log entry — it won\'t affect any approved circle.')) return;
    try {
      const res = await fetch(getApiUrl('/api/circle-requests/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: id, adminId: admin?.id }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); showToast(d.message || 'Delete failed.'); return; }
      showToast('Record deleted.');
      fetchCircleRequests();
    } catch (err) { showToast('Error: ' + err.message); }
  };

  useEffect(() => { fetchData(); loadCampusEvents(); fetchCircleRequests(); }, [fetchData, fetchCircleRequests]);

  // Force cyber-dark theme in admin — restore user's theme on leaving
  useEffect(() => {
    const userTheme = localStorage.getItem('nexo-theme') || 'cyber-dark';
    applyTheme('cyber-dark');
    return () => applyTheme(userTheme); // restore when admin unmounts
  }, []);

  // Real-time: new reports appear instantly in admin panel
  useEffect(() => {
    const sub = supabase.channel('admin:reports')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reports' },
        (payload) => {
          setReports(prev => [payload.new, ...prev]);
        }
      ).subscribe();
    return () => supabase.removeChannel(sub);
  }, []);

  const viewCircleMembers = async (circle) => {
    setSelectedCircle(circle);
    setLoadingMembers(true);
    const { data, error } = await supabase.from('memberships')
      .select('*, accounts:user_id(full_name, ctu_id)')
      .eq('community_id', circle.id);
    if (error) console.error('Error loading members:', error);
    setCircleMembers(data || []);
    setLoadingMembers(false);
  };

  const approveStudent = async (id, name) => {
    if (!confirm('Approve this student?')) return;
    const res = await fetch(getApiUrl(`/api/verify-student/${id}`), { method: 'POST' });
    if (res.ok) {
      showToast(`${name} approved.`);
      setStudents(prev => prev.map(s => s.id === id ? { ...s, is_verified: true } : s));
    } else showToast('Failed to approve.');
  };

  const rejectStudent = async (id, name) => {
    const res = await fetch(getApiUrl('/api/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete-user', id }),
    });
    if (res.ok) { showToast('Student rejected and removed.'); fetchData(); }
    else showToast('Failed to reject.');
  };

  const toggleOfficialCircle = async (id, currentValue, name) => {
    if (togglingOfficialId === id) return;
    const next = !Boolean(currentValue);
    setTogglingOfficialId(id);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'toggle_official', id, is_official: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(next ? `"${name}" is now a Verified Circle.` : `"${name}" verification removed.`);
        await fetchData();
      } else {
        showToast(data.message || 'Failed to update verification status.');
      }
    } catch {
      showToast('Network error while updating verification status.');
    } finally {
      setTogglingOfficialId(null);
    }
  };

  const deleteCommunity = async (id, name) => {
    const token = localStorage.getItem('accessToken');
    const res = await fetch(getApiUrl('/api/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'delete-community', id }),
    });
    if (res.ok) { showToast('Circle deleted.'); fetchData(); setSelectedCircle(null); }
    else showToast('Failed to delete.');
  };

  const deleteAnnouncement = async (id) => {
    if (!confirm('Delete this post?')) return;
    const token = localStorage.getItem('accessToken');
    const res = await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'delete_announcement', id }),
    });
    if (res.ok) { showToast('Post deleted.'); fetchData(); }
    else showToast('Failed to delete.');
  };

  const togglePin = async (id, pinned) => {
    const token = localStorage.getItem('accessToken');
    await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'toggle_pin', id, pinned }),
    });
    fetchData();
  };

  const deleteMessage = async (id) => {
    if (!confirm('Delete this message?')) return;
    const token = localStorage.getItem('accessToken');
    const res = await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'delete_message', id }),
    });
    if (res.ok) setGlobalMessages(prev => prev.filter(m => m.id !== id));
  };

  const issueWarning = async (userId, userName, reason) => {
    const token = localStorage.getItem('accessToken');
    try {
      const res = await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'issue_warning', user_id: userId, admin_id: admin?.id, reason }),
      });
      const result = await res.json();
      if (result.alreadyBanned) { showToast(`${userName} is already banned.`); return result; }
      if (result.autoBanned) { showToast(`${userName} has been permanently banned.`); fetchData(); return result; }
      if (result.willSuspend) { showToast(`${userName} suspended for 7 days (${result.newWarnings}/3 warnings, -${result.pointsDeducted ?? 1} TP).`); }
      else { showToast(`Warning ${result.newWarnings}/3 issued to ${userName} (-${result.pointsDeducted ?? 1} TP, ${result.newPoints} TP left).`); }
      fetchData();
      return result;
    } catch { showToast('Failed to issue warning.'); return null; }
  };

  const banUser = async (userId, userName) => {
    if (!confirm(`Ban ${userName}? They will lose access to the platform.`)) return;
    const reason = prompt('Reason for ban:');
    if (!reason) return;
    const token = localStorage.getItem('accessToken');
    try {
      await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'ban_user', user_id: userId, admin_id: admin?.id, reason }),
      });
      showToast(`${userName} has been banned.`);
      fetchData();
    } catch { showToast('Failed to ban user.'); }
  };

  const unbanUser = async (userId, userName) => {
    if (!confirm(`Unban ${userName}?`)) return;
    const token = localStorage.getItem('accessToken');
    try {
      await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'unban_user', user_id: userId }),
      });
      showToast(`${userName} has been unbanned.`);
      fetchData();
    } catch { showToast('Failed to unban user.'); }
  };

  const deleteUser = async (userId, userName) => {
    // Delete via server (needs service role)
    const token = localStorage.getItem('accessToken');
    try {
      const res = await fetch(getApiUrl(`/api/delete`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'delete-user', id: userId }),
      });
      if (res.ok) {
        showToast(`${userName} deleted.`);
        setSelectedUser(null);
        fetchData();
      } else {
        const d = await res.json().catch(() => ({}));
        console.error('[DELETE USER] failed:', d);
        showToast(d.error || d.message || 'Failed to delete user.');
      }
    } catch {
      showToast('Network error. Failed to delete user.');
    }
  };

  const flagForDeletion = async (type, id, reason, leaderId) => {
    const token = localStorage.getItem('accessToken');
    const action = type === 'user' ? 'flag-deletion-user' : 'flag-deletion-circle';
    const body = type === 'user'
      ? { action, id, reason, adminId: admin?.id }
      : { action, id, reason, leaderId, adminId: admin?.id };
    try {
      const res = await fetch(getApiUrl('/api/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const d = await res.json();
        const dl = new Date(d.deadline).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        showToast(`Flagged for deletion. Deadline: ${dl}`);
        fetchData();
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'Failed to flag for deletion.');
      }
    } catch { showToast('Network error.'); }
  };

  const dismissDeletion = async (type, id, leaderId) => {
    const token = localStorage.getItem('accessToken');
    const action = type === 'user' ? 'dismiss-deletion-user' : 'dismiss-deletion-circle';
    const body = type === 'user' ? { action, id } : { action, id, leaderId };
    try {
      const res = await fetch(getApiUrl('/api/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      if (res.ok) { showToast('Deletion flag dismissed.'); fetchData(); }
      else showToast('Failed to dismiss.');
    } catch { showToast('Network error.'); }
  };

  const forceVerifyEmail = async (userId, userName) => {
    if (!confirm(`Force verify email for ${userName}?`)) return;
    const res = await fetch(getApiUrl(`/api/verify-student/${userId}`), { method: 'POST' });
    if (!res.ok) { showToast('Failed to verify.'); return; }
    showToast(`${userName} verified.`);
    if (selectedUser?.id === userId) setSelectedUser(prev => ({ ...prev, is_verified: true }));
    setStudents(prev => prev.map(s => s.id === userId ? { ...s, is_verified: true } : s));
  };

  const resolveReport = async (reportId, status, note) => {
    const token = localStorage.getItem('accessToken');
    await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'resolve_report', id: reportId, status, note, admin_id: admin?.id }),
    });
    showToast('Report updated.');
    fetchData();
  };

  const deleteContent = async (type, contentId, reportId) => {
    const token = localStorage.getItem('accessToken');
    // Optimistically remove from UI immediately — no waiting for full reload
    if (reportId) setReports(prev => prev.filter(r => r.id !== reportId));
    const res = await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        action: 'delete_content',
        id: contentId,
        content_type: type,
        report_id: reportId,
      }),
    });
    if (res.ok) {
      if (type === 'message') {
        setAllMessages(prev => prev.filter(m => m.id !== contentId));
        setGlobalMessages(prev => prev.filter(m => m.id !== contentId));
      } else if (type === 'announcement') {
        setAllCircleAnnouncements(prev => prev.filter(a => a.id !== contentId));
        setAnnouncements(prev => prev.filter(a => a.id !== contentId));
      }
      showToast('Content removed.');
    } else {
      const err = await res.json().catch(() => ({}));
      console.error('[DELETE CONTENT]', res.status, err);
      showToast('Failed: ' + (err.message || res.status));
      fetchData(); // restore
    }
  };

  const rankLabel = (level) => ['Member', 'Moderator', 'Co-Leader', 'Leader'][level ?? 0] || 'Member';
  const rankColor = (level) => {
    if (level >= 3) return 'var(--cyber-yellow)';
    if (level >= 2) return 'var(--cyber-cyan)';
    if (level >= 1) return 'var(--green)';
    return 'var(--text-muted)';
  };

  const pending  = students.filter(s => !s.is_verified);
  const verified = students.filter(s => s.is_verified);
  const filtered = students.filter(s =>
    s.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    s.student_id?.toLowerCase().includes(search.toLowerCase())
  );

  // ── Analytics computed values ─────────────────────────────────────────────
  const { start: rangeStart, end: rangeEnd } = useCustom && customStart && customEnd
    ? { start: new Date(customStart + 'T00:00:00'), end: new Date(customEnd + 'T23:59:59') }
    : getPresetRange(preset);

  const newUsers      = countInRange(students,     'created_at',   rangeStart, rangeEnd);
  const newCircles    = countInRange(communities,  'created_at',   rangeStart, rangeEnd);
  const newMembers    = countInRange(memberships,  'created_at',   rangeStart, rangeEnd);
  const newMessages   = countInRange(globalMessages, 'created_at', rangeStart, rangeEnd);
  const newAuditions  = countInRange(auditions,    'submitted_at', rangeStart, rangeEnd);
  const newPosts      = countInRange(announcements,'created_at',   rangeStart, rangeEnd);

  // Build bar chart data — split range into buckets
  function buildChartData(items, dateField) {
    const diffDays = Math.round((rangeEnd - rangeStart) / (1000 * 60 * 60 * 24));
    const buckets = [];

    if (diffDays <= 1) {
      // hourly buckets for "today"
      for (let h = 0; h < 24; h += 3) {
        const s = new Date(rangeStart); s.setHours(h, 0, 0, 0);
        const e = new Date(rangeStart); e.setHours(h + 2, 59, 59, 999);
        buckets.push({ label: `${String(h).padStart(2,'0')}h`, start: s, end: e });
      }
    } else if (diffDays <= 7) {
      // daily buckets
      for (let d = 0; d <= diffDays; d++) {
        const s = new Date(rangeStart); s.setDate(rangeStart.getDate() + d); s.setHours(0,0,0,0);
        const e = new Date(s); e.setHours(23,59,59,999);
        buckets.push({ label: s.toLocaleDateString('en-US',{weekday:'short'}), start: s, end: e });
      }
    } else if (diffDays <= 31) {
      // every 3 days
      for (let d = 0; d <= diffDays; d += 3) {
        const s = new Date(rangeStart); s.setDate(rangeStart.getDate() + d); s.setHours(0,0,0,0);
        const e = new Date(s); e.setDate(s.getDate() + 2); e.setHours(23,59,59,999);
        buckets.push({ label: `${s.getMonth()+1}/${s.getDate()}`, start: s, end: e });
      }
    } else {
      // monthly buckets
      const cursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
      while (cursor <= rangeEnd) {
        const s = new Date(cursor);
        const e = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59);
        buckets.push({ label: s.toLocaleDateString('en-US',{month:'short'}), start: s, end: e });
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }

    return buckets.map(b => ({
      label: b.label,
      value: countInRange(items, dateField, b.start, b.end),
    }));
  }

  const userChartData    = buildChartData(students,      'created_at');
  const circleChartData  = buildChartData(communities,   'created_at');
  const memberChartData  = buildChartData(memberships,   'created_at');
  const messageChartData = buildChartData(globalMessages,'created_at');

  const rangeLabel = useCustom && customStart && customEnd
    ? `${customStart} → ${customEnd}`
    : { today: 'Today', week: 'This Week', month: 'This Month', year: 'This Year' }[preset];

  const auditionStatusLabel = (status, phase2Result) => {
    if (status === 'phase2') return phase2Result ? (phase2Result === 'accepted' ? 'Accepted (P2)' : 'Rejected (P2)') : 'Phase 2';
    return { pending: 'Under Review', accepted: 'Accepted', rejected: 'Rejected' }[status] || status;
  };
  const auditionStatusColor = (status, phase2Result) => {
    if (status === 'accepted' || phase2Result === 'accepted') return 'var(--green)';
    if (status === 'rejected' || phase2Result === 'rejected') return 'var(--red)';
    if (status === 'phase2') return 'var(--cyber-yellow)';
    return 'var(--text-muted)';
  };

  return (
    <div className="adm-layout">

      {/* ── ADMIN RESPONSIBILITY AGREEMENT ── shown on first login OR when viewing again ── */}
      {(!adminTermsAccepted || showAdminAgreement) && (
        <div className="modal-overlay" style={{ zIndex: 9999, background: 'rgba(0,0,0,0.92)' }}>
          <div className="auth-card fade-in" style={{ maxWidth: 520, maxHeight: '90vh', overflowY: 'auto', textAlign: 'left' }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <i className="fa-solid fa-shield-halved" style={{ fontSize: 36, color: 'var(--cyber-cyan)', marginBottom: 12, display: 'block' }}></i>
              <h2 style={{ color: 'var(--cyber-cyan)', letterSpacing: 2, marginBottom: 6 }}>ADMIN RESPONSIBILITY AGREEMENT</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: 11, letterSpacing: 1 }}>
                {showAdminAgreement ? 'Your accepted agreement — for reference' : 'Read and accept before accessing the admin panel'}
              </p>
            </div>

            <div style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 8, padding: 16, marginBottom: 20, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.8 }}>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>1. Confidentiality</p>
              <p style={{ marginBottom: 12 }}>As an admin, you have access to sensitive information including student ID photos, personal details, support tickets, and moderation records. You agree to keep all such information strictly confidential and not share, distribute, or use it outside of your administrative duties on NEXO Connect.</p>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>2. Impartiality</p>
              <p style={{ marginBottom: 12 }}>All moderation actions — warnings, suspensions, bans, circle approvals or rejections, and account deletions — must be based solely on actual violations of platform policies. You must not use admin powers to favor, target, or retaliate against any student based on personal relationships, bias, or outside influence.</p>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>3. Responsible Use of Deletion Powers</p>
              <p style={{ marginBottom: 12 }}>The platform's deletion warning system exists to protect students from unfair removal. You are required to use it properly — issuing a warning with a valid reason and allowing the 7-day appeal period before confirming any permanent deletion. Bypassing this process without just cause is a violation of this agreement.</p>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>4. Credential Security</p>
              <p style={{ marginBottom: 12 }}>Your admin credentials must not be shared with anyone. You are solely responsible for all actions performed under your admin account. If you suspect your account has been compromised, report it immediately to CTU Daanbantayan administration.</p>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>5. Action Accountability</p>
              <p style={{ marginBottom: 12 }}>All admin actions are logged and may be reviewed by CTU Daanbantayan administration at any time. You acknowledge that misuse of admin privileges — including unauthorized data access, abuse of moderation tools, or any action that harms students — is subject to disciplinary action under CTU's student or staff conduct policies.</p>

              <p style={{ marginBottom: 10, color: 'var(--cyber-cyan)', fontWeight: 700 }}>6. Scope of Authority</p>
              <p>Your admin role is scoped to NEXO Connect — the campus social platform of CTU Daanbantayan. This agreement does not grant you any authority outside of the platform. You are acting as a trusted representative of the campus community and are expected to uphold the trust placed in you.</p>

            </div>

            {!showAdminAgreement ? (
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="cyber-btn" style={{ flex: 1 }} onClick={() => {
                localStorage.setItem('nexo-admin-terms-accepted', 'true');
                setAdminTermsAccepted(true);
              }}>
                <i className="fa-solid fa-check" style={{ marginRight: 6 }}></i>I ACCEPT & UNDERSTAND
              </button>
              <button className="cyber-btn secondary" style={{ flex: 1 }} onClick={() => {
                adminLeavingRef.current = true;
                localStorage.removeItem('currentUser');
                localStorage.removeItem('accessToken');
                localStorage.removeItem('refreshToken');
                navigate('/', { replace: true });
              }}>
                <i className="fa-solid fa-xmark" style={{ marginRight: 6 }}></i>DECLINE
              </button>
            </div>
          ) : (
            <button className="cyber-btn" style={{ width: '100%' }} onClick={() => setShowAdminAgreement(false)}>
              <i className="fa-solid fa-xmark" style={{ marginRight: 6 }}></i>Close
            </button>
          )}
          </div>
        </div>
      )}
      {/* SIDEBAR */}
      <div className="adm-sidebar">
        <div className="adm-brand">
          <img src="/logoo.png" alt="NEXO" style={{ width: 32, height: 32, borderRadius: 8, marginRight: 10, filter: 'drop-shadow(0 0 6px rgba(0,240,255,0.5))' }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: 2 }}>NEXO</div>
            <div style={{ fontSize: 9, color: 'var(--cyber-cyan)', letterSpacing: 2 }}>ADMIN PANEL</div>
          </div>
        </div>

        <div className="adm-sidebar-label">NAVIGATION</div>
        {SECTIONS.map(s => (
          <div key={s.key} className={`adm-nav-item ${section === s.key ? 'active' : ''}`}
            onClick={() => adminNavTo(s.key)}>
            <i className={s.icon}></i>
            <span>{s.label}</span>
            {s.key === 'circle_requests' && circleRequests.filter(r => r.status === 'pending').length > 0 && (
              <span className="adm-badge">{circleRequests.filter(r => r.status === 'pending').length}</span>
            )}
            {s.key === 'verification' && pending.length > 0 && (
              <span className="adm-badge">{pending.length}</span>
            )}
            {s.key === 'reports' && reports.filter(r => r.reason !== AUTO_MOD_REASON && r.status === 'pending').length > 0 && (
              <span className="adm-badge">{reports.filter(r => r.reason !== AUTO_MOD_REASON && r.status === 'pending').length}</span>
            )}
            {s.key === 'communities' && communities.filter(c => c.status === 'pending').length > 0 && (
              <span className="adm-badge">{communities.filter(c => c.status === 'pending').length}</span>
            )}
            {s.key === 'moderation' && reports.filter(r => r.reason === AUTO_MOD_REASON && r.status === 'pending').length > 0 && (
              <span className="adm-badge" style={{ background: 'var(--orange)' }}>{reports.filter(r => r.reason === AUTO_MOD_REASON && r.status === 'pending').length}</span>
            )}
            {s.key === 'pending_deletions' && (() => {
              const flaggedUsers = students.filter(st => st.deletion_pending).length;
              const flaggedCircles = communities.filter(c => c.deletion_pending).length;
              const total = flaggedUsers + flaggedCircles;
              return total > 0 ? <span className="adm-badge" style={{ background: '#a855f7' }}>{total}</span> : null;
            })()}
            {s.key === 'appeals' && pendingAppealsCount > 0 && (
              <span className="adm-badge" style={{ background: 'var(--cyber-cyan)', color: '#000' }}>{pendingAppealsCount}</span>
            )}
          </div>
        ))}

        <div style={{ marginTop: 'auto' }}>
          <div className="adm-sidebar-label">ACCOUNT</div>
          <div style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'rgba(0,240,255,0.15)', border: '1px solid rgba(0,240,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <img src="/logoo.png" alt="NEXO" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{admin?.full_name}</div>
              <div style={{ fontSize: 10, color: 'var(--cyber-cyan)', letterSpacing: 1 }}>ADMIN</div>
            </div>
          </div>
          <div className="adm-nav-item" onClick={() => setShowAdminAgreement(true)} style={{ opacity: 0.6, fontSize: 11 }}>
            <i className="fa-solid fa-file-shield"></i>
            <span>View Agreement</span>
          </div>
          <div className="adm-nav-item" onClick={() => setShowLogoutConfirm(true)}>
            <i className="fa-solid fa-arrow-right-from-bracket"></i>
            <span>Logout</span>
          </div>
        </div>
      </div>

      {/* MAIN */}
      <div className="adm-main">
        <div className="adm-topbar">
          <div>
            <h1 className="adm-page-title">
              {selectedCircle ? `${selectedCircle.name} — Members` : SECTIONS.find(s => s.key === section)?.label}
            </h1>
            <p className="adm-page-sub">NEXO Connect — Admin Control Panel</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {selectedCircle && (
              <button className="adm-refresh-btn" onClick={() => setSelectedCircle(null)}>
                <i className="fa-solid fa-arrow-left"></i> Back
              </button>
            )}
            <button className="adm-refresh-btn" onClick={() => { fetchData(); loadCampusEvents(); fetchCircleRequests(); }}>
              <i className="fa-solid fa-rotate-right"></i> Refresh
            </button>
          </div>
        </div>

        {/* STAT CARDS */}
        <div className="adm-stats-row">
          <StatCard label="Total Users"    value={students.length}    color="var(--cyber-cyan)"  icon="fa-solid fa-users" />
          <StatCard label="Verified"       value={verified.length}    color="var(--green)"        icon="fa-solid fa-circle-check" />
          <StatCard label="Pending"        value={pending.length}     color="var(--orange)"       icon="fa-solid fa-clock" />
          <StatCard label="Circles"        value={communities.length} color="var(--cyber-yellow)" icon="fa-solid fa-network-wired" />
        </div>

        {/* ── PENDING DELETIONS ── */}
        {section === 'pending_deletions' && (() => {
          const flaggedUsers = students.filter(s => s.deletion_pending);
          const flaggedCircles = communities.filter(c => c.deletion_pending);
          const daysLeft = (deadline) => {
            if (!deadline) return '?';
            const d = Math.ceil((new Date(deadline) - new Date()) / (1000 * 60 * 60 * 24));
            return d <= 0 ? 'Expired' : `${d}d left`;
          };
          return (
            <div>
              <div style={{ marginBottom: 16, padding: '12px 16px', background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: 10, fontSize: 13, color: '#a855f7' }}>
                <i className="fa-solid fa-circle-info" style={{ marginRight: 8 }}></i>
                These accounts and circles have been flagged for deletion. Users have 7 days to appeal via Support Ticket. After the deadline, you can confirm permanent deletion.
              </div>

              {/* Flagged Users */}
              <div className="adm-card" style={{ marginBottom: 16 }}>
                <div className="adm-card-head">
                  <span><i className="fa-solid fa-user" style={{ marginRight: 8 }}></i>Flagged Accounts</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{flaggedUsers.length} pending</span>
                </div>
                {flaggedUsers.length === 0
                  ? <div className="adm-empty">No accounts flagged for deletion.</div>
                  : (
                    <table className="adm-table">
                      <thead><tr><th>Name</th><th>CTU ID</th><th>Reason</th><th>Flagged</th><th>Deadline</th><th>Actions</th></tr></thead>
                      <tbody>
                        {flaggedUsers.map(s => (
                          <tr key={s.id}>
                            <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.full_name}</td>
                            <td><span className="adm-mono">{s.student_id}</span></td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{s.deletion_reason}</td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{new Date(s.deletion_flagged_at).toLocaleDateString()}</td>
                            <td>
                              <span style={{ fontSize: 11, fontWeight: 700, color: daysLeft(s.deletion_deadline) === 'Expired' ? 'var(--red)' : 'var(--cyber-yellow)' }}>
                                {daysLeft(s.deletion_deadline)}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button className="adm-btn reject" style={{ fontSize: 11 }} onClick={() => deleteUser(s.id, s.full_name)}>
                                  <i className="fa-solid fa-trash"></i> Confirm Delete
                                </button>
                                <button className="adm-btn approve" style={{ fontSize: 11 }} onClick={() => dismissDeletion('user', s.id)}>
                                  <i className="fa-solid fa-rotate-left"></i> Dismiss
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
              </div>

              {/* Flagged Circles */}
              <div className="adm-card">
                <div className="adm-card-head">
                  <span><i className="fa-solid fa-circle-nodes" style={{ marginRight: 8 }}></i>Flagged Circles</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{flaggedCircles.length} pending</span>
                </div>
                {flaggedCircles.length === 0
                  ? <div className="adm-empty">No circles flagged for deletion.</div>
                  : (
                    <table className="adm-table">
                      <thead><tr><th>Circle</th><th>Category</th><th>Reason</th><th>Flagged</th><th>Deadline</th><th>Actions</th></tr></thead>
                      <tbody>
                        {flaggedCircles.map(c => (
                          <tr key={c.id}>
                            <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{c.name}</td>
                            <td><span className="adm-tag">{c.category}</span></td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{c.deletion_reason}</td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{new Date(c.deletion_flagged_at).toLocaleDateString()}</td>
                            <td>
                              <span style={{ fontSize: 11, fontWeight: 700, color: daysLeft(c.deletion_deadline) === 'Expired' ? 'var(--red)' : 'var(--cyber-yellow)' }}>
                                {daysLeft(c.deletion_deadline)}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button className="adm-btn reject" style={{ fontSize: 11 }} onClick={() => deleteCommunity(c.id, c.name)}>
                                  <i className="fa-solid fa-trash"></i> Confirm Delete
                                </button>
                                <button className="adm-btn approve" style={{ fontSize: 11 }} onClick={() => dismissDeletion('circle', c.id, c.creator_id)}>
                                  <i className="fa-solid fa-rotate-left"></i> Dismiss
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
              </div>
            </div>
          );
        })()}

        {/* ── ANALYTICS ── */}
        {/* Circle Requests */}
        {section === 'circle_requests' && (
          <div>
            <div style={{ marginBottom: 16, fontSize: 13, color: 'var(--text-muted)' }}>
              {circleRequests.filter(r => r.status === 'pending').length} pending &bull; {circleRequests.length} total
            </div>
            {circleRequests.length === 0 ? (
              <div className="adm-empty">No circle requests yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {circleRequests.map(req => (
                  <div key={req.id} className="adm-card" style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(0,240,255,0.1)', border: '1px solid rgba(0,240,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: 'var(--cyber-cyan)', flexShrink: 0, overflow: 'hidden' }}>
                      {req.logo_url
                        ? <img src={req.logo_url} alt={req.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <i className={req.icon}></i>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>{req.name}</span>
                        <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, border: '1px solid', ...(
                          req.status === 'pending'  ? { color: 'var(--cyber-yellow)', borderColor: 'rgba(252,238,10,0.3)',  background: 'rgba(252,238,10,0.08)' } :
                          req.status === 'approved' ? { color: 'var(--green)',        borderColor: 'rgba(62,207,142,0.3)', background: 'rgba(62,207,142,0.08)' } :
                                                      { color: 'var(--red)',          borderColor: 'rgba(247,95,95,0.3)',  background: 'rgba(247,95,95,0.08)' }
                        )}}>
                          {req.status.toUpperCase()}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'capitalize' }}>{req.category}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0' }}>{req.description || 'No description'}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        By <strong style={{ color: 'var(--text-primary)' }}>{req.accounts?.full_name || req.creator?.full_name || 'Unknown'}</strong>
                        {(req.accounts?.ctu_id || req.creator?.ctu_id) && ` (${req.accounts?.ctu_id || req.creator?.ctu_id})`}
                        {'  —  '}{new Date(req.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                      </div>
                      {req.status === 'rejected' && req.admin_note && (
                        <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>Reason: {req.admin_note}</div>
                      )}
                    </div>
                    {req.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                        <button
                          disabled={processingRequestId === req.id}
                          onClick={() => approveCircleRequest(req)}
                          style={{ background: 'rgba(62,207,142,0.1)', color: 'var(--green)', border: '1px solid rgba(62,207,142,0.3)', borderRadius: 8, padding: '6px 14px', cursor: processingRequestId === req.id ? 'wait' : 'pointer', opacity: processingRequestId === req.id ? 0.6 : 1, fontSize: 12, fontWeight: 700, fontFamily: 'inherit' }}>
                          {processingRequestId === req.id
                            ? <><i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 4 }}></i>Approving...</>
                            : <><i className="fa-solid fa-check" style={{ marginRight: 4 }}></i>Approve</>}
                        </button>
                        <button
                          disabled={processingRequestId === req.id}
                          onClick={() => {
                            const note = prompt('Reason for rejecting (optional):');
                            if (note !== null) rejectCircleRequest(req, note);
                          }}
                          style={{ background: 'rgba(247,95,95,0.1)', color: 'var(--red)', border: '1px solid rgba(247,95,95,0.3)', borderRadius: 8, padding: '6px 14px', cursor: processingRequestId === req.id ? 'not-allowed' : 'pointer', opacity: processingRequestId === req.id ? 0.5 : 1, fontSize: 12, fontWeight: 700, fontFamily: 'inherit' }}>
                          <i className="fa-solid fa-xmark" style={{ marginRight: 4 }}></i>Reject
                        </button>
                      </div>
                    )}
                    {req.status === 'rejected' && (
                      <button onClick={() => deleteCircleRequest(req.id)}
                        title="Delete this record"
                        style={{ background: 'transparent', color: 'var(--text-muted)', border: '1px solid #333', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', fontSize: 12, fontFamily: 'inherit', flexShrink: 0, transition: '0.15s' }}
                        onMouseEnter={e => { e.currentTarget.style.color = 'var(--red)'; e.currentTarget.style.borderColor = 'var(--red)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = '#333'; }}>
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {section === 'analytics' && (
          <div>
            {/* Date range controls */}
            <div className="analytics-controls">
              <div className="analytics-presets">
                {[
                  { key: 'today', label: 'Today' }, 
                  { key: 'week',  label: 'This Week' },
                  { key: 'month', label: 'This Month' },
                  { key: 'year',  label: 'This Year' },
                ].map(p => (
                  <button key={p.key}
                    className={`analytics-preset-btn ${!useCustom && preset === p.key ? 'active' : ''}`}
                    onClick={() => { setPreset(p.key); setUseCustom(false); }}>
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="analytics-custom">
                <span style={{ fontSize: 11, color: 'var(--text-muted)', marginRight: 8 }}>CUSTOM</span>
                <input type="date" className="analytics-date-input"
                  value={customStart}
                  max={customEnd || toDateInput(new Date())}
                  onChange={e => { setCustomStart(e.target.value); setUseCustom(true); }} />
                <span style={{ color: 'var(--text-muted)', margin: '0 6px' }}>→</span>
                <input type="date" className="analytics-date-input"
                  value={customEnd}
                  min={customStart}
                  max={toDateInput(new Date())}
                  onChange={e => { setCustomEnd(e.target.value); setUseCustom(true); }} />
              </div>
            </div>

            <div className="analytics-range-label">
              <i className="fa-solid fa-calendar-days" style={{ marginRight: 6 }}></i>
              Showing activity for: <strong style={{ color: 'var(--cyber-cyan)' }}>{rangeLabel}</strong>
            </div>

            {/* Summary stat cards */}
            <div className="analytics-stats-grid">
              <AnalyticsStatCard label="New Users"       value={newUsers}     sub={`of ${students.length} total`}     color="var(--cyber-cyan)"  icon="fa-solid fa-user-plus" />
              <AnalyticsStatCard label="New Circles"     value={newCircles}   sub={`of ${communities.length} total`}  color="var(--cyber-yellow)" icon="fa-solid fa-circle-nodes" />
              <AnalyticsStatCard label="New Memberships" value={newMembers}   sub="circle joins"                      color="var(--green)"        icon="fa-solid fa-user-group" />
              <AnalyticsStatCard label="Messages Sent"   value={newMessages}  sub="global feed"                       color="var(--purple, #a855f7)" icon="fa-solid fa-message" />
              <AnalyticsStatCard label="Auditions Filed" value={newAuditions} sub="applications"                      color="var(--orange)"       icon="fa-solid fa-microphone" />
              <AnalyticsStatCard label="Posts Published" value={newPosts}     sub="campus feed"                       color="var(--red, #ef4444)" icon="fa-solid fa-bullhorn" />
            </div>

            {/* Charts */}
            <div className="analytics-charts-grid">
              <div className="adm-card">
                <div className="adm-card-head">
                  <span>User Registrations</span>
                  <span style={{ fontSize: 11, color: 'var(--cyber-cyan)' }}>{newUsers} in range</span>
                </div>
                <div style={{ padding: '20px 24px' }}>
                  {loading ? <div className="adm-empty">Loading...</div>
                  : <MiniBarChart data={userChartData} color="var(--cyber-cyan)" />}
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head">
                  <span>Circle Creations</span>
                  <span style={{ fontSize: 11, color: 'var(--cyber-yellow)' }}>{newCircles} in range</span>
                </div>
                <div style={{ padding: '20px 24px' }}>
                  {loading ? <div className="adm-empty">Loading...</div>
                  : <MiniBarChart data={circleChartData} color="var(--cyber-yellow)" />}
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head">
                  <span>Circle Memberships</span>
                  <span style={{ fontSize: 11, color: 'var(--green)' }}>{newMembers} in range</span>
                </div>
                <div style={{ padding: '20px 24px' }}>
                  {loading ? <div className="adm-empty">Loading...</div>
                  : <MiniBarChart data={memberChartData} color="var(--green)" />}
                </div>
              </div>

              <div className="adm-card">
                <div className="adm-card-head">
                  <span>Global Messages</span>
                  <span style={{ fontSize: 11, color: '#a855f7' }}>{newMessages} in range</span>
                </div>
                <div style={{ padding: '20px 24px' }}>
                  {loading ? <div className="adm-empty">Loading...</div>
                  : <MiniBarChart data={messageChartData} color="#a855f7" />}
                </div>
              </div>
            </div>

            {/* Most active circles in range */}
            <div className="adm-card" style={{ marginTop: 20 }}>
              <div className="adm-card-head">
                <span>Most Active Circles</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>by new memberships in range</span>
              </div>
              {loading ? <div className="adm-empty">Loading...</div> : (() => {
                const counts = {};
                memberships
                  .filter(m => { const d = new Date(m.created_at); return d >= rangeStart && d <= rangeEnd; })
                  .forEach(m => { counts[m.community_id] = (counts[m.community_id] || 0) + 1; });
                const ranked = communities
                  .map(c => ({ ...c, joinCount: counts[c.id] || 0 }))
                  .filter(c => c.joinCount > 0)
                  .sort((a, b) => b.joinCount - a.joinCount)
                  .slice(0, 10);
                return ranked.length === 0
                  ? <div className="adm-empty">No circle activity in this period.</div>
                  : (
                    <table className="adm-table">
                      <thead><tr><th>#</th><th>Circle</th><th>Category</th><th>New Members</th><th>Total Members</th></tr></thead>
                      <tbody>
                        {ranked.map((c, i) => {
                          const total = memberships.filter(m => m.community_id === c.id).length;
                          return (
                            <tr key={c.id}>
                              <td style={{ color: 'var(--text-muted)', fontWeight: 700 }}>#{i + 1}</td>
                              <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{c.name}</td>
                              <td><span className="adm-tag">{c.category}</span></td>
                              <td>
                                <span style={{ color: 'var(--green)', fontWeight: 700 }}>+{c.joinCount}</span>
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>{total}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  );
              })()}
            </div>
          </div>
        )}

        {/* ── VERIFICATION QUEUE ── */}
        {section === 'verification' && (
          <div className="adm-card">
            <div className="adm-card-head">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span>Pending Enrollments</span>
                <SectionInfoPanel sectionKey="verification" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{pending.length} awaiting review</span>
            </div>
            {loading ? <div className="adm-empty">Loading...</div>
            : pending.length === 0 ? (
              <div className="adm-empty">
                <i className="fa-solid fa-circle-check" style={{ fontSize: 32, color: 'var(--green)', marginBottom: 12, display: 'block' }}></i>
                All caught up — no pending verifications.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
              <table className="adm-table">
                <thead><tr><th>CTU ID</th><th>Full Name</th><th>Type</th><th>School ID &amp; Selfie</th><th>Scanner</th><th>Registered</th><th>Actions</th></tr></thead>
                <tbody>
                  {pending.map(s => (
                    <tr key={s.id}>
                      <td><span className="adm-mono">{s.student_id}</span></td>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{s.full_name}</td>
                      <td><span className="adm-tag">{s.user_type}</span></td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {s.id_photo_url ? (
                            <a href={s.id_photo_url} target="_blank" rel="noreferrer" title="School ID Photo">
                              <img
                                src={s.id_photo_url}
                                alt="School ID"
                                style={{ width: 80, height: 50, objectFit: 'cover', borderRadius: 6, border: `1px solid ${s.id_verified ? 'rgba(62,207,142,0.4)' : 'rgba(247,169,79,0.4)'}`, cursor: 'pointer' }}
                              />
                            </a>
                          ) : (
                            <span style={{ fontSize: 11, color: 'var(--red)' }}>
                              <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 4 }} />
                              No ID
                            </span>
                          )}
                          {s.selfie_url && (
                            <a href={s.selfie_url} target="_blank" rel="noreferrer" title="Live Selfie">
                              <img
                                src={s.selfie_url}
                                alt="Live Selfie"
                                style={{ width: 50, height: 50, objectFit: 'cover', borderRadius: 6, border: '1px solid rgba(0,240,255,0.4)', cursor: 'pointer' }}
                              />
                            </a>
                          )}
                        </div>
                      </td>
                      <td>
                        {!s.id_photo_url ? (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            <i className="fa-solid fa-minus"></i>
                          </span>
                        ) : s.id_verified ? (
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 5 }}>
                            <i className="fa-solid fa-circle-check"></i> Passed
                          </span>
                        ) : (
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--orange)', display: 'flex', alignItems: 'center', gap: 5 }}>
                            <i className="fa-solid fa-triangle-exclamation"></i> Manual
                          </span>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{new Date(s.created_at).toLocaleDateString()}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button className="adm-btn approve" onClick={() => approveStudent(s.id, s.full_name)}>
                            <i className="fa-solid fa-check"></i> Approve
                          </button>
                          <button className="adm-btn reject" onClick={() => rejectStudent(s.id, s.full_name)}>
                            <i className="fa-solid fa-xmark"></i> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        )}

        {/* ── ALL USERS ── */}
        {section === 'users' && !selectedUser && (
          <div className="adm-card">
            <div className="adm-card-head">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span>All Registered Users</span>
                <SectionInfoPanel sectionKey="users" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
              </div>
              <input className="adm-search" placeholder="Search by name or ID..."
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {loading ? <div className="adm-empty">Loading...</div> : (
              <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
                <table className="adm-table">
                  <thead><tr><th>CTU ID</th><th>Full Name</th><th>Email</th><th>Type</th><th>Status</th><th>Trust</th><th>Joined</th><th>Actions</th></tr></thead>
                  <tbody>
                  {filtered.map(s => (
                    <tr key={s.id} style={{ cursor: 'pointer' }} onClick={async () => {
                      setSelectedUser(s);
                      // Fetch fresh photo from account_details on click
                      const { data: ad } = await supabase.from('account_details').select('id_photo_url, selfie_url, id_verified').eq('id', s.id).maybeSingle();
                      setSelectedUser(prev => ({ ...prev, id_photo_url: ad?.id_photo_url || null, selfie_url: ad?.selfie_url || null, id_verified: ad?.id_verified ?? false }));
                    }}>
                      <td><span className="adm-mono">{s.student_id}</span></td>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{s.full_name}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{s.email}</td>
                      <td><span className="adm-tag">{s.user_type}</span></td>
                      <td>
                        {s.is_banned
                          ? <span className="adm-status" style={{ background: 'rgba(247,95,95,0.1)', color: 'var(--red)', border: '1px solid var(--red)' }}>BANNED</span>
                          : s.suspended_until && new Date(s.suspended_until) > new Date()
                            ? <span className="adm-status" style={{ background: 'rgba(247,169,79,0.1)', color: 'var(--orange)', border: '1px solid var(--orange)' }}>SUSPENDED</span>
                            : <span className={`adm-status ${s.is_verified ? 'verified' : 'pending'}`}>{s.is_verified ? 'Verified' : 'Pending'}</span>
                        }
                      </td>
                      <td>
                        <span style={{ fontWeight: 700, color: (s.trust_points ?? 10) <= 3 ? 'var(--red)' : (s.trust_points ?? 10) <= 6 ? 'var(--orange)' : 'var(--green)' }}>
                          {s.trust_points ?? 10} TP
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{new Date(s.created_at).toLocaleDateString()}</td>
                      <td onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="adm-btn reject" style={{ fontSize: 10 }}
                            onClick={() => setShowFlagModal({ type: 'user', id: s.id, name: s.full_name })}>
                            <i className="fa-solid fa-triangle-exclamation"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        )}
        {section === 'users' && selectedUser && (
          <div>
            <button className="adm-btn" style={{ marginBottom: 16 }} onClick={() => setSelectedUser(null)}>
              <i className="fa-solid fa-arrow-left"></i> Back to Users
            </button>
            <div className="adm-card">
              <div className="adm-card-head">
                <span>User Profile</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  {!selectedUser.is_verified && (
                    <button className="adm-btn approve" onClick={() => forceVerifyEmail(selectedUser.id, selectedUser.full_name)}>
                      <i className="fa-solid fa-shield-check"></i> Force Verify Email
                    </button>
                  )}
                  <button className="adm-btn reject" onClick={() => setShowFlagModal({ type: 'user', id: selectedUser.id, name: selectedUser.full_name })}>
                    <i className="fa-solid fa-triangle-exclamation"></i> Flag for Deletion
                  </button>
                </div>
              </div>
              <div style={{ padding: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
                {/* Left: user info */}
                <div>
                  {[
                    { label: 'FULL NAME',  value: selectedUser.full_name },
                    { label: 'CTU ID',     value: selectedUser.student_id, mono: true },
                    { label: 'EMAIL',      value: selectedUser.email },
                    { label: 'USER TYPE',  value: selectedUser.user_type },
                    { label: 'STATUS',     value: selectedUser.is_banned ? 'Banned' : selectedUser.is_verified ? 'Verified' : 'Pending' },
                    { label: 'ID VERIFIED', value: selectedUser.id_verified ? 'Yes' : 'No' },
                    { label: 'JOINED',     value: new Date(selectedUser.created_at).toLocaleString() },
                    { label: 'TRUST POINTS', value: `${selectedUser.trust_points ?? 10} TP` },
                    { label: 'WARNINGS',   value: selectedUser.warning_count || 0 },
                  ].map(({ label, value, mono }) => (
                    <div key={label} style={{ display: 'flex', gap: 16, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <div style={{ width: 120, fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 1, flexShrink: 0 }}>{label}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: mono ? 'monospace' : 'inherit' }}>{value}</div>
                    </div>
                  ))}
                  <div style={{ marginTop: 20, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {!selectedUser.is_banned && selectedUser.is_verified && (
                      <button className="adm-btn" style={{ color: 'var(--orange)', borderColor: 'var(--orange)', background: 'rgba(247,169,79,0.08)' }}
                        onClick={async () => {
                          const r = prompt('Warning reason:');
                          if (!r) return;
                          const res = await issueWarning(selectedUser.id, selectedUser.full_name, r);
                          if (res && !res.alreadyBanned) {
                            setSelectedUser(prev => ({
                              ...prev,
                              warning_count: res.newWarnings ?? ((prev.warning_count || 0) + 1),
                              trust_points: res.newPoints ?? prev.trust_points,
                              ...(res.autoBanned ? { is_banned: true } : {}),
                            }));
                          }
                        }}>
                        <i className="fa-solid fa-triangle-exclamation"></i> Issue Warning
                      </button>
                    )}
                    {selectedUser.is_banned
                      ? <button className="adm-btn approve" onClick={() => { unbanUser(selectedUser.id, selectedUser.full_name); setSelectedUser(prev => ({ ...prev, is_banned: false })); }}>
                          <i className="fa-solid fa-unlock"></i> Unban
                        </button>
                      : selectedUser.is_verified && (
                        <button className="adm-btn reject" onClick={() => { banUser(selectedUser.id, selectedUser.full_name); setSelectedUser(prev => ({ ...prev, is_banned: true })); }}>
                          <i className="fa-solid fa-ban"></i> Ban User
                        </button>
                      )
                    }
                  </div>
                </div>
                {/* Right: ID photo & Live Selfie */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 1, marginBottom: 12 }}>SCHOOL ID PHOTO</div>
                    {selectedUser.id_photo_url ? (
                      <a href={selectedUser.id_photo_url} target="_blank" rel="noreferrer">
                        <img src={selectedUser.id_photo_url} alt="School ID"
                          style={{ width: '100%', maxWidth: 360, borderRadius: 10, border: '1px solid rgba(0,240,255,0.2)', cursor: 'zoom-in', objectFit: 'contain', background: '#000' }} />
                      </a>
                    ) : (
                      <div style={{ width: '100%', maxWidth: 360, height: 200, borderRadius: 10, border: '2px dashed rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                        <div style={{ textAlign: 'center' }}>
                          <i className="fa-solid fa-id-card" style={{ fontSize: 32, display: 'block', marginBottom: 8 }}></i>
                          No ID photo uploaded
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: 1, marginBottom: 12 }}>LIVE SELFIE</div>
                    {selectedUser.selfie_url ? (
                      <a href={selectedUser.selfie_url} target="_blank" rel="noreferrer">
                        <img src={selectedUser.selfie_url} alt="Live Selfie"
                          style={{ width: '100%', maxWidth: 240, borderRadius: 10, border: '1px solid rgba(0,240,255,0.2)', cursor: 'zoom-in', objectFit: 'contain', background: '#000' }} />
                      </a>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No live selfie uploaded</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── CIRCLES ── */}
        {section === 'communities' && !selectedCircle && (
          <div className="adm-card">
            <div className="adm-card-head">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span>All Circles</span>
                <SectionInfoPanel sectionKey="communities" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{communities.length} total</span>
            </div>
            {loading ? <div className="adm-empty">Loading...</div>
            : communities.length === 0 ? <div className="adm-empty">No circles found.</div>
            : (
              <table className="adm-table">
                <thead><tr><th>Name</th><th>Status</th><th>Verified</th><th>Created By</th><th>Actions</th></tr></thead>
                <tbody>
                  {communities.map(c => (
                    <tr key={c.id} style={{ opacity: c.status === 'pending' ? 0.7 : 1 }}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer' }}
                        onClick={() => viewCircleMembers(c)}>
                        <div>
                          {c.name}
                          <i className="fa-solid fa-arrow-up-right-from-square" style={{ marginLeft: 6, fontSize: 10, color: 'var(--cyber-cyan)' }}></i>
                        </div>
                        {c.category && <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-muted)', marginTop: 2 }}>{c.category}</div>}
                      </td>
                      <td>
                        {c.status === 'pending'
                          ? <span style={{ fontSize: 11, color: 'var(--orange)', border: '1px solid rgba(247,169,79,0.4)', padding: '2px 8px', borderRadius: 20, fontWeight: 700 }}><i className="fa-solid fa-hourglass-half" style={{ marginRight: 4 }}></i>Forming</span>
                          : <span style={{ fontSize: 11, color: 'var(--green)', border: '1px solid rgba(62,207,142,0.3)', padding: '2px 8px', borderRadius: 20, fontWeight: 700 }}><i className="fa-solid fa-circle-check" style={{ marginRight: 4 }}></i>Active</span>}
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(c.is_official)}
                            disabled={togglingOfficialId === c.id}
                            onClick={() => toggleOfficialCircle(c.id, c.is_official, c.name)}
                            title={c.is_official ? `Remove verified status from ${c.name}` : `Mark ${c.name} as Verified`}
                            style={{
                              position: 'relative',
                              width: 40,
                              height: 22,
                              borderRadius: 999,
                              padding: 0,
                              border: `1px solid ${c.is_official ? 'rgba(62,207,142,0.6)' : 'rgba(255,255,255,0.2)'}`,
                              background: c.is_official ? 'rgba(62,207,142,0.25)' : 'rgba(255,255,255,0.08)',
                              cursor: togglingOfficialId === c.id ? 'wait' : 'pointer',
                              opacity: togglingOfficialId === c.id ? 0.6 : 1,
                              transition: 'background 0.2s, border-color 0.2s',
                              flexShrink: 0,
                            }}>
                            <span style={{
                              position: 'absolute',
                              top: 2,
                              left: 2,
                              width: 16,
                              height: 16,
                              borderRadius: '50%',
                              background: c.is_official ? 'var(--green)' : '#8892a4',
                              transform: c.is_official ? 'translateX(18px)' : 'translateX(0)',
                              transition: 'transform 0.2s, background 0.2s',
                            }} />
                          </button>
                          <span style={{ fontSize: 11, fontWeight: 700, color: c.is_official ? 'var(--green)' : 'var(--text-muted)', minWidth: 24 }}>
                            {togglingOfficialId === c.id
                              ? <i className="fa-solid fa-spinner fa-spin"></i>
                              : c.is_official ? 'On' : 'Off'}
                          </span>
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{c.accounts?.full_name || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="adm-btn approve" onClick={() => viewCircleMembers(c)}>
                            <i className="fa-solid fa-users"></i> Members
                          </button>
                          <button className="adm-btn reject" onClick={() => setShowFlagModal({ type: 'circle', id: c.id, name: c.name, leaderId: c.creator_id })}>
                            <i className="fa-solid fa-triangle-exclamation"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── CIRCLE MEMBERS DETAIL ── */}
        {section === 'communities' && selectedCircle && (
          <div className="adm-card">
            <div className="adm-card-head">
              <span>Members of {selectedCircle.name}</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{circleMembers.length} members</span>
            </div>
            {loadingMembers ? <div className="adm-empty">Loading...</div>
            : circleMembers.length === 0 ? <div className="adm-empty">No members yet.</div>
            : (
              <table className="adm-table">
                <thead><tr><th>Full Name</th><th>Student ID</th><th>Rank</th><th>Status</th></tr></thead>
                <tbody>
                  {circleMembers.map(m => (
                    <tr key={m.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{m.accounts?.full_name || '—'}</td>
                      <td><span className="adm-mono">{m.accounts?.ctu_id || '—'}</span></td>
                      <td><span style={{ color: rankColor(m.rank_level), fontSize: 12, fontWeight: 700 }}>{rankLabel(m.rank_level)}</span></td>
                      <td><span className={`adm-status ${m.status === 'active' ? 'verified' : 'pending'}`}>{m.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── GLOBAL FEED MESSAGES ── */}
        {section === 'globalfeed' && (
          <div className="adm-card">
            <div className="adm-card-head">
              <span>Global Feed Messages</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Last 50 messages</span>
            </div>
            {loading ? <div className="adm-empty">Loading...</div>
            : globalMessages.length === 0 ? <div className="adm-empty">No messages yet.</div>
            : (
              <div style={{ overflowY: 'auto', maxHeight: '60vh' }}>
              <table className="adm-table">
                <thead><tr><th>Author</th><th>Message</th><th>Sent</th><th>Actions</th></tr></thead>
                <tbody>
                  {globalMessages.map(m => (
                    <tr key={m.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600, whiteSpace: 'nowrap' }}>{m.full_name}</td>
                      <td style={{ color: 'var(--text-muted)', maxWidth: 300 }}>{m.content}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12, whiteSpace: 'nowrap' }}>{new Date(m.created_at).toLocaleString()}</td>
                      <td>
                        <button className="adm-btn reject" onClick={() => deleteMessage(m.id)}>
                          <i className="fa-solid fa-trash-can"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        )}

        {/* ── CAMPUS FEED POSTS ── */}
        {section === 'announcements' && (
          <div>
            {/* Admin post composer */}
            <div className="adm-card" style={{ marginBottom: 16 }}>
              <div className="adm-card-head">
                <span><i className="fa-solid fa-pen-to-square" style={{ marginRight: 8 }}></i>New Campus Post</span>
              </div>
              <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  className="adm-search" style={{ width: '100%' }}
                  placeholder="Title"
                  value={newAdminPost.title}
                  onChange={e => setNewAdminPost(p => ({ ...p, title: e.target.value }))}
                />
                <textarea
                  style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 6, padding: '8px 12px', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 13, outline: 'none', resize: 'vertical', minHeight: 80 }}
                  placeholder="Write your announcement, event, or poll..."
                  value={newAdminPost.content}
                  onChange={e => setNewAdminPost(p => ({ ...p, content: e.target.value }))}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[
                      { key: 'announcement', label: 'Announcement', color: 'var(--cyber-yellow)', icon: 'fa-solid fa-bullhorn' },
                      { key: 'event',        label: 'Event',         color: 'var(--cyber-cyan)',   icon: 'fa-solid fa-calendar' },
                      { key: 'poll',         label: 'Poll',          color: '#a855f7',             icon: 'fa-solid fa-chart-bar' },
                    ].map(t => (
                      <button key={t.key}
                        onClick={() => setNewAdminPost(p => ({ ...p, post_type: t.key }))}
                        style={{
                          padding: '5px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                          border: `1px solid ${newAdminPost.post_type === t.key ? t.color : '#333'}`,
                          background: newAdminPost.post_type === t.key ? `${t.color}18` : 'transparent',
                          color: newAdminPost.post_type === t.key ? t.color : 'var(--text-muted)',
                        }}>
                        <i className={t.icon} style={{ marginRight: 5 }}></i>{t.label}
                      </button>
                    ))}
                  </div>
                  <button className="adm-btn approve" style={{ marginLeft: 'auto' }}
                    disabled={postingAdminPost || !newAdminPost.title.trim() || !newAdminPost.content.trim()}
                    onClick={submitAdminPost}>
                    {postingAdminPost
                      ? <><i className="fa-solid fa-spinner fa-spin"></i> Posting...</>
                      : <><i className="fa-solid fa-paper-plane"></i> Post</>}
                  </button>
                </div>
              </div>
            </div>

            {/* Posts list */}
            <div className="adm-card">
              <div className="adm-card-head">
                <span>All Campus Posts</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{announcements.length} posts</span>
              </div>
              {loading ? <div className="adm-empty">Loading...</div>
              : announcements.length === 0 ? <div className="adm-empty">No posts yet.</div>
              : (
                <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {announcements.map(a => {
                    const typeMap = {
                      announcement: { label: 'Announcement', color: 'var(--cyber-yellow)', icon: 'fa-solid fa-bullhorn' },
                      event:        { label: 'Event',         color: 'var(--cyber-cyan)',   icon: 'fa-solid fa-calendar' },
                      shoutout:     { label: 'Shoutout',      color: 'var(--green)',        icon: 'fa-solid fa-star' },
                      general:      { label: 'General',       color: 'var(--text-muted)',   icon: 'fa-solid fa-comment' },
                    };
                    const type = typeMap[a.post_type] || typeMap.general;
                    const isAnon = Boolean(a.anonymous) || a.author_name === 'Anonymous';
                    // Admin can see the real poster even for anonymous posts
                    const realAuthor = isAnon
                      ? students.find(s => s.id === a.author_id)
                      : null;
                    return (
                      <div key={a.id} style={{
                        background: a.pinned ? 'rgba(252,238,10,0.04)' : 'rgba(255,255,255,0.02)',
                        border: `1px solid ${a.pinned ? 'rgba(252,238,10,0.2)' : 'rgba(0,240,255,0.06)'}`,
                        borderRadius: 10, padding: '14px 18px',
                      }}>
                        {a.pinned && (
                          <div style={{ fontSize: 10, color: 'var(--cyber-yellow)', fontWeight: 700, letterSpacing: 1, marginBottom: 8 }}>
                            <i className="fa-solid fa-thumbtack" style={{ marginRight: 5 }}></i>PINNED
                          </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                              {/* Avatar */}
                              <div style={{
                                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 11, fontWeight: 800,
                                background: isAnon ? 'rgba(168,85,247,0.15)' : 'rgba(0,240,255,0.12)',
                                border: `1px solid ${isAnon ? 'rgba(168,85,247,0.4)' : 'rgba(0,240,255,0.25)'}`,
                                color: isAnon ? '#a855f7' : 'var(--cyber-cyan)',
                              }}>
                                {isAnon
                                  ? <i className="fa-solid fa-user-secret" style={{ fontSize: 12 }}></i>
                                  : (a.author_name || 'A')[0].toUpperCase()}
                              </div>

                              {/* Name + anon reveal */}
                              <div>
                                <span style={{ fontWeight: 700, fontSize: 13, color: isAnon ? '#a855f7' : 'white' }}>
                                  {isAnon ? 'Anonymous' : a.author_name}
                                </span>
                                {isAnon && realAuthor && (
                                  <span style={{ fontSize: 10, color: '#888', marginLeft: 6, fontStyle: 'italic' }}>
                                    (actually: <span style={{ color: 'var(--cyber-cyan)' }}>{realAuthor.full_name}</span>
                                    <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>{realAuthor.student_id}</span>)
                                  </span>
                                )}
                              </div>

                              {isAnon && (
                                <span style={{ fontSize: 10, color: '#a855f7', border: '1px solid rgba(168,85,247,0.4)', padding: '1px 7px', borderRadius: 10, fontStyle: 'italic' }}>
                                  <i className="fa-solid fa-user-secret" style={{ marginRight: 4 }}></i>anonymous
                                </span>
                              )}
                              <span style={{ fontSize: 10, color: type.color, border: `1px solid ${type.color}`, padding: '1px 7px', borderRadius: 10 }}>
                                <i className={type.icon} style={{ marginRight: 4 }}></i>{type.label}
                              </span>
                              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                {new Date(a.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                              </span>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', marginBottom: 6 }}>{a.title}</div>
                            <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6, margin: 0 }}>{a.content}</p>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button className="adm-btn" style={{ color: a.pinned ? 'var(--cyber-yellow)' : 'var(--text-muted)', borderColor: a.pinned ? 'var(--cyber-yellow)' : '#333' }}
                              onClick={() => togglePin(a.id, a.pinned)} title={a.pinned ? 'Unpin' : 'Pin'}>
                              <i className="fa-solid fa-thumbtack"></i>
                            </button>
                            <button className="adm-btn reject" onClick={() => deleteAnnouncement(a.id)}>
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── AUDITION APPLICATIONS ── */}
        {section === 'auditions' && (() => {
          const filtered = auditions.filter(a => {
            if (audFilter === 'all') return true;
            if (audFilter === 'pending') return a.status === 'pending' || a.status === 'phase2';
            if (audFilter === 'accepted') return a.status === 'accepted' || a.phase2_result === 'accepted';
            if (audFilter === 'rejected') return a.status === 'rejected' || a.phase2_result === 'rejected';
            return true;
          });
          const filterBtns = [
            { key: 'all',      label: 'All',           count: auditions.length },
            { key: 'pending',  label: 'Under Review',  count: auditions.filter(a => a.status === 'pending' || a.status === 'phase2').length },
            { key: 'accepted', label: 'Accepted',      count: auditions.filter(a => a.status === 'accepted' || a.phase2_result === 'accepted').length },
            { key: 'rejected', label: 'Rejected',      count: auditions.filter(a => a.status === 'rejected' || a.phase2_result === 'rejected').length },
          ];
          return (
          <div className="adm-card">
            <div className="adm-card-head">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span>All Audition Applications</span>
                <SectionInfoPanel sectionKey="auditions" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{auditions.length} total</span>
            </div>

            {/* Filter bar */}
            <div style={{ display: 'flex', gap: 8, padding: '0 20px 14px', flexWrap: 'wrap' }}>
              {filterBtns.map(f => (
                <button key={f.key} onClick={() => setAudFilter(f.key)}
                  style={{
                    padding: '5px 14px', borderRadius: 20, border: '1px solid',
                    fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                    transition: '0.15s',
                    background: audFilter === f.key ? 'rgba(0,240,255,0.12)' : 'transparent',
                    borderColor: audFilter === f.key ? 'var(--cyber-cyan)' : '#333',
                    color: audFilter === f.key ? 'var(--cyber-cyan)' : 'var(--text-muted)',
                  }}>
                  {f.label} <span style={{ opacity: 0.7 }}>({f.count})</span>
                </button>
              ))}
            </div>

            {loading ? <div className="adm-empty">Loading...</div>
            : filtered.length === 0 ? <div className="adm-empty">No {audFilter === 'all' ? '' : filterBtns.find(f=>f.key===audFilter)?.label.toLowerCase() + ' '}applications yet.</div>
            : (
              <table className="adm-table">
                <thead><tr><th>Applicant</th><th>Student ID</th><th>Circle</th><th>Application</th><th>Status</th><th>Submitted</th></tr></thead>
                <tbody>
                  {filtered.map(a => (
                    <tr key={a.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{a.accounts?.full_name || '—'}</td>
                      <td><span className="adm-mono">{a.accounts?.ctu_id || '—'}</span></td>
                      <td style={{ color: 'var(--text-muted)' }}>{a.communities?.name || '—'}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{a.Applications?.title || 'General'}</td>
                      <td>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
                          color: auditionStatusColor(a.status, a.phase2_result),
                          border: `1px solid ${auditionStatusColor(a.status, a.phase2_result)}`,
                          background: `${auditionStatusColor(a.status, a.phase2_result)}15`
                        }}>
                          {auditionStatusLabel(a.status, a.phase2_result)}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{new Date(a.submitted_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          );
        })()}

        
        {/* -- CAMPUS EVENTS -- */}
        {section === 'events' && (
          <div>
            <div className="adm-card" style={{ marginBottom: 16 }}>
              <div className="adm-card-head">
                <span><i className="fa-solid fa-calendar-plus" style={{ marginRight: 8 }}></i>Campus Events</span>
                <button className="adm-btn approve" onClick={() => setShowEventForm(o => !o)}>
                  <i className={`fa-solid ${showEventForm ? 'fa-xmark' : 'fa-plus'}`}></i>
                  {showEventForm ? ' Cancel' : ' Add Event'}
                </button>
              </div>
              {showEventForm && (
                <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input className="adm-search" style={{ width: '100%' }} placeholder="Event title"
                    value={newEvent.title} onChange={e => setNewEvent(p => ({ ...p, title: e.target.value }))} />
                  <textarea style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 6, padding: '8px 12px', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 12, outline: 'none', height: 60, resize: 'none' }}
                    placeholder="Description (optional)"
                    value={newEvent.description} onChange={e => setNewEvent(p => ({ ...p, description: e.target.value }))} />
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <select className="adm-search" style={{ flex: 1 }} value={newEvent.category}
                      onChange={e => setNewEvent(p => ({ ...p, category: e.target.value }))}>
                      {EVENT_CATS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                    <input type="date" className="analytics-date-input" style={{ flex: 1 }} placeholder="Start date"
                      value={newEvent.event_date} onChange={e => setNewEvent(p => ({ ...p, event_date: e.target.value }))} />
                    <input type="date" className="analytics-date-input" style={{ flex: 1 }} placeholder="End date"
                      value={newEvent.event_end_date} onChange={e => setNewEvent(p => ({ ...p, event_end_date: e.target.value }))} />
                    <input type="time" className="analytics-date-input" style={{ flex: 1 }} placeholder="Time (optional)"
                      value={newEvent.event_time} onChange={e => setNewEvent(p => ({ ...p, event_time: e.target.value }))} />
                    <input className="adm-search" style={{ flex: 2 }} placeholder="Location (optional)"
                      value={newEvent.location} onChange={e => setNewEvent(p => ({ ...p, location: e.target.value }))} />
                  </div>
                  <button className="adm-btn approve" onClick={submitEvent} disabled={postingEvent || !newEvent.title.trim() || !newEvent.event_date}>
                    <i className="fa-solid fa-calendar-plus"></i> {postingEvent ? 'Adding...' : 'Add Event'}
                  </button>
                </div>
              )}
            </div>
            <div className="adm-card">
              <div className="adm-card-head">
                <span>All Campus Events</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{campusEvents.length} events</span>
              </div>
              {eventsLoading ? <div className="adm-empty">Loading...</div>
              : campusEvents.length === 0 ? <div className="adm-empty">No events yet. Add one above.</div>
              : (() => {
                const today = new Date().toISOString().split('T')[0];
                const upcoming = campusEvents.filter(ev => (ev.event_date || '') >= today);
                const past = campusEvents.filter(ev => (ev.event_date || '') < today);
                const displayed = evTab === 'upcoming' ? upcoming : past;
                return (
                  <>
                    <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                      {[['upcoming', `Upcoming (${upcoming.length})`], ['past', `Past (${past.length})`]].map(([key, label]) => (
                        <button key={key} onClick={() => setEvTab(key)}
                          style={{ flex: 1, padding: '10px 0', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700,
                            background: evTab === key ? 'rgba(0,240,255,0.08)' : 'transparent',
                            color: evTab === key ? 'var(--cyber-cyan)' : 'var(--text-muted)',
                            borderBottom: `2px solid ${evTab === key ? 'var(--cyber-cyan)' : 'transparent'}` }}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <div style={{ overflowY: 'auto', maxHeight: '60vh' }}>
                      {displayed.length === 0 ? <div className="adm-empty">No {evTab} events.</div> : (
                      <table className="adm-table">
                        <thead><tr><th>TITLE</th><th>CATEGORY</th><th>START</th><th>END</th><th>ACTION</th></tr></thead>
                        <tbody>
                          {displayed.map(ev => {
                            const cat = EVENT_CATS.find(c => c.key === ev.category) || EVENT_CATS[EVENT_CATS.length - 1];
                            return (
                              <tr key={ev.id} style={{ opacity: evTab === 'past' ? 0.65 : 1 }}>
                                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{ev.title}</td>
                                <td><span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20, color: cat.color, border: `1px solid ${cat.color}`, background: `${cat.color}15` }}>{cat.label}</span></td>
                                <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{ev.event_date ? new Date(ev.event_date).toLocaleDateString() : '-'}</td>
                                <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{ev.event_end_date ? new Date(ev.event_end_date).toLocaleDateString() : '-'}</td>
                                <td><button className="adm-btn reject" style={{ fontSize: 10 }} onClick={() => deleteEvent(ev.id)}><i className="fa-solid fa-trash"></i></button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      )}
                    </div>
                  </>
                );
              })()
              }
            </div>
          </div>
        )}

        {/* u2500u2500 USER FLAGS u2500u2500 */}
        {section === 'user_flags' && <UserFlagsSection admin={admin} />}

{/* ── REPORTS ── */}
        {section === 'reports' && (
          <div className="adm-card">
            <div className="adm-card-head">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span>User Reports</span>
                <SectionInfoPanel sectionKey="reports" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {reports.filter(r => r.status === 'pending').length} pending
              </span>
            </div>
            {loading ? <div className="adm-empty">Loading...</div>
            : reports.filter(r => r.reason !== AUTO_MOD_REASON).length === 0 ? (
              <div className="adm-empty">No reports yet.</div>
            ) : (
              <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
                <table className="adm-table">
                  <thead><tr><th>REPORTER</th><th>REPORTED</th><th>TYPE</th><th>REASON</th><th>STATUS</th><th>DATE</th><th>ACTIONS</th></tr></thead>
                  <tbody>
                    {reports.filter(r => r.reason !== AUTO_MOD_REASON).map(r => (
                      <tr key={r.id}>
                        <td style={{ fontSize: 11 }}>
                          <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{r.reporter?.full_name || '—'}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{r.reporter?.ctu_id || r.reporter?.student_id}</div>
                        </td>
                        <td style={{ fontSize: 11 }}>
                          <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{r.reported?.full_name || '—'}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{r.reported?.ctu_id || r.reported?.student_id}</div>
                        </td>
                        <td><span className="adm-tag">{r.content_type}</span></td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 200 }}>
                          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.reason}</div>
                          {r.content_preview && (
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 10, fontStyle: 'italic', marginTop: 2, opacity: 0.6 }}>
                              "{r.content_preview}"
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
                            color: r.status === 'pending' ? 'var(--orange)' : r.status === 'reviewed' ? 'var(--green)' : 'var(--text-muted)',
                            border: `1px solid ${r.status === 'pending' ? 'var(--orange)' : r.status === 'reviewed' ? 'var(--green)' : '#333'}`
                          }}>{r.status?.toUpperCase()}</span>
                        </td>
                        <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{new Date(r.created_at).toLocaleDateString()}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {r.status === 'pending' && (
                              <button className="adm-btn approve" style={{ fontSize: 10 }} onClick={() => resolveReport(r.id, 'reviewed', 'Reviewed by admin')}>
                                <i className="fa-solid fa-check"></i>
                              </button>
                            )}
                            {r.content_type === 'user' && r.reported_user_id && (
                              <button className="adm-btn" style={{ fontSize: 10, color: '#a855f7', borderColor: '#a855f7', background: 'rgba(168,85,247,0.08)' }}
                                title="Escalate: Flag this user for deletion"
                                onClick={() => setShowFlagModal({ type: 'user', id: r.reported_user_id, name: r.reported?.full_name || r.reported_user_id })}>
                                <i className="fa-solid fa-triangle-exclamation"></i>
                              </button>
                            )}
                            {r.content_type === 'circle' && r.content_id && (
                              <button className="adm-btn" style={{ fontSize: 10, color: '#a855f7', borderColor: '#a855f7', background: 'rgba(168,85,247,0.08)' }}
                                title="Escalate: Flag this circle for deletion"
                                onClick={() => {
                                  const circle = communities.find(c => c.id === r.content_id);
                                  setShowFlagModal({ type: 'circle', id: r.content_id, name: circle?.name || r.content_id, leaderId: circle?.creator_id });
                                }}>
                                <i className="fa-solid fa-triangle-exclamation"></i>
                              </button>
                            )}
                            {/* Trash — only for content types, NOT for user/circle (use escalate instead) */}
                            {r.content_type !== 'user' && r.content_type !== 'circle' && (
                              <button className="adm-btn reject" style={{ fontSize: 10 }} onClick={() => deleteContent(r.content_type, r.content_id, r.id)}>
                                <i className="fa-solid fa-trash"></i>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── CONTENT MONITOR ── */}
        {section === 'moderation' && (() => {
          const autoBlocked = reports
            .filter(r => r.reason === AUTO_MOD_REASON && r.status === 'pending')
            .map(r => ({
              id: r.id,
              user_id: r.reported_user_id || r.reporter_id,
              _type: `blocked_${r.content_type || 'message'}`,
              _isBlockedLog: true,
              full_name: r.reported?.full_name || r.reporter?.full_name || '—',
              ctu_id: r.reported?.ctu_id || r.reporter?.ctu_id || '',
              content: r.content_preview || '(blocked content)',
              created_at: r.created_at,
            }));
          const flaggedMessages = allMessages.filter(m => containsBadWord(m.content));
          const flaggedAnnouncements = allCircleAnnouncements.filter(a => containsBadWord(a.title) || containsBadWord(a.content));
          const flaggedGlobal = globalMessages.filter(m => containsBadWord(m.content));
          const allFlagged = [
            ...autoBlocked,
            ...flaggedMessages.map(m => ({ ...m, _type: 'circle_message' })),
            ...flaggedAnnouncements.map(a => ({ ...a, _type: 'announcement' })),
            ...flaggedGlobal.map(m => ({ ...m, _type: 'global_message', _circle: 'Global Feed' })),
          ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

          return (
            <div className="adm-card">
              <div className="adm-card-head">
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <span>Content Monitor</span>
                  <SectionInfoPanel sectionKey="moderation" show={showSectionInfo} onToggle={() => setShowSectionInfo(v => !v)} />
                </div>
                <span style={{ fontSize: 12, color: allFlagged.length > 0 ? 'var(--red)' : 'var(--green)' }}>
                  {allFlagged.length} flagged
                </span>
              </div>
              {allFlagged.length === 0 ? (
                <div className="adm-empty">
                  <i className="fa-solid fa-shield-check" style={{ fontSize: 32, color: 'var(--green)', marginBottom: 12, display: 'block' }}></i>
                  No flagged content detected.
                </div>
              ) : (
                <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
                  <table className="adm-table">
                    <thead><tr><th>TYPE</th><th>AUTHOR</th><th>CONTENT</th><th>DATE</th><th>ACTIONS</th></tr></thead>
                    <tbody>
                      {allFlagged.map(item => (
                        <tr key={item.id}>
                          <td>
                            <span className="adm-tag" style={item._isBlockedLog ? { borderColor: 'rgba(247,169,79,0.4)', color: 'var(--orange)' } : undefined}>
                              {item._type?.replace('_', ' ')}
                            </span>
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                            {item.full_name || item.author_name || '—'}
                            {item.ctu_id && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{item.ctu_id}</div>}
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 300 }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.title ? `${item.title}: ${item.content}` : (item.content || '(blocked content)')}
                            </div>
                          </td>
                          <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{new Date(item.created_at).toLocaleDateString()}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(item.user_id || item.sender_id || item.author_id) && (
                                <button className="adm-btn" style={{ fontSize: 10, color: 'var(--orange)', borderColor: 'var(--orange)', background: 'rgba(247,169,79,0.08)' }}
                                  onClick={async () => {
                                    const targetId = item.user_id || item.sender_id || item.author_id;
                                    const targetName = item.full_name || item.author_name || 'User';
                                    const preview = (item.title ? `${item.title}: ${item.content}` : item.content || '').slice(0, 80);
                                    if (!confirm(`Issue warning to ${targetName}? (Escalating TP deduction; 3 warnings = 7-day suspension)`)) return;
                                    const res = await issueWarning(targetId, targetName, `Inappropriate language (${item._type?.replace('_', ' ')}): "${preview}"`);
                                    if (res && item._isBlockedLog) {
                                      await resolveReport(item.id, 'reviewed', 'Warning issued in Content Monitor');
                                    }
                                  }}>
                                  <i className="fa-solid fa-triangle-exclamation"></i> Warn
                                </button>
                              )}
                              {item._isBlockedLog ? (
                                <button className="adm-btn approve" style={{ fontSize: 10 }}
                                  onClick={() => resolveReport(item.id, 'reviewed', 'Reviewed in Content Monitor')}>
                                  <i className="fa-solid fa-check"></i> Dismiss
                                </button>
                              ) : (
                                <button className="adm-btn reject" style={{ fontSize: 10 }}
                                  onClick={() => deleteContent(item._type === 'announcement' ? 'announcement' : 'message', item.id)}>
                                  <i className="fa-solid fa-trash"></i> Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

        {/* ── SUPPORT TICKETS ── */}
        {section === 'support' && <SupportTicketsSection />}

        {/* ── WARNING APPEALS ── */}
        {section === 'appeals' && <WarningAppealsSection admin={admin} showToast={showToast} />}

      </div>

      <div className={`toast ${toast ? 'show' : ''}`}>{toast}</div>

      {/* ── FLAG FOR DELETION MODAL ── */}
      {showFlagModal && (
        <FlagForDeletionModal
          target={showFlagModal}
          onConfirm={(reason) => {
            flagForDeletion(showFlagModal.type, showFlagModal.id, reason, showFlagModal.leaderId);
            setShowFlagModal(null);
          }}
          onCancel={() => setShowFlagModal(null)}
        />
      )}

      {/* ── LOGOUT CONFIRM MODAL ── */}
      {showLogoutConfirm && (
        <div className="modal-overlay" onClick={handleCancelAdminLogout}>
          <div className="modal-box" style={{ maxWidth: 380, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
            <img src="/logoo.png" alt="NEXO" style={{ width: 56, height: 56, objectFit: 'contain', marginBottom: 12 }} />
            <h3 style={{ marginBottom: 8 }}>Log Out of Admin?</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 22 }}>
              Are you sure you want to exit the Admin Dashboard and log out?
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="cyber-btn secondary" onClick={handleCancelAdminLogout} style={{ flex: 1 }}>
                Stay
              </button>
              <button className="cyber-btn" onClick={confirmAdminLogout} style={{ flex: 1 }}>
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── WARNING APPEALS SECTION ──────────────────────────────────────────────────
function WarningAppealsSection({ admin, showToast }) {
  const [appeals, setAppeals] = useState([]);
  const [banAppeals, setBanAppeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [processing, setProcessing] = useState(false);
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => { loadAppeals(true); }, []);

  const loadAppeals = async (autoSwitch = false) => {
    setLoading(true);
    const token = localStorage.getItem('accessToken');
    const [warningRes, ticketsRes] = await Promise.all([
      fetch(getApiUrl('/api/admin-data?type=appeals'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
      fetch(getApiUrl('/api/admin-data'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
    ]);
    if (warningRes.ok) {
      const d = await warningRes.json();
      setAppeals(d.appeals || []);
      // Auto-switch to ban_appeals tab only on initial load if no pending warning appeals
      const pendingWarnings = (d.appeals || []).filter(a => a.status === 'pending');
      if (autoSwitch && pendingWarnings.length === 0) setTab('ban_appeals');
    }
    if (ticketsRes.ok) {
      const d = await ticketsRes.json();
      setBanAppeals((d.tickets || []).filter(t => t.category === 'Ban Appeal' || t.category === 'Suspension Appeal'));
    }
    setLoading(false);
  };

  const resolveAppeal = async (appealId, warningId, userId, decision) => {
    setProcessing(true);
    const token = localStorage.getItem('accessToken');
    const res = await fetch(getApiUrl('/api/admin-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ action: 'resolve_appeal', id: appealId, warning_id: warningId, user_id: userId, decision, admin_note: note, admin_id: admin?.id }),
    });
    if (res.ok) {
      showToast(decision === 'approved' ? 'Appeal approved — warning overturned.' : 'Appeal rejected.');
      setSelected(null);
      setNote('');
      loadAppeals();
    } else {
      showToast('Failed to resolve appeal.');
    }
    setProcessing(false);
  };

  const resolveBanAppeal = async (ticketId, userId, category, decision) => {
    const token = localStorage.getItem('accessToken');
    if (decision === 'approve') {
      // Unban or unsuspend
      await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: category === 'Ban Appeal' ? 'unban_user' : 'unsuspend_user', user_id: userId }),
      });
      await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'update_ticket', id: ticketId, status: 'resolved', user_id: userId }),
      });
      showToast(category === 'Ban Appeal' ? 'User unbanned.' : 'Suspension lifted.');
    } else {
      await fetch(getApiUrl('/api/admin-data'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'update_ticket', id: ticketId, status: 'closed', user_id: userId }),
      });
      showToast('Appeal dismissed.');
    }
    loadAppeals();
  };

  const filtered = appeals.filter(a => tab === 'pending' ? a.status === 'pending' :
    tab === 'approved' ? a.status === 'approved' :
    (a.status === 'rejected' || a.status === 'denied')
  );

  const pendingCount = appeals.filter(a => a.status === 'pending').length;
  const banPendingCount = banAppeals.filter(t => t.status === 'open').length;
  const totalPending = pendingCount + banPendingCount;

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>Warning Appeals</span>
          <button onClick={() => setShowInfo(v => !v)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: showInfo ? 'var(--cyber-cyan)' : 'var(--text-muted)', fontSize: 15, padding: 0 }} title="What do these statuses mean?">
            <i className="fa-solid fa-circle-info"></i>
          </button>
        </div>
        {totalPending > 0 && <span style={{ fontSize: 12, color: 'var(--cyber-yellow)' }}>{totalPending} pending</span>}
      </div>
      {showInfo && (
        <div style={{ margin: '0 20px 12px', padding: '12px 16px', background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, fontSize: 12 }}>
          <div style={{ fontWeight: 700, color: 'var(--cyber-cyan)', marginBottom: 8 }}>Status Guide</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div><span style={{ color: 'var(--cyber-yellow)', fontWeight: 700 }}>PENDING</span> — Appeal submitted by user, waiting for your review. Check the reason and decide.</div>
            <div><span style={{ color: 'var(--green)', fontWeight: 700 }}>APPROVED</span> — You agreed the warning was unfair. The warning is overturned, TP restored (+2 bonus), user notified.</div>
            <div><span style={{ color: 'var(--red)', fontWeight: 700 }}>REJECTED</span> — You reviewed and the warning stands. User is notified with your admin note.</div>
            <div><span style={{ color: 'var(--orange)', fontWeight: 700 }}>BAN/SUSPENSION TAB</span> — Appeals from banned or suspended users who can't log in. You can Unban, Lift Suspension, or Dismiss.</div>
          </div>
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8 }}>
            <i className="fa-solid fa-lightbulb" style={{ marginRight: 5, color: 'var(--cyber-yellow)' }}></i>
            Always write an admin note when rejecting — users deserve to know why their appeal was denied.
          </div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap' }}>
        {[['pending','Pending'],['approved','Approved'],['rejected','Rejected'],['ban_appeals','Ban/Suspension']].map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            style={{ padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: tab === key ? 'rgba(0,240,255,0.15)' : 'rgba(255,255,255,0.04)',
              color: tab === key ? 'var(--cyber-cyan)' : 'var(--text-muted)',
            }}>
            {label}
            {key === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
            {key === 'ban_appeals' && banPendingCount > 0 ? ` (${banPendingCount})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="adm-empty"><i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 24 }}></i></div>
      ) : tab === 'ban_appeals' ? (
        banAppeals.length === 0
          ? <div className="adm-empty"><i className="fa-solid fa-inbox" style={{ fontSize: 28, marginBottom: 10 }}></i><div>No ban/suspension appeals.</div></div>
          : <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
              {banAppeals.map(t => (
                <div key={t.id} style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>{t.accounts?.full_name || 'Unknown'}</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20,
                          color: t.category === 'Ban Appeal' ? '#ff4444' : 'var(--orange)',
                          border: `1px solid ${t.category === 'Ban Appeal' ? '#ff4444' : 'var(--orange)'}`,
                          background: t.category === 'Ban Appeal' ? 'rgba(255,68,68,0.1)' : 'rgba(247,169,79,0.1)',
                        }}>{t.category}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
                        CTU ID: {t.accounts?.ctu_id} · {new Date(t.created_at).toLocaleString()}
                      </div>
                      <div style={{ fontSize: 13, background: 'rgba(0,240,255,0.04)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 8, padding: '8px 12px' }}>
                        {t.message}
                      </div>
                      {t.status === 'open' && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <button className="adm-btn" style={{ color: 'var(--green)', borderColor: 'var(--green)', background: 'rgba(62,207,142,0.08)', fontSize: 11 }}
                            onClick={() => resolveBanAppeal(t.id, t.user_id, t.category, 'approve')}>
                            <i className="fa-solid fa-lock-open" style={{ marginRight: 5 }}></i>
                            {t.category === 'Ban Appeal' ? 'Unban User' : 'Lift Suspension'}
                          </button>
                          <button className="adm-btn" style={{ color: 'var(--text-muted)', borderColor: '#444', fontSize: 11 }}
                            onClick={() => resolveBanAppeal(t.id, t.user_id, t.category, 'dismiss')}>
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, padding: '4px 10px', borderRadius: 6, whiteSpace: 'nowrap',
                      color: t.status === 'open' ? 'var(--orange)' : t.status === 'resolved' ? 'var(--green)' : 'var(--text-muted)',
                      border: `1px solid ${t.status === 'open' ? 'var(--orange)' : t.status === 'resolved' ? 'var(--green)' : '#444'}`,
                      background: t.status === 'open' ? 'rgba(247,169,79,0.08)' : 'transparent',
                    }}>{t.status?.toUpperCase()}</span>
                  </div>
                </div>
              ))}
            </div>
      ) : filtered.length === 0 ? (
        <div className="adm-empty"><i className="fa-solid fa-inbox" style={{ fontSize: 28, marginBottom: 10 }}></i><div>No {tab} appeals.</div></div>
      ) : (
        <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
          {filtered.map(a => (
            <div key={a.id} style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{a.accounts?.full_name || 'Unknown'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    ID: {a.accounts?.ctu_id} · Appealed {new Date(a.created_at).toLocaleString()}
                  </div>
                  <div style={{ marginTop: 8, fontSize: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '8px 12px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>ORIGINAL WARNING: </span>
                    <span style={{ color: 'var(--orange)' }}>{a.user_warnings?.reason || 'N/A'}</span>
                  </div>
                  <div style={{ marginTop: 8, fontSize: 12, background: 'rgba(0,240,255,0.04)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 8, padding: '8px 12px' }}>
                    <span style={{ color: 'var(--cyber-cyan)', fontSize: 11, fontWeight: 700 }}>APPEAL: </span>
                    <span>{a.appeal_reason}</span>
                  </div>
                  {a.evidence && (
                    <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 12px' }}>
                      Evidence: {a.evidence}
                    </div>
                  )}
                  {a.status !== 'pending' && (a.admin_decision || a.admin_note) && (
                    <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)', padding: '6px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 6 }}>
                      Admin note: {a.admin_decision || a.admin_note}
                    </div>
                  )}
                </div>
                {a.status === 'pending' && (
                  <button className="cyber-btn" style={{ fontSize: 11, padding: '6px 14px', whiteSpace: 'nowrap' }}
                    onClick={() => { setSelected(a); setNote(''); }}>
                    Review
                  </button>
                )}
                {a.status !== 'pending' && (
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6,
                    color: a.status === 'approved' ? 'var(--green)' : 'var(--red)',
                    background: a.status === 'approved' ? 'rgba(62,207,142,0.1)' : 'rgba(247,95,95,0.1)',
                    border: `1px solid ${a.status === 'approved' ? 'var(--green)' : 'var(--red)'}`,
                  }}>
                    {a.status === 'approved' ? 'Approved' : 'Rejected'}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Review modal */}
      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h3 style={{ marginBottom: 16, color: 'var(--cyber-cyan)' }}>
              <i className="fa-solid fa-gavel" style={{ marginRight: 8 }}></i>Review Appeal
            </h3>
            <div style={{ marginBottom: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: 14 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{selected.accounts?.full_name}</div>
              <div style={{ fontSize: 12, color: 'var(--orange)', marginBottom: 8 }}>Warning: {selected.user_warnings?.reason}</div>
              <div style={{ fontSize: 13 }}><strong style={{ color: 'var(--cyber-cyan)' }}>Their appeal:</strong> {selected.appeal_reason}</div>
              {selected.evidence && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, fontStyle: 'italic' }}>Evidence: {selected.evidence}</div>}
            </div>
            <div className="input-group" style={{ marginBottom: 16 }}>
              <label>ADMIN NOTE (optional)</label>
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={3}
                placeholder="Explain your decision to the user..."
                style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(0,240,255,0.2)', borderRadius: 8, padding: '10px 12px', color: 'white', fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="cyber-btn" disabled={processing}
                style={{ flex: 1, background: 'rgba(62,207,142,0.15)', color: 'var(--green)', border: '1px solid var(--green)' }}
                onClick={() => resolveAppeal(selected.id, selected.warning_id, selected.user_id, 'approved')}>
                <i className="fa-solid fa-check" style={{ marginRight: 6 }}></i>{processing ? 'Processing...' : 'Approve & Overturn'}
              </button>
              <button className="cyber-btn" disabled={processing}
                style={{ flex: 1, background: 'rgba(247,95,95,0.15)', color: 'var(--red)', border: '1px solid var(--red)' }}
                onClick={() => resolveAppeal(selected.id, selected.warning_id, selected.user_id, 'rejected')}>
                <i className="fa-solid fa-xmark" style={{ marginRight: 6 }}></i>{processing ? 'Processing...' : 'Reject Appeal'}
              </button>
            </div>
            <button className="cyber-btn secondary" style={{ width: '100%', marginTop: 10 }} onClick={() => setSelected(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
