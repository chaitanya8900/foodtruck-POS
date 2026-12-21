import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';

// HTTP queries see updates made by other serverless instances.
export const httpPolling = import.meta.env.VITE_HTTP_POLLING === 'true';

interface SocketState {
  socket: Socket | null;
  isConnected: boolean;
  connect: (staff?: boolean) => void;
  disconnect: () => void;
}

export const useSocketStore = create<SocketState>((set, get) => ({
  socket: null,
  isConnected: false,

  connect: (staff?: boolean) => {
    if (httpPolling) return;
    const existingSocket = get().socket;
    const authenticated = staff ?? Boolean(localStorage.getItem('user'));

    // Reuse the connection while it is connecting or automatically reconnecting.
    if (existingSocket?.active && typeof existingSocket.auth !== 'function' && existingSocket.auth?.staff === authenticated) return;
    existingSocket?.disconnect();

    const socket = io('/', {
      path: '/socket.io',
      auth: { staff: authenticated },
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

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
