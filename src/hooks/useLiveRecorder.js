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
  const [captureMode, setCaptureMode] = useState("mic"); // "mic" | "meet"
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingUploads, setPendingUploads] = useState(0);

  // Hardware & queue refs (never trigger re-renders directly)
  const streamsRef = useRef([]);
  const audioCtxRef = useRef(null);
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
    if (streamsRef.current.length > 0) {
      streamsRef.current.forEach((stream) => {
        stream.getTracks().forEach((track) => track.stop());
      });
      streamsRef.current = [];
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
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

  const onStop = useCallback(() => {
    isStoppingRef.current = true;
    clearTimer();

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop(); // Triggers recorder.onstop -> Processing -> Completed
    }
    if (streamsRef.current.length > 0) {
      streamsRef.current.forEach((stream) => {
        stream.getTracks().forEach((track) => track.stop());
      });
      streamsRef.current = [];
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, [clearTimer]);

  const onStart = useCallback(
    async (requestedMode) => {
      const activeMode = requestedMode || captureMode;
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setMicStatus("error");
          setStatus("Failed");
          alert("Audio capture requires HTTPS or localhost.");
          return;
        }

        stopHardware();
        isStoppingRef.current = false;
        chunkIndexRef.current = 0;
        uploadPromisesRef.current = [];
        setElapsedSeconds(0);
        setPendingUploads(0);

        let recordingStream;

        if (activeMode === "meet") {
          // 1. Capture Google Meet Tab Audio
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true, // Browser requires video: true to allow tab audio capture
            audio: true,
          });

          if (displayStream.getAudioTracks().length === 0) {
            displayStream.getTracks().forEach((t) => t.stop());
            alert('Browser popup-la "Also share tab audio" toggle-ai kandippa ON pannunga!');
            setStatus("Ready");
            return;
          }

          // 2. Capture User Microphone Audio
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });

          // 3. Mix Tab Audio + Mic Audio into a single stream
          const audioCtx = new AudioContext();
          const destination = audioCtx.createMediaStreamDestination();

          audioCtx.createMediaStreamSource(displayStream).connect(destination);
          audioCtx.createMediaStreamSource(micStream).connect(destination);

          streamsRef.current = [displayStream, micStream];
          audioCtxRef.current = audioCtx;
          recordingStream = destination.stream;

          // Auto-stop if user clicks Chrome's floating "Stop sharing" button
          const videoTrack = displayStream.getVideoTracks()[0];
          if (videoTrack) {
            videoTrack.onended = () => {
              if (!isStoppingRef.current) onStop();
            };
          }
        } else {
          // Mic Only Mode
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          streamsRef.current = [micStream];
          recordingStream = micStream;
        }

        setMicStatus("active");

        const mimeType = getSupportedMimeType();
        const recorder = mimeType
          ? new MediaRecorder(recordingStream, { mimeType })
          : new MediaRecorder(recordingStream);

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
        console.error("Recording start error:", err);
        stopHardware();
        setMicStatus(err.name === "NotAllowedError" ? "denied" : "error");
        setStatus("Failed");
      }
    },
    [
      captureMode,
      meetingId,
      finalizeMeetingFn,
      handleChunkUpload,
      onStop,
      startTimer,
      stopHardware,
    ]
  );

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
    captureMode,
    setCaptureMode,
    elapsedSeconds,
    pendingUploads,
    onStart,
    onPause,
    onResume,
    onStop,
    onRestart,
  };
}