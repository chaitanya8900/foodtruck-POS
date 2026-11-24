import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';

interface SocketState {
  socket: Socket | null;
  isConnected: boolean;
  connect: (token?: string) => void;
  disconnect: () => void;
}

export const useSocketStore = create<SocketState>((set, get) => ({
  socket: null,
  isConnected: false,

  connect: (token?: string) => {
    const existingSocket = get().socket;
    const authToken = token || localStorage.getItem('token');

    if (existingSocket && existingSocket.connected) {
      if ((existingSocket as any)._lastAuthToken === authToken) {
        return;
      }
      existingSocket.disconnect();
    }

    if (existingSocket) {
      existingSocket.disconnect();
    }

    const socket = io('/', {
      path: '/socket.io',
      auth: authToken ? { token: authToken } : undefined,
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });
    (socket as any)._lastAuthToken = authToken;

    socket.on('connect', () => {
      console.log('[Socket] Connected with ID:', socket.id);
      set({ isConnected: true });
    });

    socket.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
      set({ isConnected: false });
    });

    socket.on('connect_error', (error) => {
      console.warn('[Socket] Connection warning:', error.message);
      set({ isConnected: false });
    });

    set({ socket });
  },

  disconnect: () => {
    const { socket } = get();
    if (socket) {
      socket.disconnect();
      set({ socket: null, isConnected: false });
    }
  },
}));

export default useSocketStore;
