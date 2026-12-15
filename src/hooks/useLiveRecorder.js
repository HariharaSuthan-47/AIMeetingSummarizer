import { useState, useRef, useCallback, useEffect } from "react";

function getSupportedMimeType() {
  const types = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const type of types) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

export function useLiveRecorder({ meetingId, uploadChunkFn, finalizeMeetingFn }) {
  const [status, setStatus] = useState("Ready"); // "Ready" | "Recording" | "Paused" | "Processing" | "Completed" | "Failed"
  const [micStatus, setMicStatus] = useState("idle"); // "idle" | "active" | "paused" | "denied" | "error"
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingUploads, setPendingUploads] = useState(0);

  // Hardware & queue refs (never trigger re-renders directly)
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const timerRef = useRef(null);
  const chunkIndexRef = useRef(0);
  const uploadPromisesRef = useRef([]);
  const isStoppingRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, [clearTimer]);

  const stopHardware = useCallback(() => {
    clearTimer();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, [clearTimer]);

  // Cleanup on component unmount (prevents React Strict Mode double-mic lock)
  useEffect(() => {
    return () => {
      stopHardware();
    };
  }, [stopHardware]);

  const handleChunkUpload = useCallback(
    (blob, index) => {
      if (!blob || blob.size === 0 || !uploadChunkFn) return;

      setPendingUploads((c) => c + 1);

      const uploadTask = Promise.resolve()
        .then(() => uploadChunkFn({ meetingId, blob, chunkIndex: index }))
        .catch((err) => {
          console.error(`Chunk ${index} upload failed:`, err);
        })
        .finally(() => {
          setPendingUploads((c) => Math.max(0, c - 1));
        });

      uploadPromisesRef.current.push(uploadTask);
    },
    [meetingId, uploadChunkFn]
  );

  const onStart = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicStatus("error");
        setStatus("Failed");
        alert("Microphone access requires HTTPS or localhost.");
        return;
      }

      stopHardware();
      isStoppingRef.current = false;
      chunkIndexRef.current = 0;
      uploadPromisesRef.current = [];
      setElapsedSeconds(0);
      setPendingUploads(0);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      setMicStatus("active");

      const mimeType = getSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          const currentIndex = chunkIndexRef.current++;
          handleChunkUpload(event.data, currentIndex);
        }
      };

      recorder.onerror = () => {
        setMicStatus("error");
        setStatus("Failed");
        stopHardware();
      };

      recorder.onstop = async () => {
        if (!isStoppingRef.current) return;

        setStatus("Processing");
        setMicStatus("idle");

        // Minimum 500ms floor prevents fast-finish screen flicker
        const minUiDelay = new Promise((r) => setTimeout(r, 500));

        try {
          await Promise.all([Promise.allSettled(uploadPromisesRef.current), minUiDelay]);
          if (finalizeMeetingFn) {
            await finalizeMeetingFn(meetingId);
          }
          setStatus("Completed");
        } catch (err) {
          console.error("Finalization error:", err);
          setStatus("Failed");
        }
      };

      recorderRef.current = recorder;
      // Emit audio chunks every 5 seconds for live transcription & smooth syncing
      recorder.start(5000);
      setStatus("Recording");
      startTimer();
    } catch (err) {
      console.error("Microphone start error:", err);
      setMicStatus(err.name === "NotAllowedError" ? "denied" : "error");
      setStatus("Failed");
    }
  }, [meetingId, finalizeMeetingFn, handleChunkUpload, startTimer, stopHardware]);

  const onPause = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.pause();
      clearTimer();
      setMicStatus("paused");
      setStatus("Paused");
    }
  }, [clearTimer]);

  const onResume = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "paused") {
      recorderRef.current.resume();
      startTimer();
      setMicStatus("active");
      setStatus("Recording");
    }
  }, [startTimer]);

  const onStop = useCallback(() => {
    isStoppingRef.current = true;
    clearTimer();

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop(); // Triggers recorder.onstop -> Processing -> Completed
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, [clearTimer]);

  const onRestart = useCallback(async () => {
    isStoppingRef.current = false;
    stopHardware();
    setElapsedSeconds(0);
    setPendingUploads(0);
    setStatus("Ready");
    setMicStatus("idle");
  }, [stopHardware]);

  return {
    status,
    micStatus,
    elapsedSeconds,
    pendingUploads,
    onStart,
    onPause,
    onResume,
    onStop,
    onRestart,
  };
}