import { io } from "socket.io-client";
import { API_BASE_URL, getToken } from "../services/api";

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  API_BASE_URL.replace(/\/api\/?$/, "");

let socket = null;
let socketToken = null;

/**
 * Shared Socket.IO connection. Token badle (login/logout) to purana
 * connection band karke naya banta hai. Socket fail ho to UI REST
 * polling fallback par chalta hai — ye function kabhi throw nahi karta.
 */
export function getSocket() {
  const token = getToken();
  if (!token) {
    disconnectSocket();
    return null;
  }
  if (socket && socketToken === token) return socket;
  disconnectSocket();
  socketToken = token;
  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ["websocket", "polling"],
    reconnectionAttempts: 8,
    reconnectionDelay: 1500,
    timeout: 8000,
  });
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  socketToken = null;
}
