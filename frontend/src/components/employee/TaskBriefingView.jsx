// ============================================================
// TaskBriefingView.jsx — Employee's task detail with AI briefing
// Path: frontend/src/components/employee/TaskBriefingView.jsx
// ============================================================
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';

export default function TaskBriefingView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submission, setSubmission] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastReview, setLastReview] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/api/orchestration/my-assignment/${id}`);
        setData(data);
        if (data.reviews?.length > 0) setLastReview(data.reviews[0]);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const handleSubmit = async () => {
    if (!submission.trim()) return;
    setSubmitting(true);
    try {
      const { data: result } = await api.post(`/api/orchestration/submit/${id}`, {
        content: submission,
      });
      setLastReview(result.review);
      alert(result.message);
      // Refresh the assignment
      const { data: fresh } = await api.get(`/api/orchestration/my-assignment/${id}`);
      setData(fresh);
      setSubmission('');
    } catch (err) {
      alert(err.response?.data?.detail || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-slate-400">Loading briefing...</div>;
  }
  if (!data) {
    return <div className="p-8 text-slate-400">Assignment not found.</div>;
  }

  const { assignment } = data;
  const isCompleted = assignment.status === 'completed';
  const needsRevision = lastReview?.verdict === 'needs_revision';

  const priorityColor = (p) => ({
    urgent: 'bg-red-500/15 text-red-400 border-red-500/30',
    high:   'bg-orange-500/15 text-orange-400 border-orange-500/30',
    normal: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    low:    'bg-slate-500/15 text-slate-400 border-slate-500/30',
  }[p] || 'bg-blue-500/15 text-blue-400 border-blue-500/30');

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div>
        <button onClick={() => navigate(-1)} className="text-sm text-slate-400 hover:text-white mb-3">
          ← Back
        </button>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold text-white">{assignment.title}</h1>
          <span className={`text-xs font-semibold px-3 py-1 rounded border whitespace-nowrap ${priorityColor(assignment.priority)}`}>
            {assignment.priority?.toUpperCase()}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-3 text-sm text-slate-400">
          {assignment.agent_name && (
            <span className="flex items-center gap-1">
              From: <span style={{ color: assignment.agent_color }}>🤖 {assignment.agent_name}</span>
            </span>
          )}
          <span>·</span>
          <span>Due: <span className="text-white">{assignment.due_date || 'Flexible'}</span></span>
        </div>
      </div>

      {/* AI Briefing */}
      {assignment.briefing && (
        <div className="bg-gradient-to-br from-violet-950/30 to-slate-900 border border-violet-500/20 rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs uppercase tracking-wider text-violet-400 font-semibold">
              📋 Briefing from {assignment.agent_name || 'your manager'}
            </div>
          </div>
          <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">
            {assignment.briefing}
          </p>

          {assignment.expected_output && (
            <div className="mt-4 pt-4 border-t border-violet-500/20">
              <div className="text-xs uppercase tracking-wider text-violet-400 font-semibold mb-2">
                Expected Output
              </div>
              <p className="text-sm text-slate-300 whitespace-pre-wrap">{assignment.expected_output}</p>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            {assignment.priority_reason && (
              <div className="bg-slate-950/50 rounded-lg p-3 border border-slate-800">
                <div className="text-slate-500 mb-1">Why this priority</div>
                <div className="text-slate-300">{assignment.priority_reason}</div>
              </div>
            )}
            {assignment.deadline_reason && (
              <div className="bg-slate-950/50 rounded-lg p-3 border border-slate-800">
                <div className="text-slate-500 mb-1">Why this deadline</div>
                <div className="text-slate-300">{assignment.deadline_reason}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Prior review (if resubmission) */}
      {lastReview && needsRevision && (
        <div className="bg-orange-950/20 border border-orange-500/30 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-orange-400">🔄</span>
            <div className="text-sm font-semibold text-white">Revision Requested</div>
            <span className="ml-auto text-xs text-slate-400">Score: {lastReview.score}/100</span>
          </div>
          <p className="text-sm text-slate-300 mb-3">{lastReview.feedback}</p>
          {lastReview.revision_notes && (
            <div className="bg-slate-950/50 rounded-lg p-3 border border-orange-500/20">
              <div className="text-xs uppercase tracking-wider text-orange-400 mb-1">Specific changes needed</div>
              <div className="text-sm text-slate-300">{lastReview.revision_notes}</div>
            </div>
          )}
        </div>
      )}

      {/* Approved review */}
      {lastReview && lastReview.verdict === 'approved' && isCompleted && (
        <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-emerald-400">✓</span>
            <div className="text-sm font-semibold text-white">Approved!</div>
            <span className="ml-auto text-xs text-emerald-400">Score: {lastReview.score}/100</span>
          </div>
          <p className="text-sm text-slate-300 mb-3">{lastReview.feedback}</p>
          {lastReview.strengths && (
            <div className="text-xs text-slate-400">
              <span className="text-emerald-400">Strengths:</span> {lastReview.strengths}
            </div>
          )}
        </div>
      )}

      {/* Submission area */}
      {(!isCompleted || needsRevision) && (
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5">
          <div className="text-sm font-semibold text-white mb-3">
            {needsRevision ? '🔄 Resubmit Your Work' : '✏️ Submit Your Work'}
          </div>
          <textarea
            value={submission}
            onChange={(e) => setSubmission(e.target.value)}
            placeholder="Paste your work, notes, links, or a summary of what you completed..."
            rows={10}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500 transition"
          />
          <div className="flex justify-between items-center mt-3">
            <div className="text-xs text-slate-500">
              {submission.length} characters
            </div>
            <button
              onClick={handleSubmit}
              disabled={submitting || !submission.trim()}
              className="bg-violet-600 hover:bg-violet-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-lg font-medium transition"
            >
              {submitting ? '⚙️ AI reviewing...' : `Submit for ${assignment.agent_name || 'review'}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}