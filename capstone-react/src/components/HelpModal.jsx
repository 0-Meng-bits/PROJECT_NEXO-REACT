import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { NEXO_YOUTUBE_EMBED_URL } from '../lib/constants';
import VideoEmbed from './VideoEmbed';

// -- GUIDE STEPS ---------------------------------------------------------------
const GUIDE_STEPS = [
  {
    icon: 'fa-solid fa-circle-nodes',
    title: 'Welcome to NEXO Connect',
    desc: 'NEXO Connect is your campus community platform — connect with classmates, join interest-based circles, and stay updated with everything happening at CTU Daanbantayan.',
  },
  {
    icon: 'fa-solid fa-house-chimney',
    title: 'Home Feed',
    desc: 'The Home Feed is where verified users share threads — casual posts, thoughts, and circle invites. Everyone can post here. Connections-only posts are only visible to your accepted connections.',
  },
  {
    icon: 'fa-solid fa-thumbtack',
    title: 'Bulletin',
    desc: 'The Bulletin is the official noticeboard — announcements, events, shoutouts, and polls from Admin and verified circle leaders only. Filter by type to find what matters to you.',
  },
  {
    icon: 'fa-solid fa-message',
    title: 'Global Feed',
    desc: 'A campus-wide real-time chat open to all verified users. Send messages, share media, react to messages, and reply to specific chats.',
  },
  {
    icon: 'fa-solid fa-compass',
    title: 'Explore Circles',
    desc: 'Circles are groups built around interests, projects, or academic topics. Browse by category, view circle details including stats and reviews, then request to join.',
  },
  {
    icon: 'fa-solid fa-users',
    title: 'Circle Chat & Channels',
    desc: 'Once you\'re a circle member you get access to private chat, announcements, task boards, and custom channels. Click the 🔊 call channel to start a voice/video call with your circle.',
  },
  {
    icon: 'fa-solid fa-phone',
    title: 'Voice & Video Calls',
    desc: 'Every circle has a dedicated call channel. Click it to start or join a live call. Toggle your mic and camera, raise your hand, share your screen, or minimize the call to keep chatting.',
  },
  {
    icon: 'fa-solid fa-people-group',
    title: 'Discover People',
    desc: 'Find other students with similar interests. Send connection requests — once accepted, you\'ll appear in each other\'s connections list and can see connections-only threads.',
  },
  {
    icon: 'fa-solid fa-user-circle',
    title: 'Profile & Shop',
    desc: 'Customize your profile with avatar borders, badges, name colors, and backgrounds from the shop. Spend Trust Points earned through positive participation.',
  },
  {
    icon: 'fa-solid fa-star',
    title: 'Trust Points',
    desc: 'Trust Points reflect your standing in the community. Earn them through participation and peer appreciation. Violations reduce your points — reach 0 and face a temporary suspension.',
  },
];

// -- FAQ DATA ------------------------------------------------------------------
const FAQS = [
  {
    q: 'How do I join a circle?',
    a: 'Go to Explore Circles, click any circle to view its info card, then hit Join Circle or Apply to Join. The circle leader will review your request.',
  },
  {
    q: 'What is the difference between Home Feed and Bulletin?',
    a: 'Home Feed is for everyone — verified users post threads, share thoughts, or invite others to their circles. Bulletin is official-only — Admin and verified circle leaders post announcements, events, and polls there.',
  },
  {
    q: 'What is a Thread?',
    a: 'A Thread is a casual post in the Home Feed. Any verified user can post one. You can set it to Public (everyone sees it) or Connections Only (only your accepted connections see it).',
  },
  {
    q: 'How do I start a call in my circle?',
    a: 'Inside your circle, click the 🔊 call channel in the sidebar. This starts or joins a live voice/video call for all circle members. You can minimize the call to keep chatting while on a call.',
  },
  {
    q: 'Why is my account still pending?',
    a: 'Your account needs to be verified by an admin. This is usually done within 24 hours. If it\'s been longer, submit a support ticket below.',
  },
  {
    q: 'How do I earn Trust Points?',
    a: 'You earn Trust Points through positive participation — daily logins, receiving appreciation from other members, and having warning appeals approved. Points can also be awarded by circle leaders.',
  },
  {
    q: 'What happens if I get flagged?',
    a: 'If your content is flagged and reviewed by an admin, you may receive a warning and lose 1 Trust Point. Reaching 0 TP results in a 7-day suspension. Repeated violations can lead to a permanent ban.',
  },
  {
    q: 'Can I create my own circle?',
    a: 'Yes. Click the "+" button in the circle dock on the left sidebar. Fill in the details — you can set a logo (icon or photo), classification, interest tag, and invite your connections. It goes to admin for approval.',
  },
  {
    q: 'How does the cross-posting to Bulletin work?',
    a: 'If you are the Leader or Co-Leader of a verified circle, you\'ll see a "Post to Bulletin" toggle when posting. Enable it and your post appears in both the circle and the Bulletin.',
  },
  {
    q: 'Can I post anonymously?',
    a: 'Yes, in the Threads feed! Toggle "Post Anonymously" when creating a thread to hide your name and student ID from other students. Official Bulletin posts always show the author, and Admins can still see real authors for moderation.',
  },
  {
    q: 'What are connections?',
    a: 'Connections are mutual follows between users with similar interests found in Discover People. Once connected, you can see each other\'s connections-only threads.',
  },
  {
    q: 'How do I leave a circle?',
    a: 'Open the circle, go to the info card or the circle modal, and click the leave button (arrow icon next to Enter Circle). You\'ll need to rejoin or reapply to get back in.',
  },
  {
    q: 'What are channels inside a circle?',
    a: 'Channels are sub-spaces inside a circle. Text channels (#) are for chat. The 🔊 call channel is for voice/video calls. Project circles can also have task board channels.',
  },
  {
    q: 'How do I report a user or content?',
    a: 'Tap or hover on any message or post to see the flag icon. For account issues, use the Contact Support tab in this Help Center.',
  },
];

// -- HELP MODAL ----------------------------------------------------------------
export default function HelpModal({ user, onClose }) {
  const [tab, setTab] = useState('guide');
  const [step, setStep] = useState(0);
  const [openFaq, setOpenFaq] = useState(null);
  const [faqSearch, setFaqSearch] = useState('');
  const [ticketCategory, setTicketCategory] = useState('General Question');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const filteredFaqs = FAQS.filter(f =>
    f.q.toLowerCase().includes(faqSearch.toLowerCase()) ||
    f.a.toLowerCase().includes(faqSearch.toLowerCase())
  );

  const submitTicket = async () => {
    if (!ticketMessage.trim()) return;
    setSubmitting(true);
    const { error } = await supabase.from('support_tickets').insert([{
      user_id: user.id,
      category: ticketCategory,
      message: ticketMessage.trim(),
      status: 'open',
    }]);
    setSubmitting(false);
    if (!error) {
      setSubmitted(true);
      setTicketMessage('');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={e => e.stopPropagation()}
        style={{ maxWidth: 560, maxHeight: '88vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ padding: '18px 24px 0', borderBottom: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ fontSize: 16, fontWeight: 800, color: 'var(--cyber-cyan)', letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
              <i className="fa-solid fa-circle-question"></i> HELP CENTER
            </h2>
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 18 }}>
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: 4 }}>
            {[['guide','fa-solid fa-book-open','Guide'],['video','fa-solid fa-circle-play','Video'],['faq','fa-solid fa-circle-question','FAQ'],['tp','fa-solid fa-fire','Trust Points'],['contact','fa-solid fa-headset','Support']].map(([id, icon, label]) => (
              <button key={id} onClick={() => setTab(id)}
                style={{ flex: 1, padding: '8px 0', background: tab === id ? 'rgba(0,240,255,0.1)' : 'none', border: 'none', borderBottom: `2px solid ${tab === id ? 'var(--cyber-cyan)' : 'transparent'}`, color: tab === id ? 'var(--cyber-cyan)' : 'var(--text-muted)', cursor: 'pointer', fontSize: 12, fontWeight: 700, letterSpacing: 0.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: '0.15s' }}>
                <i className={icon}></i> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>

          {/* GUIDE TAB */}
          {tab === 'guide' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              {/* Step indicator */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 20 }}>
                {GUIDE_STEPS.map((_, i) => (
                  <div key={i} onClick={() => setStep(i)} style={{ width: i === step ? 20 : 8, height: 8, borderRadius: 4, background: i === step ? 'var(--cyber-cyan)' : 'rgba(255,255,255,0.15)', cursor: 'pointer', transition: 'all 0.2s' }} />
                ))}
              </div>
              {/* Step content */}
              <div style={{ textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '0 10px' }}>
                <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(0,240,255,0.1)', border: '2px solid rgba(0,240,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, color: 'var(--cyber-cyan)', overflow: 'hidden' }}>
                  {step === 0
                    ? <img src="/logoo.png" alt="NEXO" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                    : <i className={GUIDE_STEPS[step].icon}></i>
                  }
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'white', margin: 0 }}>{GUIDE_STEPS[step].title}</h3>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7, maxWidth: 400, margin: 0 }}>{GUIDE_STEPS[step].desc}</p>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Step {step + 1} of {GUIDE_STEPS.length}</div>
              </div>
              {/* Navigation */}
              <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                <button onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}
                  style={{ flex: 1, padding: '10px 0', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: step === 0 ? 'var(--text-muted)' : 'white', cursor: step === 0 ? 'default' : 'pointer', fontSize: 13 }}>
                  <i className="fa-solid fa-arrow-left" style={{ marginRight: 6 }}></i>Previous
                </button>
                {step < GUIDE_STEPS.length - 1 ? (
                  <button onClick={() => setStep(s => s + 1)}
                    style={{ flex: 1, padding: '10px 0', background: 'rgba(0,240,255,0.15)', border: '1px solid var(--cyber-cyan)', borderRadius: 8, color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                    Next<i className="fa-solid fa-arrow-right" style={{ marginLeft: 6 }}></i>
                  </button>
                ) : (
                  <button onClick={() => setTab('faq')}
                    style={{ flex: 1, padding: '10px 0', background: 'rgba(0,240,255,0.2)', border: '1px solid var(--cyber-cyan)', borderRadius: 8, color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                    <i className="fa-solid fa-check" style={{ marginRight: 6 }}></i>Done
                  </button>
                )}
              </div>
            </div>
          )}

          {/* VIDEO TAB */}
          {tab === 'video' && (
            <div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
                Watch this short introduction to learn what NEXO Connect is all about.
              </p>
              <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(0,240,255,0.2)' }}>
                <VideoEmbed />
              </div>
            </div>
          )}

          {/* FAQ TAB */}
          {tab === 'faq' && (
            <div>
              <input value={faqSearch} onChange={e => setFaqSearch(e.target.value)}
                placeholder="Search questions..." autoFocus
                style={{ width: '100%', padding: '10px 14px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13, marginBottom: 16, boxSizing: 'border-box', outline: 'none' }} />
              {filteredFaqs.length === 0 && (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, padding: 20 }}>
                  No questions found. Try the Contact Support tab.
                </div>
              )}
              {filteredFaqs.map((f, i) => (
                <div key={i} style={{ marginBottom: 8, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden' }}>
                  <button onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    style={{ width: '100%', padding: '12px 16px', background: openFaq === i ? 'rgba(0,240,255,0.07)' : 'rgba(255,255,255,0.03)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', color: 'white', fontSize: 13, fontWeight: 600 }}>
                    <span>{f.q}</span>
                    <i className={`fa-solid fa-chevron-${openFaq === i ? 'up' : 'down'}`} style={{ color: 'var(--cyber-cyan)', fontSize: 11, flexShrink: 0, marginLeft: 10 }}></i>
                  </button>
                  {openFaq === i && (
                    <div style={{ padding: '10px 16px 14px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7, background: 'rgba(0,240,255,0.03)', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      {f.a}
                    </div>
                  )}
                </div>
              ))}
              <div style={{ marginTop: 16, padding: '12px 16px', background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                Can't find your answer? <button onClick={() => setTab('contact')} style={{ background: 'none', border: 'none', color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: 0 }}>Contact Support →</button>
              </div>
            </div>
          )}

          {/* TRUST POINTS TAB */}
          {tab === 'tp' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* What is TP */}
              <div style={{ background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, color: 'var(--cyber-cyan)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fa-solid fa-fire"></i> What are Trust Points?
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7, margin: 0 }}>
                  Trust Points (TP) measure your standing in the NEXO Connect community. Every verified account starts with <strong style={{ color: 'white' }}>10 TP</strong>. They reflect your behavior, participation, and peer recognition.
                </p>
              </div>

              {/* How to earn */}
              <div style={{ background: 'rgba(62,207,142,0.05)', border: '1px solid rgba(62,207,142,0.2)', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, color: 'var(--green)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fa-solid fa-arrow-up"></i> How to Earn TP
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-calendar-check" style={{ marginRight: 6, color: 'var(--green)' }}></i>Daily login streak</span>
                    <span style={{ color: 'var(--green)', fontWeight: 700 }}>+1 to +5 TP/day</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-heart" style={{ marginRight: 6, color: 'var(--green)' }}></i>Peer appreciation (given by members)</span>
                    <span style={{ color: 'var(--green)', fontWeight: 700 }}>+1 to +5 TP</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-gavel" style={{ marginRight: 6, color: 'var(--green)' }}></i>Warning appeal approved by admin</span>
                    <span style={{ color: 'var(--green)', fontWeight: 700 }}>+2 TP bonus</span>
                  </div>
                </div>
              </div>

              {/* Giving TP by rank */}
              <div style={{ background: 'rgba(252,238,10,0.05)', border: '1px solid rgba(252,238,10,0.2)', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, color: 'var(--cyber-yellow)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fa-solid fa-users"></i> Giving TP — By Circle Rank
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                  {[
                    { rank: 'Leader / Co-Leader', icon: 'fa-solid fa-crown', color: '#f5e642', max: 5, recipients: 5 },
                    { rank: 'Moderator', icon: 'fa-solid fa-shield', color: 'var(--cyber-cyan)', max: 3, recipients: 3 },
                    { rank: 'Member', icon: 'fa-solid fa-user', color: 'var(--text-muted)', max: 3, recipients: 3 },
                  ].map(r => (
                    <div key={r.rank} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                      <i className={r.icon} style={{ color: r.color, width: 16, textAlign: 'center' }}></i>
                      <span style={{ flex: 1, color: 'white', fontWeight: 600 }}>{r.rank}</span>
                      <span style={{ color: 'var(--green)', fontWeight: 700 }}>Max +{r.max} TP</span>
                      <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>{r.recipients} people/day</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    <i className="fa-solid fa-clock" style={{ marginRight: 5 }}></i>12-hour cooldown per person
                  </div>
                </div>
              </div>

              {/* Losing TP / consequences */}
              <div style={{ background: 'rgba(247,95,95,0.05)', border: '1px solid rgba(247,95,95,0.2)', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, color: 'var(--red)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fa-solid fa-arrow-down"></i> Losing TP & Consequences
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 6, color: 'var(--orange)' }}></i>Admin warning</span>
                    <span style={{ color: 'var(--red)', fontWeight: 700 }}>-1 TP per warning</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-clock" style={{ marginRight: 6, color: 'var(--orange)' }}></i>TP reaches 0</span>
                    <span style={{ color: 'var(--orange)', fontWeight: 700 }}>7-day suspension</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><i className="fa-solid fa-ban" style={{ marginRight: 6, color: 'var(--red)' }}></i>Warning while suspended</span>
                    <span style={{ color: 'var(--red)', fontWeight: 700 }}>Permanent ban</span>
                  </div>
                </div>
                <div style={{ marginTop: 12, padding: '8px 12px', background: 'rgba(0,240,255,0.05)', borderRadius: 8, fontSize: 11, color: 'var(--cyber-cyan)' }}>
                  <i className="fa-solid fa-gavel" style={{ marginRight: 6 }}></i>
                  You can appeal warnings from your <strong>Profile → Warning History</strong>. Banned or suspended users can appeal from the login screen.
                </div>
              </div>
            </div>
          )}

          {/* CONTACT TAB */}
          {tab === 'contact' && (
            <div>
              {submitted ? (
                <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                  <i className="fa-solid fa-circle-check" style={{ fontSize: 48, color: 'var(--green)', marginBottom: 16, display: 'block' }}></i>
                  <h3 style={{ color: 'white', marginBottom: 8 }}>Ticket Submitted</h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>An admin will review your request and respond accordingly. Thank you for reaching out.</p>
                  <button onClick={() => setSubmitted(false)} style={{ marginTop: 16, padding: '8px 20px', background: 'rgba(0,240,255,0.1)', border: '1px solid var(--cyber-cyan)', borderRadius: 8, color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                    Submit Another
                  </button>
                </div>
              ) : (
                <>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
                    Having a problem with the system or your account? Send a message to our admin team and we'll get back to you.
                  </p>
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, fontWeight: 700, display: 'block', marginBottom: 6 }}>CATEGORY</label>
                    <select value={ticketCategory} onChange={e => setTicketCategory(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}>
                      <option>General Question</option>
                      <option>Account Issue</option>
                      <option>Bug Report</option>
                      <option>Circle Problem</option>
                      <option>Deletion Appeal</option>
                      <option>Other</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: 20 }}>
                    <label style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, fontWeight: 700, display: 'block', marginBottom: 6 }}>MESSAGE</label>
                    <textarea value={ticketMessage} onChange={e => setTicketMessage(e.target.value)}
                      placeholder="Describe your issue or question in detail..."
                      rows={5}
                      style={{ width: '100%', padding: '10px 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13, outline: 'none', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit' }} />
                  </div>
                  <button onClick={submitTicket} disabled={submitting || !ticketMessage.trim()}
                    style={{ width: '100%', padding: '12px 0', background: ticketMessage.trim() ? 'rgba(0,240,255,0.15)' : 'rgba(255,255,255,0.04)', border: `1px solid ${ticketMessage.trim() ? 'var(--cyber-cyan)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, color: ticketMessage.trim() ? 'var(--cyber-cyan)' : 'var(--text-muted)', cursor: ticketMessage.trim() ? 'pointer' : 'default', fontSize: 13, fontWeight: 700 }}>
                    {submitting ? <><i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }}></i>Submitting...</> : <><i className="fa-solid fa-paper-plane" style={{ marginRight: 8 }}></i>Submit Ticket</>}
                  </button>
                </>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
