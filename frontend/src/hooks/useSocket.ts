import { useEffect, useRef } from 'react';
import useSocketStore from '@/store/socket';
import useAuthStore from '@/store/auth';

export function useSocket() {
  const { socket, isConnected, connect, disconnect } = useSocketStore();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  useEffect(() => {
    connect(isAuthenticated);
  }, [isAuthenticated, connect]);

  return {
    socket,
    isConnected,
    connect,
    disconnect,
  };
}

export function useSocketEvent<T = unknown>(eventName: string, handler: (data: T) => void) {
  const { socket, connect } = useSocketStore();
  const staff = useAuthStore((state) => state.isAuthenticated);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket) {
      connect(staff);
    }
  }, [socket, staff, connect]);

  useEffect(() => {
    if (!socket) return;

    const eventListener = (data: T) => {
      handlerRef.current(data);
    };

    socket.on(eventName, eventListener);

    return () => {
      socket.off(eventName, eventListener);
    };
  }, [socket, eventName]);
}

export default useSocket;
