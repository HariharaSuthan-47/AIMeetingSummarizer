import { useEffect, useRef, useState } from "react";
import { getWebSocketUrl } from "../services/api";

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

    function connect() {
      if (!isMounted) return;
      const ws = new WebSocket(getWebSocketUrl(meetingId));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMounted) return;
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

      ws.onclose = () => {
        if (!isMounted) return;
        setConnected(false);
        clearInterval(pingTimer);
        reconnectTimer = setTimeout(connect, 2500);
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
        wsRef.current.close();
      }
    };
  }, [meetingId]);

  return { connected };
}
