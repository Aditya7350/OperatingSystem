import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { chatWithAgent, getMessages, createTask } from '../../lib/api';
import { AGENT_CONFIG, STATUS_CONFIG, TASK_STATUS_CONFIG } from '../../lib/constants';
import { Send, Plus, Loader2, Trash2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { clearMessages as apiClearMessages } from '../../lib/api';

export default function AgentView() {
  const { id } = useParams();
  const { agents, tasks } = useStore();
  const agent = agents.find(a => a.id === id);

  const [messages,   setMessages]   = useState([]);
  const [input,      setInput]      = useState('');
  const [sending,    setSending]    = useState(false);
  const [showNewTask, setShowNewTask] = useState(false);
  const [taskTitle,  setTaskTitle]  = useState('');
  const [taskDesc,   setTaskDesc]   = useState('');
  const [taskPri,    setTaskPri]    = useState('normal');
  const [creating,   setCreating]   = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!id) return;
    getMessages(id).then(setMessages).catch(console.error);
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!agent) return <div className="text-gray-500 text-sm p-8">Loading department…</div>;

  const cfg    = AGENT_CONFIG[agent.role] || AGENT_CONFIG.ceo;
  const status = STATUS_CONFIG[agent.status] || STATUS_CONFIG.idle;
  const agentTasks = tasks.filter(t => t.agent_id === id || t.agent_role === agent.role);

  async function handleSend(e) {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const userMsg = { id: Date.now(), role: 'user', content: input.trim(), created_at: new Date() };
    setMessages(m => [...m, userMsg]);
    setInput('');
    setSending(true);
    try {
      const { response } = await chatWithAgent(id, userMsg.content);
      setMessages(m => [...m, { id: Date.now() + 1, role: 'assistant', content: response, created_at: new Date() }]);
    } catch {
      setMessages(m => [...m, { id: Date.now() + 1, role: 'assistant', content: '⚠️ Failed to get response.', created_at: new Date() }]);
    } finally { setSending(false); }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setCreating(true);
    try {
      await createTask({ agentId: id, title: taskTitle, description: taskDesc, priority: taskPri });
      setTaskTitle(''); setTaskDesc(''); setShowNewTask(false);
    } finally { setCreating(false); }
  }

  async function handleClear() {
    if (!confirm('Clear chat history?')) return;
    await apiClearMessages(id);
    setMessages([]);
  }

  return (
    <div className="max-w-5xl mx-auto h-full flex flex-col gap-4">
      {/* Department Header */}
      <div className={`card p-4 flex items-center gap-4 border ${cfg.bgClass}`}>
        <div className={`agent-profile-mark ${cfg.textClass}`}>{cfg.label === 'CEO' ? 'L' : cfg.label.slice(0, 1)}</div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
              <h1 className={`font-bold text-lg ${cfg.textClass}`}>{cfg.label === 'CEO' ? 'Leadership' : cfg.label}</h1>
              <span className="text-xs text-gray-500">{agent.name}</span>
            <span className={`badge border ${cfg.bgClass} ${cfg.textClass}`}>{cfg.label}</span>
            <span className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className={`w-2 h-2 rounded-full ${status.dotClass}`} />
              {status.label}
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">{agent.description}</p>
        </div>
        <button onClick={() => setShowNewTask(s => !s)} className="btn-primary text-sm flex items-center gap-2">
          <Plus size={14} /> New Task
        </button>
      </div>

      {/* New Task Form */}
      {showNewTask && (
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Create Task for {agent.name}</h3>
          <form onSubmit={handleCreateTask} className="space-y-3">
            <input value={taskTitle} onChange={e => setTaskTitle(e.target.value)}
              className="input w-full" placeholder="Task title *" required />
            <textarea value={taskDesc} onChange={e => setTaskDesc(e.target.value)}
              className="input w-full" rows={3} placeholder="Detailed instructions…" />
            <div className="flex gap-3 items-center">
              <select value={taskPri} onChange={e => setTaskPri(e.target.value)} className="input text-sm">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <button type="submit" disabled={creating} className="btn-primary text-sm flex items-center gap-2">
                {creating && <Loader2 size={14} className="animate-spin" />}
                Create (pending approval)
              </button>
              <button type="button" onClick={() => setShowNewTask(false)} className="btn-secondary text-sm">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="flex gap-4 flex-1 min-h-0">
        {/* Chat */}
        <div className="flex-1 card flex flex-col min-h-0" style={{ height: 'calc(100vh - 280px)' }}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
            <p className="text-sm font-medium text-gray-300">Chat with {agent.name}</p>
            <button onClick={handleClear} className="p-1.5 hover:bg-gray-800 rounded text-gray-600 hover:text-gray-400 transition-colors">
              <Trash2 size={14} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <p className="text-center text-gray-600 text-sm py-8">
                Start a conversation with {agent.name}
              </p>
            )}
            {messages.map(msg => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <span className="agent-message-mark mr-2 mt-1 flex-shrink-0">{cfg.label === 'CEO' ? 'L' : cfg.label.slice(0, 1)}</span>
                )}
                <div className={`max-w-[80%] rounded-xl px-4 py-3 text-sm ${
                  msg.role === 'user'
                    ? 'bg-violet-600 text-white rounded-br-sm'
                    : 'bg-gray-800 text-gray-200 rounded-bl-sm'
                }`}>
                  {msg.role === 'assistant'
                    ? <div className="prose prose-sm prose-invert max-w-none"><ReactMarkdown>{msg.content}</ReactMarkdown></div>
                    : msg.content
                  }
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <span className="agent-message-mark mr-2">{cfg.label === 'CEO' ? 'L' : cfg.label.slice(0, 1)}</span>
                <div className="bg-gray-800 rounded-xl px-4 py-3">
                  <Loader2 size={16} className="animate-spin text-gray-400" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="flex gap-2 p-3 border-t border-gray-800">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder={`Message ${agent.name}…`}
              className="input flex-1 text-sm"
              disabled={sending}
            />
            <button type="submit" disabled={!input.trim() || sending} className="btn-primary px-3">
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </form>
        </div>

        {/* Task sidebar */}
        <div className="w-72 flex-shrink-0 space-y-3 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 280px)' }}>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Recent department tasks</p>
          {agentTasks.slice(0, 10).map(t => {
            const sc = TASK_STATUS_CONFIG[t.status] || TASK_STATUS_CONFIG.pending_approval;
            return (
              <div key={t.id} className="card p-3">
                <span className={`badge border text-xs mb-1.5 ${sc.cls}`}>{sc.label}</span>
                <p className="text-sm text-gray-300 font-medium">{t.title}</p>
              </div>
            );
          })}
          {agentTasks.length === 0 && (
            <div className="card p-4 text-center text-gray-600 text-xs">No tasks yet</div>
          )}
        </div>
      </div>
    </div>
  );
}
