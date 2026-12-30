import { useState, useEffect, useCallback } from 'react';
import {
  LogIn,
  LogOut,
  Clock,
  Loader2,
  Coffee,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { format } from 'date-fns';
import axios from 'axios';

function authHeaders() {
  return {
    Authorization: `Bearer ${localStorage.getItem('bos_token')}`,
  };
}

function minsToDisplay(mins) {
  if (!mins) return '0m';

  const h = Math.floor(mins / 60);
  const m = mins % 60;

  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function LiveTimer({ startTime, type = 'work' }) {
  const [elapsed, setElapsed] = useState('00:00');

  useEffect(() => {
    function update() {
      if (!startTime) return;

      const diff = Math.max(
        0,
        Math.floor((Date.now() - new Date(startTime)) / 1000)
      );

      const h = Math.floor(diff / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;

      if (h > 0) {
        setElapsed(
          `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        );
      } else {
        setElapsed(
          `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        );
      }
    }

    update();

    const timer = setInterval(update, 1000);

    return () => clearInterval(timer);
  }, [startTime]);

  return (
    <span
      className={
        type === 'break'
          ? 'font-mono text-blue-400'
          : type === 'emergency'
            ? 'font-mono text-amber-400'
            : 'font-mono text-emerald-400'
      }
    >
      {elapsed}
    </span>
  );
}

export default function AttendanceWidget() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const [time, setTime] = useState(new Date());

  // ------------------------------------------------------------
  // Live clock
  // ------------------------------------------------------------

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // ------------------------------------------------------------
  // Load today's attendance
  // ------------------------------------------------------------

  const loadToday = useCallback(async () => {
    try {
      const response = await axios.get(
        '/api/attendance/today',
        {
          headers: authHeaders(),
        }
      );

      setData(response.data);
    } catch (err) {
      console.error(
        'Failed to load attendance:',
        err
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadToday();

    const interval = setInterval(() => {
      loadToday();
    }, 10000);

    return () => clearInterval(interval);
  }, [loadToday]);

  // ------------------------------------------------------------
  // Check In
  // ------------------------------------------------------------

  async function handleCheckIn() {
    setActing(true);
    setMessage('');

    try {
      const response = await axios.post(
        '/api/attendance/checkin',
        {
          note,
        },
        {
          headers: authHeaders(),
        }
      );

      setMessage(
        response.data.message || 'Checked in successfully'
      );

      setNote('');
      setShowNote(false);

      await loadToday();
    } catch (err) {
      setMessage(
        err.response?.data?.error ||
        err.response?.data?.detail ||
        'Check-in failed'
      );
    } finally {
      setActing(false);
    }
  }

  // ------------------------------------------------------------
  // Start Tea Break
  // ------------------------------------------------------------

  async function handleStartBreak() {
    setActing(true);
    setMessage('');

    try {
      const response = await axios.post(
        '/api/attendance/break/start',
        {
          note,
          session_type: 'break',
        },
        {
          headers: authHeaders(),
        }
      );

      setMessage(
        response.data.message || 'Tea break started'
      );

      setNote('');
      setShowNote(false);

      await loadToday();
    } catch (err) {
      setMessage(
        err.response?.data?.error ||
        err.response?.data?.detail ||
        'Failed to start break'
      );
    } finally {
      setActing(false);
    }
  }

  // ------------------------------------------------------------
  // Emergency Break
  // ------------------------------------------------------------

  async function handleEmergencyBreak() {
    setActing(true);
    setMessage('');

    try {
      const response = await axios.post(
        '/api/attendance/break/start',
        {
          note: note || 'Emergency break',
          session_type: 'emergency',
        },
        {
          headers: authHeaders(),
        }
      );

      setMessage(
        response.data.message || 'Emergency break started'
      );

      setNote('');
      setShowNote(false);

      await loadToday();
    } catch (err) {
      setMessage(
        err.response?.data?.error ||
        err.response?.data?.detail ||
        'Failed to start emergency break'
      );
    } finally {
      setActing(false);
    }
  }

  // ------------------------------------------------------------
  // Resume Work
  // ------------------------------------------------------------

  async function handleEndBreak() {
    setActing(true);
    setMessage('');

    try {
      const response = await axios.post(
        '/api/attendance/break/end',
        {},
        {
          headers: authHeaders(),
        }
      );

      setMessage(
        response.data.message || 'Resumed work'
      );

      await loadToday();
    } catch (err) {
      setMessage(
        err.response?.data?.error ||
        err.response?.data?.detail ||
        'Failed to resume work'
      );
    } finally {
      setActing(false);
    }
  }

  // ------------------------------------------------------------
  // Check Out
  // ------------------------------------------------------------

  async function handleCheckOut() {
    setActing(true);
    setMessage('');

    try {
      const response = await axios.post(
        '/api/attendance/checkout',
        {
          note,
        },
        {
          headers: authHeaders(),
        }
      );

      setMessage(
        response.data.message || 'Checked out successfully'
      );

      setNote('');
      setShowNote(false);

      await loadToday();
    } catch (err) {
      setMessage(
        err.response?.data?.error ||
        err.response?.data?.detail ||
        'Check-out failed'
      );
    } finally {
      setActing(false);
    }
  }

  // ------------------------------------------------------------
  // Loading
  // ------------------------------------------------------------

  if (loading) {
    return (
      <div className="card w-full p-5 flex justify-center">
        <Loader2
          size={24}
          className="animate-spin text-gray-500"
        />
      </div>
    );
  }

  const {
    daily,
    sessions = [],
    isCheckedIn,
  } = data || {};

  const currentSession =
    sessions.find((s) => !s.ended_at && !s.check_out) ||
    sessions.find((s) => !s.check_out);

  const currentType =
    currentSession?.session_type || 'work';

  const isOnBreak =
    isCheckedIn &&
    (currentType === 'break' ||
      currentType === 'emergency');

  // ------------------------------------------------------------
  // UI
  // ------------------------------------------------------------

  return (
    <div className="w-full h-full">
      <div className="card w-full h-full p-5 sm:p-6 space-y-5 flex flex-col justify-between">

        {/* -------------------------------------------------- */}
        {/* Header */}
        {/* -------------------------------------------------- */}

        <div className="flex items-start justify-between gap-4">

          <div>
            <p className="text-base font-semibold text-white">
              Attendance
            </p>

            <p className="text-xs text-gray-500 mt-1">
              {format(time, 'EEE, dd MMM yyyy')}
            </p>
          </div>

          <div className="text-right">

            <p className="text-xl sm:text-2xl font-mono font-bold text-white">
              {format(time, 'HH:mm:ss')}
            </p>

            <p className="text-xs text-gray-500">
              Local time
            </p>

          </div>

        </div>

        {/* -------------------------------------------------- */}
        {/* Status */}
        {/* -------------------------------------------------- */}

        <div className="flex items-center gap-3 flex-wrap">

          {!isCheckedIn && (
            <span className="badge border bg-red-500/10 text-red-400 border-red-500/20">
              Absent
            </span>
          )}

          {isCheckedIn && !isOnBreak && (
            <span className="badge border bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
              Working
            </span>
          )}

          {isOnBreak && currentType === 'break' && (
            <span className="badge border bg-blue-500/10 text-blue-400 border-blue-500/20">
              Tea Break
            </span>
          )}

          {isOnBreak && currentType === 'emergency' && (
            <span className="badge border bg-amber-500/10 text-amber-400 border-amber-500/20">
              Emergency Break
            </span>
          )}

          {isCheckedIn && currentSession && (
            <span className="text-xs flex items-center gap-2">

              <span
                className={`w-2 h-2 rounded-full ${
                  currentType === 'break'
                    ? 'bg-blue-400'
                    : currentType === 'emergency'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
              />

              <LiveTimer
                startTime={
                  currentSession.started_at ||
                  currentSession.check_in
                }
                type={currentType}
              />

            </span>
          )}

        </div>

        {/* -------------------------------------------------- */}
        {/* Summary */}
        {/* -------------------------------------------------- */}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">

          <div className="bg-gray-800/70 rounded-xl p-3 text-center">
            <p className="text-xs text-gray-500">
              First In
            </p>

            <p className="text-sm font-medium text-white mt-1">
              {daily?.first_check_in
                ? format(
                    new Date(daily.first_check_in),
                    'hh:mm a'
                  )
                : '—'}
            </p>
          </div>

          <div className="bg-gray-800/70 rounded-xl p-3 text-center">
            <p className="text-xs text-gray-500">
              Work Time
            </p>

            <p className="text-sm font-medium text-emerald-400 mt-1">
              {minsToDisplay(
                daily?.total_work_mins
              )}
            </p>
          </div>

          <div className="bg-gray-800/70 rounded-xl p-3 text-center">
            <p className="text-xs text-gray-500">
              Break Time
            </p>

            <p className="text-sm font-medium text-blue-400 mt-1">
              {minsToDisplay(
                daily?.total_break_mins
              )}
            </p>
          </div>

          <div className="bg-gray-800/70 rounded-xl p-3 text-center">
            <p className="text-xs text-gray-500">
              Last Out
            </p>

            <p className="text-sm font-medium text-white mt-1">
              {daily?.last_check_out
                ? format(
                    new Date(daily.last_check_out),
                    'hh:mm a'
                  )
                : '—'}
            </p>
          </div>

        </div>

        {/* -------------------------------------------------- */}
        {/* Current session */}
        {/* -------------------------------------------------- */}

        {isCheckedIn && currentSession && (

          <div
            className={`rounded-xl border p-4 ${
              currentType === 'break'
                ? 'bg-blue-500/10 border-blue-500/20'
                : currentType === 'emergency'
                  ? 'bg-amber-500/10 border-amber-500/20'
                  : 'bg-emerald-500/10 border-emerald-500/20'
            }`}
          >

            <div className="flex items-center justify-between">

              <div>

                <p className="text-xs text-gray-500">
                  Current Session
                </p>

                <p
                  className={`text-sm font-medium mt-1 ${
                    currentType === 'break'
                      ? 'text-blue-400'
                      : currentType === 'emergency'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >

                  {currentType === 'break'
                    ? '☕ Tea Break'
                    : currentType === 'emergency'
                      ? '🚨 Emergency Break'
                      : '🟢 Working'}

                </p>

              </div>

              <div className="text-right">

                <LiveTimer
                  startTime={
                    currentSession.started_at ||
                    currentSession.check_in
                  }
                  type={currentType}
                />

              </div>

            </div>

          </div>

        )}

        {/* -------------------------------------------------- */}
        {/* Actions */}
        {/* -------------------------------------------------- */}

        <div className="space-y-3">

          {!isCheckedIn && (

            <button
              onClick={handleCheckIn}
              disabled={acting}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >

              {acting ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <LogIn size={18} />
              )}

              {acting
                ? 'Checking in...'
                : '✅ Check In'}

            </button>

          )}

          {isCheckedIn && isOnBreak && (

            <button
              onClick={handleEndBreak}
              disabled={acting}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >

              {acting ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <RefreshCw size={18} />
              )}

              {acting
                ? 'Resuming...'
                : '▶️ Resume Work'}

            </button>

          )}

          {isCheckedIn && !isOnBreak && (

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

              <button
                onClick={handleStartBreak}
                disabled={acting}
                className="bg-blue-600 hover:bg-blue-500 text-white rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
              >

                <Coffee size={18} />

                Start Tea Break

              </button>

              <button
                onClick={handleEmergencyBreak}
                disabled={acting}
                className="bg-amber-600 hover:bg-amber-500 text-white rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
              >

                <AlertTriangle size={18} />

                Emergency Break

              </button>

            </div>

          )}

          {isCheckedIn && !isOnBreak && (

            <button
              onClick={handleCheckOut}
              disabled={acting}
              className="w-full bg-red-600 hover:bg-red-500 text-white rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >

              {acting ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <LogOut size={18} />
              )}

              {acting
                ? 'Checking out...'
                : '🚪 Check Out'}

            </button>

          )}

        </div>

        {/* -------------------------------------------------- */}
        {/* Note */}
        {/* -------------------------------------------------- */}

        <div>

          <button
            onClick={() =>
              setShowNote((value) => !value)
            }
            className="w-full text-xs text-gray-500 hover:text-gray-300 py-1"
          >
            {showNote
              ? 'Hide note'
              : '+ Add note'}
          </button>

          {showNote && (

            <textarea
              value={note}
              onChange={(e) =>
                setNote(e.target.value)
              }
              className="input w-full text-sm mt-2"
              rows={2}
              placeholder="Optional note..."
            />

          )}

        </div>

        {/* -------------------------------------------------- */}
        {/* Sessions */}
        {/* -------------------------------------------------- */}

        {sessions.length > 0 && (

          <div className="border-t border-gray-800 pt-4">

            <button
              onClick={() =>
                setShowSessions(
                  (value) => !value
                )
              }
              className="w-full text-xs text-gray-500 hover:text-gray-300 flex items-center justify-center gap-2"
            >

              <Clock size={13} />

              {showSessions
                ? 'Hide'
                : 'Show'}{' '}
              today's sessions ({sessions.length})

            </button>

            {showSessions && (

              <div className="mt-3 space-y-2">

                {sessions.map((session) => {

                  const type =
                    session.session_type ||
                    'work';

                  const start =
                    session.started_at ||
                    session.check_in;

                  const end =
                    session.ended_at ||
                    session.check_out;

                  return (

                    <div
                      key={session.id}
                      className="flex items-center gap-3 text-xs bg-gray-800/50 rounded-lg px-3 py-2"
                    >

                      <span
                        className={`w-2 h-2 rounded-full ${
                          type === 'work'
                            ? 'bg-emerald-400'
                            : type === 'break'
                              ? 'bg-blue-400'
                              : 'bg-amber-400'
                        }`}
                      />

                      <span className="text-gray-400 capitalize">
                        {type}
                      </span>

                      <span className="text-gray-300">
                        {start
                          ? format(
                              new Date(start),
                              'hh:mm a'
                            )
                          : '—'}
                      </span>

                      <span className="text-gray-600">
                        →
                      </span>

                      <span className="text-gray-300">

                        {end ? (
                          format(
                            new Date(end),
                            'hh:mm a'
                          )
                        ) : (
                          <span className="text-emerald-400">
                            Active
                          </span>
                        )}

                      </span>

                      {session.duration_mins != null && (
                        <span className="ml-auto text-violet-400">
                          {minsToDisplay(
                            session.duration_mins
                          )}
                        </span>
                      )}

                    </div>

                  );
                })}

              </div>

            )}

          </div>

        )}

        {/* -------------------------------------------------- */}
        {/* Message */}
        {/* -------------------------------------------------- */}

        {message && (

          <p
            className={`text-xs text-center ${
              message.toLowerCase().includes('fail') ||
              message.toLowerCase().includes('error') ||
              message.toLowerCase().includes('already') ||
              message.toLowerCase().includes('not')
                ? 'text-red-400'
                : 'text-emerald-400'
            }`}
          >
            {message}
          </p>

        )}

      </div>
    </div>
  );
}