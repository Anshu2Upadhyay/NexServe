import { createContext, useContext } from "react";

export const RealtimeContext = createContext({ connected: false });
export const useRealtime = () => useContext(RealtimeContext);
