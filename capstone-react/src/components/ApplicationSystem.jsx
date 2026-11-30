import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { getApiUrl } from '../lib/api';

export function ApplicationStatusLabel(status, phase2Result) {
  if (status === 'phase2') return phase2Result ? (phase2Result === 'accepted' ? 'Accepted' : 'Rejected') : 'Phase 2 - Live Screening';
  const map = { pending: 'Under Review', accepted: 'Accepted', rejected: 'Rejected' };
  return map[status] || status;
}

export function ApplicationStatusColor(status, phase2Result) {
  if (status === 'phase2' && !phase2Result) return 'var(--cyber-yellow)';
  if (status === 'accepted' || phase2Result === 'accepted') return 'var(--green)';
  if (status === 'rejected' || phase2Result === 'rejected') return 'var(--red)';
  return 'var(--text-muted)';
}

// Fetch application_questions along with normalized application_question_options
export async function fetchQuestionsWithOptions(applicationIds) {
  const ids = (applicationIds || []).filter(Boolean);
  if (!ids.length) return [];
  const { data: qData } = await supabase
    .from('application_questions')
    .select('*')
    .in('application_id', ids)
    .order('order_index');
  const questions = qData || [];
  if (!questions.length) return [];
  const qIds = questions.map(q => q.id);
  const { data: optData } = await supabase
    .from('application_question_options')
    .select('question_id, option_text, display_order')
    .in('question_id', qIds)
    .order('display_order');
  const optsByQ = {};
  (optData || []).forEach(o => {
    if (!optsByQ[o.question_id]) optsByQ[o.question_id] = [];
    optsByQ[o.question_id].push(o.option_text);
  });
  return questions.map(q => ({ ...q, options: optsByQ[q.id] || [] }));
}

async function syncQuestionOptions(questionId, options) {
  await supabase.from('application_question_options').delete().eq('question_id', questionId);
  const clean = (options || []).map(o => String(o).trim()).filter(Boolean);
  if (clean.length > 0) {
    await supabase.from('application_question_options').insert(
      clean.map((option_text, display_order) => ({ question_id: questionId, option_text, display_order }))
    );
  }
}

const isAppDeadlinePassed = (app) => Boolean(app?.deadline && new Date(app.deadline) < new Date());

// -- Application FORM BUILDER (leader side) --------------------------------------
// Now supports multiple named Applications per circle
export function ApplicationFormBuilder({ comm, onToggle }) {
  const [Applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [newForm, setNewForm] = useState({ title: '', description: '', type: 'external', post_to_feed: false, deadline: '' });
  const [newQuestions, setNewQuestions] = useState([]); // questions for the new Application being created
  const [questions, setQuestions] = useState([]);
  const [saving, setSaving] = useState(false);

  const loadApplications = useCallback(async () => {
    const { data } = await supabase.from('applications')
      .select('*, application_submissions(count)')
      .eq('community_id', comm.id)
      .order('created_at', { ascending: false });
    const rows = data || [];
    const expiredOpenIds = rows.filter(a => a.is_open && isAppDeadlinePassed(a)).map(a => a.id);
    if (expiredOpenIds.length > 0) {
      supabase.from('applications').update({ is_open: false }).in('id', expiredOpenIds).then(() => {});
    }
    setApplications(rows.map(a => (a.is_open && isAppDeadlinePassed(a) ? { ...a, is_open: false } : a)));
    setLoading(false);
  }, [comm.id]);

  useEffect(() => { loadApplications(); }, [loadApplications]);

  const loadQuestions = useCallback(async (ApplicationId) => {
    const data = await fetchQuestionsWithOptions([ApplicationId]);
    setQuestions(data);
  }, []);

  useEffect(() => {
    if (selectedApplication) loadQuestions(selectedApplication.id);
  }, [selectedApplication, loadQuestions]);

  const createApplication = async () => {
    if (!newForm.title.trim()) return;
    setCreating(true);
    const { data, error } = await supabase.from('applications').insert([{
      community_id: comm.id,
      title: newForm.title.trim(),
      description: newForm.description.trim(),
      type: newForm.type,
      post_to_feed: newForm.post_to_feed,
      is_open: true,
      created_by: comm.creator_id,
      deadline: newForm.deadline ? new Date(newForm.deadline).toISOString() : null,
    }]).select().single();

    if (!error && data) {
      // Post announcement based on type
      if (newForm.type === 'external') {
        // Always post to circle announcements
        await supabase.from('announcements').insert([{
          author_id: comm.creator_id,
          title: 'Application Open - ' + data.title,
          content: (newForm.description || 'Applications are now open. Click Apply Now to submit your application.'),
          post_type: 'announcement',
          community_id: comm.id,
        }]);
        // Optionally post to home feed
        if (newForm.post_to_feed) {
          await supabase.from('announcements').insert([{
            author_id: comm.creator_id,
            title: 'Application Open - ' + data.title + ' (' + comm.name + ')',
            content: comm.name + ' is now accepting applications for: ' + data.title + '. Visit the circle to apply.',
            post_type: 'thread',
            community_id: comm.id,
            cross_posted_from: comm.id,
          }]);
        }
      } else {
        // Internal — post only to circle announcements
        await supabase.from('announcements').insert([{
          author_id: comm.creator_id,
          title: 'Internal Application Open - ' + data.title,
          content: (newForm.description || 'An internal Application is now open for current members. Click Apply Now to participate.'),
          post_type: 'announcement',
          community_id: comm.id,
        }]);
      }
      // Save questions + normalized options for this Application
      for (let i = 0; i < newQuestions.length; i++) {
        const q = newQuestions[i];
        if (!q.question.trim()) continue;
        const { data: qRow } = await supabase.from('application_questions').insert([{
          application_id: data.id,
          question: q.question.trim(),
          type: q.type,
          order_index: i,
        }]).select('id').single();
        if (qRow?.id && q.type === 'choice') {
          await syncQuestionOptions(qRow.id, q.options);
        }
      }
      // Also update community application_enabled flag
      await supabase.from('communities').update({
        application_enabled: true,
        internal_application: newForm.type === 'internal',
      }).eq('id', comm.id);
      onToggle(true);
      setNewForm({ title: '', description: '', type: 'external', post_to_feed: false });
      setNewQuestions([]);
      await loadApplications();
    }
    setCreating(false);
  };

  const toggleApplicationOpen = async (aud) => {
    if (!aud.is_open && isAppDeadlinePassed(aud)) {
      alert('This application has passed its deadline and cannot be reopened.');
      return;
    }
    await supabase.from('applications').update({ is_open: !aud.is_open }).eq('id', aud.id);
    setSelectedApplication(prev => prev?.id === aud.id ? { ...prev, is_open: !aud.is_open } : prev);
    loadApplications();
  };

  const deleteApplication = async (id) => {
    if (!confirm('Delete this Application and all its applications?')) return;
    await supabase.from('applications').delete().eq('id', id);
    if (selectedApplication?.id === id) setSelectedApplication(null);
    loadApplications();
  };

  const addNewQuestion = () => {
    setNewQuestions(prev => [...prev, { id: 'nq_' + Date.now(), question: '', type: 'text', options: [] }]);
  };

  const updateNewQuestion = (idx, field, value) => {
    setNewQuestions(prev => prev.map((q, i) => i === idx ? { ...q, [field]: value } : q));
  };

  const removeNewQuestion = (idx) => {
    setNewQuestions(prev => prev.filter((_, i) => i !== idx));
  };

  const addQuestion = () => {
    setQuestions(prev => [...prev, {
      id: 'new_' + Date.now(), application_id: selectedApplication.id,
      question: '', type: 'text', options: [], order_index: prev.length, _new: true
    }]);
  };

  const updateQuestion = (idx, field, value) => {
    setQuestions(prev => prev.map((q, i) => i === idx ? { ...q, [field]: value } : q));
  };

  const removeQuestion = async (idx) => {
    const q = questions[idx];
    if (!q._new) await supabase.from('application_questions').delete().eq('id', q.id);
    setQuestions(prev => prev.filter((_, i) => i !== idx));
  };

  const saveQuestions = async () => {
    setSaving(true);
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question.trim()) continue;
      const payload = {
        application_id: selectedApplication.id,
        question: q.question.trim(),
        type: q.type,
        order_index: i,
      };
      if (q._new) {
        const { data: inserted } = await supabase.from('application_questions').insert([payload]).select('id').single();
        if (inserted?.id) {
          await syncQuestionOptions(inserted.id, q.type === 'choice' ? q.options : []);
        }
      } else {
        await supabase.from('application_questions').update(payload).eq('id', q.id);
        await syncQuestionOptions(q.id, q.type === 'choice' ? q.options : []);
      }
    }
    await loadQuestions(selectedApplication.id);
    setSaving(false);
  };

  if (loading) return <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading Applications...</p>;

  // -- DETAIL VIEW (selected Application) --
  if (selectedApplication) {
    return (
      <div className="Application-builder">
        <button onClick={() => setSelectedApplication(null)}
          style={{ background: 'none', border: 'none', color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 12, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
          <i className="fa-solid fa-arrow-left"></i> Back to all Applications
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>{selectedApplication.title}</div>
            <div style={{ fontSize: 11, color: selectedApplication.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--cyber-cyan)', marginTop: 4 }}>
              <i className={selectedApplication.type === 'internal' ? 'fa-solid fa-lock' : 'fa-solid fa-globe'} style={{ marginRight: 5 }}></i>
              {selectedApplication.type === 'internal' ? 'Internal (Members Only)' : 'External (Open to All)'}
              {selectedApplication.type === 'external' && selectedApplication.post_to_feed && (
                <span style={{ marginLeft: 8, color: 'var(--green)', fontSize: 10 }}>
                  <i className="fa-solid fa-bullhorn" style={{ marginRight: 4 }}></i>Posted to Home Feed
                </span>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="adm-btn" onClick={() => toggleApplicationOpen(selectedApplication)}
              style={{ color: selectedApplication.is_open ? 'var(--green)' : 'var(--text-muted)', borderColor: selectedApplication.is_open ? 'var(--green)' : '#333' }}>
              <i className={selectedApplication.is_open ? 'fa-solid fa-door-open' : 'fa-solid fa-door-closed'}></i>
              {selectedApplication.is_open ? 'Open' : 'Closed'}
            </button>
            <button className="adm-btn reject" onClick={() => deleteApplication(selectedApplication.id)}>
              <i className="fa-solid fa-trash"></i>
            </button>
          </div>
        </div>

        <div className="Application-section-label">
          <span>Questions</span>
          <button className="adm-btn approve" onClick={addQuestion} style={{ fontSize: 11 }}>
            <i className="fa-solid fa-plus"></i> Add
          </button>
        </div>

        {questions.length === 0 && (
          <p style={{ color: 'var(--text-muted)', fontSize: 12, padding: '12px 0' }}>No questions yet. Add one to get started.</p>
        )}
        {questions.map((q, idx) => (
          <div key={q.id} className="question-card">
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input className="question-input" placeholder={'Question ' + (idx + 1)}
                value={q.question} onChange={e => updateQuestion(idx, 'question', e.target.value)} />
              <select className="question-type-select" value={q.type}
                onChange={e => updateQuestion(idx, 'type', e.target.value)}>
                <option value="text">Text</option>
                <option value="choice">Multiple Choice</option>
                <option value="file">File Upload</option>
              </select>
              <button className="question-remove-btn" onClick={() => removeQuestion(idx)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            {q.type === 'choice' && (
              <div className="choice-options">
                {(q.options || []).map((opt, oi) => (
                  <div key={oi} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <input className="question-input" placeholder={'Option ' + (oi + 1)} value={opt}
                      onChange={e => { const opts = [...(q.options || [])]; opts[oi] = e.target.value; updateQuestion(idx, 'options', opts); }} />
                    <button className="question-remove-btn" onClick={() => {
                      updateQuestion(idx, 'options', (q.options || []).filter((_, i) => i !== oi));
                    }}><i className="fa-solid fa-xmark"></i></button>
                  </div>
                ))}
                <button style={{ fontSize: 11, color: 'var(--cyber-cyan)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0' }}
                  onClick={() => updateQuestion(idx, 'options', [...(q.options || []), ''])}>
                  <i className="fa-solid fa-plus" style={{ marginRight: 5 }}></i>Add Option
                </button>
              </div>
            )}
          </div>
        ))}
        {questions.length > 0 && (
          <button className="cyber-btn" onClick={saveQuestions} disabled={saving} style={{ marginTop: 12, width: '100%' }}>
            {saving ? 'Saving...' : <><i className="fa-solid fa-floppy-disk" style={{ marginRight: 6 }}></i>Save Questions</>}
          </button>
        )}
      </div>
    );
  }

  // -- LIST VIEW --
  return (
    <div className="Application-builder">
      {/* Create new Application form */}
      <div style={{ background: 'rgba(0,240,255,0.04)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--cyber-cyan)', marginBottom: 12 }}>
          <i className="fa-solid fa-plus" style={{ marginRight: 8 }}></i>Create New Application
        </div>
        <div className="input-group" style={{ marginBottom: 10 }}>
          <label>Application TITLE</label>
          <input className="question-input" style={{ width: '100%' }}
            placeholder="e.g. Vice Leader, Dancer, Vocalist..."
            value={newForm.title}
            onChange={e => setNewForm(f => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="input-group" style={{ marginBottom: 10 }}>
          <label>DESCRIPTION (optional)</label>
          <textarea style={{ width: '100%', background: '#000', border: '1px solid #333', padding: 10, color: 'white', borderRadius: 6, fontFamily: 'inherit', fontSize: 12, outline: 'none', height: 60, resize: 'none' }}
            placeholder="What is this Application for?"
            value={newForm.description}
            onChange={e => setNewForm(f => ({ ...f, description: e.target.value }))} />
        </div>
        <div className="input-group" style={{ marginBottom: 12 }}>
          <label>DEADLINE (optional)</label>
          <input type="datetime-local"
            style={{ width: '100%', background: '#000', border: '1px solid #333', padding: '8px 10px', color: 'white', borderRadius: 6, fontFamily: 'inherit', fontSize: 12, outline: 'none', colorScheme: 'dark' }}
            value={newForm.deadline}
            onChange={e => setNewForm(f => ({ ...f, deadline: e.target.value }))} />
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
            Applications submitted after this date will no longer be accepted.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <button onClick={() => setNewForm(f => ({ ...f, type: 'external' }))}
            style={{ flex: 1, padding: '10px 14px', borderRadius: 8, border: '1px solid', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, transition: '0.2s',
              background: newForm.type === 'external' ? 'rgba(0,240,255,0.12)' : 'transparent',
              borderColor: newForm.type === 'external' ? 'var(--cyber-cyan)' : '#333',
              color: newForm.type === 'external' ? 'var(--cyber-cyan)' : 'var(--text-muted)' }}>
            <i className="fa-solid fa-globe" style={{ marginRight: 6 }}></i>External
            <div style={{ fontSize: 10, fontWeight: 400, marginTop: 3, opacity: 0.8 }}>Open to all students</div>
          </button>
          <button onClick={() => setNewForm(f => ({ ...f, type: 'internal' }))}
            style={{ flex: 1, padding: '10px 14px', borderRadius: 8, border: '1px solid', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, transition: '0.2s',
              background: newForm.type === 'internal' ? 'rgba(252,238,10,0.1)' : 'transparent',
              borderColor: newForm.type === 'internal' ? 'var(--cyber-yellow)' : '#333',
              color: newForm.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--text-muted)' }}>
            <i className="fa-solid fa-lock" style={{ marginRight: 6 }}></i>Internal
            <div style={{ fontSize: 10, fontWeight: 400, marginTop: 3, opacity: 0.8 }}>Members only</div>
          </button>
        </div>
        {newForm.type === 'external' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, padding: '10px 12px', background: 'rgba(62,207,142,0.05)', border: '1px solid rgba(62,207,142,0.2)', borderRadius: 8 }}>
            <button className={'toggle-btn ' + (newForm.post_to_feed ? 'on' : '')}
              onClick={() => setNewForm(f => ({ ...f, post_to_feed: !f.post_to_feed }))}>
              <span className="toggle-knob"></span>
            </button>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--green)' }}>
                <i className="fa-solid fa-bullhorn" style={{ marginRight: 6 }}></i>Post to Campus Home Feed
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                Announce this application in the Threads section of the campus home feed so all students can discover and apply
              </div>
            </div>
          </div>
        )}
        {/* -- QUESTION BUILDER -- */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 14, paddingTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: 1 }}>
              <i className="fa-solid fa-list-check" style={{ marginRight: 7, color: 'var(--cyber-cyan)' }}></i>
              Application QUESTIONS
            </div>
            <button className="adm-btn approve" onClick={addNewQuestion} style={{ fontSize: 11 }}>
              <i className="fa-solid fa-plus"></i> Add Question
            </button>
          </div>

          {newQuestions.length === 0 && (
            <p style={{ fontSize: 11, color: 'var(--text-muted)', padding: '8px 0' }}>
              No questions yet — applicants can still submit. Add questions to collect specific info.
            </p>
          )}

          {newQuestions.map((q, idx) => (
            <div key={q.id} className="question-card">
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <input className="question-input" placeholder={'Question ' + (idx + 1) + ' — e.g. What is your name?'}
                  value={q.question}
                  onChange={e => updateNewQuestion(idx, 'question', e.target.value)}
                  style={{ flex: 1 }} />
                <select className="question-type-select" value={q.type}
                  onChange={e => updateNewQuestion(idx, 'type', e.target.value)}>
                  <option value="text">Essay / Text</option>
                  <option value="choice">Multiple Choice</option>
                  <option value="file">File Upload</option>
                </select>
                <button className="question-remove-btn" onClick={() => removeNewQuestion(idx)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              {q.type === 'choice' && (
                <div className="choice-options">
                  {(q.options || []).map((opt, oi) => (
                    <div key={oi} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                      <input className="question-input" placeholder={'Option ' + (oi + 1)} value={opt}
                        onChange={e => {
                          const opts = [...(q.options || [])];
                          opts[oi] = e.target.value;
                          updateNewQuestion(idx, 'options', opts);
                        }} />
                      <button className="question-remove-btn"
                        onClick={() => updateNewQuestion(idx, 'options', (q.options || []).filter((_, i) => i !== oi))}>
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    </div>
                  ))}
                  <button style={{ fontSize: 11, color: 'var(--cyber-cyan)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0' }}
                    onClick={() => updateNewQuestion(idx, 'options', [...(q.options || []), ''])}>
                    <i className="fa-solid fa-plus" style={{ marginRight: 5 }}></i>Add Option
                  </button>
                </div>
              )}

              {q.type === 'file' && (
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  <i className="fa-solid fa-paperclip" style={{ marginRight: 5 }}></i>
                  Applicant will upload a file for this question.
                </p>
              )}

              {q.type === 'text' && (
                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  <i className="fa-solid fa-pen-to-square" style={{ marginRight: 5 }}></i>
                  Applicant will write a text/essay answer.
                </p>
              )}
            </div>
          ))}
        </div>

        <button className="cyber-btn" onClick={createApplication} disabled={creating || !newForm.title.trim()} style={{ width: '100%', marginTop: 14 }}>
          {creating ? 'Creating...' : <><i className="fa-solid fa-microphone" style={{ marginRight: 6 }}></i>Create Application</>}
        </button>
      </div>

      {/* Application list */}
      <div className="Application-section-label">
        <span>All Applications ({Applications.length})</span>
      </div>
      {Applications.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 12, padding: '12px 0' }}>No Applications yet. Create one above.</p>
      ) : (
        Applications.map(aud => {
          const count = aud.application_submissions?.[0]?.count || 0;
          return (
            <div key={aud.id} className="Application-response-row" onClick={() => setSelectedApplication(aud)}
              style={{ cursor: 'pointer' }}>
              <div style={{ width: 38, height: 38, borderRadius: '50%', background: aud.type === 'internal' ? 'rgba(252,238,10,0.15)' : 'rgba(0,240,255,0.15)', border: '1px solid ' + (aud.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--cyber-cyan)'), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: aud.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--cyber-cyan)', flexShrink: 0 }}>
                <i className={aud.type === 'internal' ? 'fa-solid fa-lock' : 'fa-solid fa-globe'}></i>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{aud.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {aud.type === 'internal' ? 'Internal' : 'External'} · {count} applicant{count !== 1 ? 's' : ''}
                  {aud.type === 'external' && aud.post_to_feed && <span style={{ marginLeft: 8, color: 'var(--green)' }}><i className="fa-solid fa-bullhorn" style={{ marginRight: 3 }}></i>On feed</span>}
                </div>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20, color: aud.is_open ? 'var(--green)' : 'var(--text-muted)', border: '1px solid ' + (aud.is_open ? 'var(--green)' : '#333'), background: aud.is_open ? 'rgba(62,207,142,0.08)' : 'transparent' }}>
                {aud.is_open ? 'OPEN' : 'CLOSED'}
              </span>
              <i className="fa-solid fa-chevron-right" style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 8 }}></i>
            </div>
          );
        })
      )}
    </div>
  );
}

// -- Application APPLICATION FORM (applicant side) --------------------------------
// Now accepts an Application object with application_id
export function ApplicationApplicationForm({ comm, Application, appTitle, applicantId, onSubmitted, onCancel }) {
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [availableApps, setAvailableApps] = useState([]);
  const [selectedApp, setSelectedApp] = useState(Application || null);
  const [existingSubmissions, setExistingSubmissions] = useState({});

  // activeApp = the specific application passed in (e.g. from an announcement),
  // or the one the applicant picks from the list below
  const activeApp = Application || selectedApp;

  useEffect(() => {
    const subsPromise = applicantId
      ? supabase
          .from('application_submissions')
          .select('id, application_id, status, phase2_result, submitted_at')
          .eq('applicant_id', applicantId)
          .in('status', ['pending', 'phase2', 'accepted'])
      : Promise.resolve({ data: [] });

    if (Application?.id) {
      // A specific application was provided — check existing submission + load questions
      Promise.all([
        fetchQuestionsWithOptions([Application.id]),
        subsPromise,
      ]).then(([data, subsRes]) => {
        const map = {};
        (subsRes.data || []).forEach(s => { map[s.application_id] = s; });
        setExistingSubmissions(map);
        setQuestions(data);
        setLoading(false);
      });
      return;
    }
    // No specific application — fetch the open ones for this circle so the applicant can choose
    Promise.all([
      supabase.from('applications')
        .select('*').eq('community_id', comm.id).eq('is_open', true)
        .order('created_at', { ascending: false }),
      applicantId
        ? supabase.from('memberships').select('id').eq('community_id', comm.id).eq('user_id', applicantId).eq('status', 'active').maybeSingle()
        : Promise.resolve({ data: null }),
      subsPromise,
    ]).then(([{ data }, { data: membership }, subsRes]) => {
      const map = {};
      (subsRes.data || []).forEach(s => { map[s.application_id] = s; });
      setExistingSubmissions(map);

      const expiredOpenIds = (data || []).filter(a => a.is_open && isAppDeadlinePassed(a)).map(a => a.id);
      if (expiredOpenIds.length > 0) {
        supabase.from('applications').update({ is_open: false }).in('id', expiredOpenIds).then(() => {});
      }

      const isMember = Boolean(membership?.id);
      // Only offer applications whose deadline hasn't passed and that match the user's membership status
      const open = (data || []).filter(a => {
        if (isAppDeadlinePassed(a)) return false;
        if (!isMember && a.type === 'internal') return false;
        return true;
      });
      setAvailableApps(open);
      // Pre-select by title if provided (user clicked APPLY NOW on a specific announcement)
      const normalizedTitle = appTitle?.trim().toLowerCase();
      const byTitle = normalizedTitle ? open.find(a => a.title?.trim().toLowerCase() === normalizedTitle) : null;
      const target = byTitle || (open.length === 1 ? open[0] : null);
      if (target) {
        setSelectedApp(target);
        fetchQuestionsWithOptions([target.id])
          .then((qData) => { setQuestions(qData); setLoading(false); });
      } else {
        setLoading(false);
      }
    });
  }, [comm.id, Application, appTitle, applicantId]);

  const pickApp = (app) => {
    setSelectedApp(app);
    setAnswers({});
    setFileErrors({});
    setUploadedNames({});
    setQuestions([]);
    setLoading(true);
    fetchQuestionsWithOptions([app.id])
      .then((data) => { setQuestions(data); setLoading(false); });
  };

  const [uploadingFiles, setUploadingFiles] = useState({});
  const [fileErrors, setFileErrors] = useState({});
  const [uploadedNames, setUploadedNames] = useState({});

  const handleFileUpload = async (questionId, file) => {
    if (file.size > 20 * 1024 * 1024) {
      setFileErrors(prev => ({ ...prev, [questionId]: 'File is too large (max 20 MB).' }));
      return;
    }

    setUploadingFiles(prev => ({ ...prev, [questionId]: true }));
    setFileErrors(prev => ({ ...prev, [questionId]: '' }));

    try {
      const res = await fetch(getApiUrl('/api/upload'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get-application-upload-url',
          commId: comm.id,
          applicantId,
          questionId,
          fileName: file.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.path) {
        throw new Error(data.error || 'Could not prepare file upload.');
      }

      const { error: upErr } = await supabase.storage
        .from('application-files')
        .uploadToSignedUrl(data.path, data.token, file);

      if (upErr) throw upErr;

      setAnswers(prev => ({ ...prev, [questionId]: data.publicUrl }));
      setUploadedNames(prev => ({ ...prev, [questionId]: file.name }));
    } catch (err) {
      console.error('[APPLICATION UPLOAD]', err);
      setAnswers(prev => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      setFileErrors(prev => ({
        ...prev,
        [questionId]: err?.message || 'File upload failed. Please try again.',
      }));
    } finally {
      setUploadingFiles(prev => ({ ...prev, [questionId]: false }));
    }
  };

  const submit = async () => {
    if (!activeApp?.id) { alert('No active application form selected.'); return; }
    if (!activeApp.is_open || isAppDeadlinePassed(activeApp)) {
      alert('This application is closed because the deadline has passed.');
      return;
    }
    if (Object.values(uploadingFiles).some(Boolean)) {
      alert('Please wait for your file upload to finish.');
      return;
    }
    const failedFiles = questions.filter(q => q.type === 'file' && fileErrors[q.id]);
    if (failedFiles.length > 0) {
      alert('A file failed to upload. Please re-upload it before submitting.');
      return;
    }
    const unanswered = questions.filter(q => q.type !== 'file' && !answers[q.id]?.trim());
    if (unanswered.length > 0) { alert('Please answer all questions.'); return; }
    if (!activeApp?.id) { alert('No active application form selected.'); return; }
    setSubmitting(true);

    // Server-side duplicate check — look up community's application IDs
    const { data: commApps } = await supabase.from('applications').select('id').eq('community_id', comm.id);
    const commAppIds = (commApps || []).map(a => a.id);
    const dupQuery = supabase
      .from('application_submissions')
      .select('id, status')
      .eq('applicant_id', applicantId)
      .in('status', ['pending', 'phase2']);
    if (activeApp?.id) dupQuery.eq('application_id', activeApp.id);
    else if (commAppIds.length) dupQuery.in('application_id', commAppIds);
    const { data: existing } = await dupQuery.maybeSingle();
    if (existing) {
      const label = { pending: 'Under Review', phase2: 'in Phase 2 screening', accepted: 'already accepted' }[existing.status] || existing.status;
      alert(`You already have an application for this circle that is currently ${label}. You cannot apply again.`);
      setSubmitting(false);
      return;
    }
    const { data: subRow, error } = await supabase.from('application_submissions').insert([{
      application_id: activeApp.id,
      applicant_id: applicantId,
      status: 'pending',
    }]).select('id').single();

    if (!error && subRow?.id) {
      const answerRows = questions
        .filter(q => answers[q.id] !== undefined && String(answers[q.id]).trim() !== '')
        .map(q => ({
          submission_id: subRow.id,
          question_id: q.id,
          answer_text: String(answers[q.id]),
        }));
      if (answerRows.length > 0) {
        const { error: ansErr } = await supabase.from('application_answers').insert(answerRows);
        if (ansErr) {
          setSubmitting(false);
          alert('Failed to save answers. Please try again.');
          return;
        }
      }
    }

    setSubmitting(false);
    if (!error) onSubmitted();
    else alert('Failed to submit. Please try again.');
  };

  if (loading && !activeApp) return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-box" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading form...</div>
      </div>
    </div>
  );

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-box" style={{ maxWidth: 520, maxHeight: '85vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <h3><i className="fa-solid fa-microphone" style={{ marginRight: 8 }}></i>
          {activeApp ? activeApp.title : 'Apply to ' + comm.name}
        </h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 20, marginTop: -10 }}>
          {activeApp?.description || 'Fill out the form below. The circle leader will review your application.'}
        </p>

        {/* Application picker — only when no specific application was passed in and there are several open ones */}
        {!Application && availableApps.length > 1 && !selectedApp && (
          <>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', fontWeight: 700, marginBottom: 10 }}>
              Choose which application to submit
            </div>
            {availableApps.map(app => {
              const applied = existingSubmissions[app.id];
              return (
                <div key={app.id} className="Application-response-row" onClick={() => pickApp(app)} style={{ cursor: 'pointer', overflow: 'hidden', width: '100%', boxSizing: 'border-box' }}>
                  <div style={{ width: 38, height: 38, borderRadius: '50%', background: app.type === 'internal' ? 'rgba(252,238,10,0.15)' : 'rgba(0,240,255,0.15)', border: '1px solid ' + (app.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--cyber-cyan)'), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: app.type === 'internal' ? 'var(--cyber-yellow)' : 'var(--cyber-cyan)', flexShrink: 0 }}>
                    <i className={app.type === 'internal' ? 'fa-solid fa-lock' : 'fa-solid fa-globe'}></i>
                  </div>
                  <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.title}</div>
                    {app.description && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.description}</div>}
                  </div>
                  {applied && (
                    <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 12, color: 'var(--cyber-cyan)', border: '1px solid var(--cyber-cyan)', background: 'rgba(0,240,255,0.1)', flexShrink: 0 }}>
                      Already Applied
                    </span>
                  )}
                  <i className="fa-solid fa-chevron-right" style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 8, flexShrink: 0 }}></i>
                </div>
              );
            })}
            <button className="cyber-btn secondary" onClick={onCancel} style={{ width: '100%', marginTop: 16 }}>Cancel</button>
          </>
        )}

        {/* No open applications */}
        {!Application && availableApps.length === 0 && !selectedApp && (
          <div style={{ textAlign: 'center', padding: 16 }}>
            <i className="fa-solid fa-circle-info" style={{ fontSize: 26, color: 'var(--text-muted)', marginBottom: 10, display: 'block' }}></i>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>There are no open applications for {comm.name} right now. Check back later.</p>
            <button className="cyber-btn secondary" onClick={onCancel} style={{ marginTop: 16 }}>Close</button>
          </div>
        )}

        {/* Question form — shown once an application is resolved (passed in or picked) */}
        {activeApp && (() => {
          const existingSub = existingSubmissions[activeApp.id];
          if (existingSub) {
            const statusColor = ApplicationStatusColor(existingSub.status, existingSub.phase2_result);
            const statusLabel = ApplicationStatusLabel(existingSub.status, existingSub.phase2_result);
            return (
              <div style={{ textAlign: 'center', padding: '16px 8px' }}>
                <div style={{
                  width: 52, height: 52, borderRadius: '50%', margin: '0 auto 14px',
                  background: `${statusColor}15`, border: `1px solid ${statusColor}55`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <i className="fa-solid fa-circle-check" style={{ fontSize: 24, color: statusColor }}></i>
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                  Already Applied
                </div>
                <div style={{
                  display: 'inline-block', fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 20,
                  color: statusColor, border: `1px solid ${statusColor}`, background: `${statusColor}15`,
                  marginBottom: 12,
                }}>
                  {statusLabel}
                </div>
                <p style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
                  You have already submitted an application for <strong style={{ color: 'var(--text-primary)' }}>{activeApp.title}</strong>.
                  {existingSub.submitted_at ? ` (Submitted ${new Date(existingSub.submitted_at).toLocaleDateString()})` : ''}
                </p>
                <button className="cyber-btn secondary" onClick={onCancel} style={{ width: '100%' }}>
                  Close
                </button>
              </div>
            );
          }
          const deadlinePassed = isAppDeadlinePassed(activeApp);
          const isClosed = !activeApp.is_open || deadlinePassed;
          if (isClosed) {
            return (
              <div style={{ textAlign: 'center', padding: '16px 8px' }}>
                <div style={{
                  width: 52, height: 52, borderRadius: '50%', margin: '0 auto 14px',
                  background: 'rgba(247,95,95,0.1)', border: '1px solid rgba(247,95,95,0.35)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <i className="fa-solid fa-door-closed" style={{ fontSize: 22, color: 'var(--red)' }}></i>
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--red)', marginBottom: 6 }}>
                  Application Closed
                </div>
                <p style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
                  {deadlinePassed && activeApp.deadline
                    ? `The deadline for "${activeApp.title}" passed on ${new Date(activeApp.deadline).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })} at ${new Date(activeApp.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                    : `"${activeApp.title}" is no longer accepting applications.`}
                </p>
                <button className="cyber-btn secondary" onClick={onCancel} style={{ width: '100%' }}>
                  Close
                </button>
              </div>
            );
          }
          return (
          <>
            {activeApp.deadline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, marginBottom: 16,
                background: 'rgba(252,238,10,0.07)',
                border: '1px solid rgba(252,238,10,0.3)' }}>
                <i className="fa-solid fa-clock" style={{ color: 'var(--cyber-yellow)', fontSize: 13 }}></i>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--cyber-yellow)' }}>
                    Deadline
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                    {new Date(activeApp.deadline).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })}
                    {' at '}
                    {new Date(activeApp.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            )}
            {loading ? (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading questions...</p>
            ) : (
              <>
                {questions.length === 0 && (
                  <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 20 }}>
                    No questions set yet. You can still submit your application.
                  </p>
                )}
                {questions.map(q => (
                  <div key={q.id} className="input-group">
                    <label>{q.question}</label>
                    {q.type === 'text' && (
                      <textarea style={{ width: '100%', background: '#000', border: '1px solid #333', padding: 12, color: 'white', borderRadius: 6, fontFamily: 'inherit', fontSize: 13, outline: 'none', height: 80, resize: 'none' }}
                        placeholder="Your answer..."
                        value={answers[q.id] || ''}
                        onChange={e => setAnswers(prev => ({ ...prev, [q.id]: e.target.value }))} />
                    )}
                    {q.type === 'choice' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                        {(q.options || []).map((opt, i) => (
                          <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'white' }}>
                            <input type="radio" name={q.id} value={opt}
                              checked={answers[q.id] === opt}
                              onChange={() => setAnswers(prev => ({ ...prev, [q.id]: opt }))} />
                            {opt}
                          </label>
                        ))}
                      </div>
                    )}
                    {q.type === 'file' && (
                      <div>
                        <input type="file" style={{ color: 'var(--text-muted)', fontSize: 12 }}
                          disabled={!!uploadingFiles[q.id]}
                          onChange={e => e.target.files[0] && handleFileUpload(q.id, e.target.files[0])} />
                        {uploadingFiles[q.id] && (
                          <p style={{ fontSize: 11, color: 'var(--cyber-cyan)', marginTop: 4 }}>
                            <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 4 }}></i>Uploading file...
                          </p>
                        )}
                        {!uploadingFiles[q.id] && answers[q.id] && (
                          <p style={{ fontSize: 11, color: 'var(--green)', marginTop: 4 }}>
                            <i className="fa-solid fa-check" style={{ marginRight: 4 }}></i>
                            File uploaded{uploadedNames[q.id] ? `: ${uploadedNames[q.id]}` : ''}
                          </p>
                        )}
                        {fileErrors[q.id] && (
                          <p style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>
                            <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 4 }}></i>
                            {fileErrors[q.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div className="modal-actions">
                  <button className="cyber-btn" onClick={submit} disabled={submitting} style={{ flex: 1 }}>
                    {submitting ? 'Submitting...' : <><i className="fa-solid fa-paper-plane" style={{ marginRight: 6 }}></i>Submit Application</>}
                  </button>
                  <button className="cyber-btn secondary" onClick={onCancel} style={{ flex: 1 }}>Cancel</button>
                </div>
              </>
            )}
          </>
          );
        })()}
      </div>
    </div>
  );
}

// -- Application REVIEW PANEL (leader side) --------------------------------------
export function ApplicationReviewPanel({ comm }) {
  const [responses, setResponses] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [phase2Details, setPhase2Details] = useState('');
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    const { data: commApps } = await supabase
      .from('applications')
      .select('id, title')
      .eq('community_id', comm.id);
    const appList = commApps || [];
    const appIds = appList.map(a => a.id);
    if (!appIds.length) {
      setResponses([]);
      setQuestions([]);
      setLoading(false);
      return;
    }

    const [rRes, qList] = await Promise.all([
      supabase.from('application_submissions')
        .select('id, application_id, applicant_id, status, submitted_at, feedback, phase2_details, phase2_result, reviewed_at')
        .in('application_id', appIds)
        .order('submitted_at', { ascending: false }),
      fetchQuestionsWithOptions(appIds),
    ]);
    const subs = rRes.data || [];
    if (subs.length > 0) {
      const applicantIds = [...new Set(subs.map(s => s.applicant_id).filter(Boolean))];
      const subIds = subs.map(s => s.id);
      const [accsRes, ansRes] = await Promise.all([
        applicantIds.length ? supabase.from('accounts').select('id, full_name, ctu_id').in('id', applicantIds) : { data: [] },
        supabase.from('application_answers').select('submission_id, question_id, answer_text').in('submission_id', subIds),
      ]);
      const accMap = {};
      (accsRes.data || []).forEach(a => { accMap[a.id] = a; });
      const appMap = {};
      appList.forEach(a => { appMap[a.id] = a; });
      const ansBySub = {};
      (ansRes.data || []).forEach(ans => {
        if (!ansBySub[ans.submission_id]) ansBySub[ans.submission_id] = {};
        ansBySub[ans.submission_id][ans.question_id] = ans.answer_text;
      });
      setResponses(subs.map(s => ({
        ...s,
        answers: ansBySub[s.id] || {},
        accounts: accMap[s.applicant_id] || null,
        Applications: appMap[s.application_id] || null,
      })));
    } else {
      setResponses([]);
    }
    setQuestions(qList);
    setLoading(false);
  }, [comm.id]);

  useEffect(() => { load(); }, [load]);

  const act = async (responseId, status, extra = {}) => {
    setActing(true);
    const update = { status, reviewed_at: new Date().toISOString(), ...extra };
    const { error } = await supabase.from('application_submissions').update(update).eq('id', responseId);
    if (!error) {
      const resp = responses.find(r => r.id === responseId);
      if (status === 'accepted' || extra.phase2_result === 'accepted') {
        if (resp) {
          await supabase.from('memberships').insert([{
            community_id: comm.id, user_id: resp.applicant_id, rank_level: 0, status: 'active'
          }]);
        }
      }
      if (resp?.applicant_id) {
        let message = '';
        const audTitle = resp.Applications?.title || comm.name;
        if (status === 'phase2') message = 'Your Application for "' + audTitle + '" passed Phase 1! Check your application for live screening details.';
        else if (status === 'accepted') message = 'Congratulations! Your Application for "' + audTitle + '" has been accepted.';
        else if (status === 'rejected') message = 'Your application for "' + audTitle + '" was not accepted this time.';
        else if (extra.phase2_result === 'accepted') message = 'Congratulations! You passed the live screening for "' + audTitle + '" and are now a member.';
        else if (extra.phase2_result === 'rejected') message = 'Your live screening for "' + audTitle + '" was not successful this time.';
        if (message) {
          await supabase.from('notifications').insert([{
            user_id: resp.applicant_id, type: 'Application_update', message, link_comm_id: comm.id,
          }]);
        }
      }
      await load();
      setSelected(null);
      setFeedback('');
      setPhase2Details('');
    }
    setActing(false);
  };

  if (loading) return <p style={{ color: 'var(--text-muted)', fontSize: 13, padding: '20px 0' }}>Loading applications...</p>;
  if (responses.length === 0) return <p style={{ color: 'var(--text-muted)', fontSize: 13, padding: '20px 0' }}>No submissions yet.</p>;

  return (
    <div>
      {!selected && responses.map(r => (
        <div key={r.id} className="Application-response-row" onClick={() => setSelected(r)}>
          <div className="member-card-avatar" style={{ width: 38, height: 38, fontSize: 13 }}>
            {r.accounts?.full_name?.[0] || '?'}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{r.accounts?.full_name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {r.accounts?.ctu_id} · {r.Applications?.title || 'General'} · {new Date(r.submitted_at).toLocaleDateString()}
            </div>
          </div>
          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
            color: ApplicationStatusColor(r.status, r.phase2_result),
            border: '1px solid ' + ApplicationStatusColor(r.status, r.phase2_result),
            background: ApplicationStatusColor(r.status, r.phase2_result) + '15' }}>
            {ApplicationStatusLabel(r.status, r.phase2_result)}
          </span>
          <i className="fa-solid fa-chevron-right" style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 8 }}></i>
        </div>
      ))}

      {selected && (
        <div>
          <button onClick={() => setSelected(null)} style={{ background: 'none', border: 'none', color: 'var(--cyber-cyan)', cursor: 'pointer', fontSize: 12, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            <i className="fa-solid fa-arrow-left"></i> Back to list
          </button>
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>{selected.accounts?.full_name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{selected.accounts?.ctu_id} · {selected.Applications?.title || 'General Application'}</div>
          </div>
          <div className="Application-section-label" style={{ marginBottom: 12 }}><span>Submitted Answers</span></div>
          {questions.filter(q => !q.application_id || q.application_id === selected.application_id).map(q => (
            <div key={q.id} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 }}>{q.question}</div>
              {q.type === 'file' ? (
                selected.answers[q.id]
                  ? <a href={selected.answers[q.id]} target="_blank" rel="noreferrer" style={{ color: 'var(--cyber-cyan)', fontSize: 13 }}>
                      <i className="fa-solid fa-file" style={{ marginRight: 6 }}></i>View uploaded file
                    </a>
                  : <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>No file uploaded</span>
              ) : (
                <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--text-primary)' }}>
                  {selected.answers?.[q.id] || '—'}
                </div>
              )}
            </div>
          ))}
          {selected.status === 'phase2' && selected.phase2_details && (
            <div style={{ background: 'rgba(252,238,10,0.05)', border: '1px solid rgba(252,238,10,0.2)', borderRadius: 8, padding: 14, marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--cyber-yellow)', fontWeight: 700, marginBottom: 6 }}>PHASE 2 - LIVE SCREENING DETAILS</div>
              <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{selected.phase2_details}</div>
            </div>
          )}
          {selected.feedback && (
            <div style={{ background: 'rgba(0,240,255,0.05)', border: '1px solid rgba(0,240,255,0.15)', borderRadius: 8, padding: 14, marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--cyber-cyan)', fontWeight: 700, marginBottom: 6 }}>LEADER FEEDBACK</div>
              <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{selected.feedback}</div>
            </div>
          )}
          {(selected.status === 'pending' || (selected.status === 'phase2' && !selected.phase2_result)) && (
            <div style={{ marginTop: 20 }}>
              <div className="input-group">
                <label>{selected.status === 'phase2' ? 'PHASE 2 RESULT MESSAGE (optional)' : 'FEEDBACK (optional)'}</label>
                <textarea style={{ width: '100%', background: '#000', border: '1px solid #333', padding: 10, color: 'white', borderRadius: 6, fontFamily: 'inherit', fontSize: 12, outline: 'none', height: 70, resize: 'none' }}
                  placeholder="Write a message to the applicant..."
                  value={feedback} onChange={e => setFeedback(e.target.value)} />
              </div>
              {selected.status === 'pending' && (
                <div className="input-group">
                  <label>PHASE 2 SCREENING DETAILS (if advancing)</label>
                  <textarea style={{ width: '100%', background: '#000', border: '1px solid #333', padding: 10, color: 'white', borderRadius: 6, fontFamily: 'inherit', fontSize: 12, outline: 'none', height: 70, resize: 'none' }}
                    placeholder="e.g. Live Application on June 5 at 3PM - Room 201"
                    value={phase2Details} onChange={e => setPhase2Details(e.target.value)} />
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {selected.status === 'pending' && phase2Details.trim() && (
                  <button className="adm-btn" style={{ color: 'var(--cyber-yellow)', borderColor: 'var(--cyber-yellow)', background: 'rgba(252,238,10,0.08)' }}
                    disabled={acting}
                    onClick={() => act(selected.id, 'phase2', { phase2_details: phase2Details, feedback })}>
                    <i className="fa-solid fa-arrow-right"></i> Advance to Phase 2
                  </button>
                )}
                <button className="adm-btn approve" disabled={acting}
                  onClick={() => selected.status === 'phase2'
                    ? act(selected.id, 'phase2', { phase2_result: 'accepted', feedback })
                    : act(selected.id, 'accepted', { feedback })}>
                  <i className="fa-solid fa-check"></i> Accept
                </button>
                <button className="adm-btn reject" disabled={acting}
                  onClick={() => selected.status === 'phase2'
                    ? act(selected.id, 'phase2', { phase2_result: 'rejected', feedback })
                    : act(selected.id, 'rejected', { feedback })}>
                  <i className="fa-solid fa-xmark"></i> Reject
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


