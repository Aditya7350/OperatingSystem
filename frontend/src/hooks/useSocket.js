import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useStore } from '../store/useStore';

let socket = null;

export function useSocket() {
  const { upsertTask, updateAgentStatus, prependLog } = useStore();

  useEffect(() => {
    if (socket) return;

    socket = io({ transports: ['websocket'] });

    socket.on('connect', () => {
      console.log('[Socket] connected:', socket.id);
      socket.emit('join_dashboard');
    });

    socket.on('task:update',    (task)          => upsertTask(task));
    socket.on('agent:status',   ({ agentId, status }) => updateAgentStatus(agentId, status));
    socket.on('activity:new',   (log)           => prependLog(log));

    socket.on('disconnect', () => console.log('[Socket] disconnected'));

    return () => { socket?.disconnect(); socket = null; };
  }, []);

  return socket;
}
