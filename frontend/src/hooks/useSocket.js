import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useStore } from '../store/useStore';

let socket = null;

export function useSocket() {
  const { upsertTask, updateAgentStatus, prependLog } = useStore();
  const [activeSocket, setActiveSocket] = useState(socket);

  useEffect(() => {
    if (socket) {
      setActiveSocket(socket);
      return;
    }

    socket = io({ transports: ['websocket'] });
    setActiveSocket(socket);

    socket.on('connect', () => {
      console.log('[Socket] connected:', socket.id);
      socket.emit('join_dashboard');
    });

    socket.on('task:update',    (task)          => upsertTask(task));
    socket.on('agent:status',   ({ agentId, status }) => updateAgentStatus(agentId, status));
    socket.on('activity:new',   (log)           => prependLog(log));

    socket.on('disconnect', () => console.log('[Socket] disconnected'));

    return () => {
      socket?.disconnect();
      socket = null;
    };
  }, []);

  return activeSocket;
}
