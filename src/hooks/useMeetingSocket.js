import { useEffect, useRef, useState } from "react";
import { getWebSocketUrl } from "../services/api";
import { supabase } from "../supabaseClient";

export function useMeetingSocket(meetingId, onEvent) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!meetingId) {
      setConnected(false);
      return undefined;
    }

    let isMounted = true;
    let pingTimer = null;
    let reconnectTimer = null;
    let retryCount = 0;

    async function connect() {
      if (!isMounted) return;

      // Get fresh token from active Supabase session
      const { data: { session } } = await supabase.auth.getSession();
      const freshToken = session?.access_token;

      if (!freshToken) {
        setConnected(false);
        return;
      }

      // Build URL using getWebSocketUrl and ensure the freshest token is used
      const baseUrl = new URL(getWebSocketUrl(meetingId));
      baseUrl.searchParams.set("token", freshToken);

      const ws = new WebSocket(baseUrl.toString());
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMounted) return;
        retryCount = 0;
        setConnected(true);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type !== "pong" && onEventRef.current) {
            onEventRef.current(data);
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onclose = (event) => {
        if (!isMounted) return;
        setConnected(false);
        clearInterval(pingTimer);

        // Stop retrying if closed intentionally (1000) or rejected by auth policy (1008)
        if (event.code === 1000 || event.code === 1008) return;

        // Exponential backoff (max 3 attempts) so 403 errors don't flood the console
        if (retryCount < 3) {
          retryCount += 1;
          reconnectTimer = setTimeout(connect, 2500 * retryCount);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      isMounted = false;
      clearInterval(pingTimer);
      clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close(1000);
      }
    };
  }, [meetingId]);

  return { connected };
}