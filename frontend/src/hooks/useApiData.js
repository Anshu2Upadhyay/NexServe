import { useEffect, useState } from "react";
import { apiFetch } from "../services/api";

export function useApiData(path) {
  const [state, setState] = useState({ loading: true, error: "", data: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch(path)
      .then((data) => {
        if (!cancelled) setState({ loading: false, error: "", data });
      })
      .catch((err) => {
        if (!cancelled)
          setState({ loading: false, error: err.message || "Load failed", data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [path, reloadKey]);

  return {
    ...state,
    reload: () => {
      setState((s) => ({ ...s, loading: true, error: "" }));
      setReloadKey((k) => k + 1);
    },
  };
}
