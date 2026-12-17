import { useState, useRef, useCallback, useEffect } from "react";

function getSupportedMimeType() {
  const types = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const type of types) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type;
    }
  }
  return "";
}

const CHUNK_DURATION_MS = 5000;

export function useLiveRecorder({ meetingId, uploadChunkFn, finalizeMeetingFn }) {
  const [status, setStatus] = useState("Ready"); // "Ready" | "Recording" | "Paused" | "Processing" | "Completed" | "Failed"
  const [micStatus, setMicStatus] = useState("idle"); // "idle" | "active" | "paused" | "denied" | "error"
  const [captureMode, setCaptureMode] = useState("mic"); // "mic" | "meet"
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingUploads, setPendingUploads] = useState(0);

  // Hardware & queue refs (never trigger re-renders directly)
  const streamsRef = useRef([]);
  const activeStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const recorderRef = useRef(null);
  const mimeTypeRef = useRef("");
  const timerRef = useRef(null);
  const sliceIntervalRef = useRef(null);
  const chunkIndexRef = useRef(0);
  const uploadPromisesRef = useRef([]);
  const isStoppingRef = useRef(false);
  const isPausedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearSliceInterval = useCallback(() => {
    if (sliceIntervalRef.current) {
      clearInterval(sliceIntervalRef.current);
      sliceIntervalRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, [clearTimer]);

  const releaseTracks = useCallback(() => {
    if (streamsRef.current.length > 0) {
      streamsRef.current.forEach((stream) => {
        stream.getTracks().forEach((track) => track.stop());
      });
      streamsRef.current = [];
    }
    activeStreamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopHardware = useCallback(() => {
    clearTimer();
    clearSliceInterval();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    recorderRef.current = null;
    releaseTracks();
  }, [clearTimer, clearSliceInterval, releaseTracks]);

  // Cleanup on component unmount (prevents React Strict Mode double-mic lock)
  useEffect(() => {
    return () => {
      isStoppingRef.current = true;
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

  const finalizeSession = useCallback(async () => {
    setStatus("Processing");
    setMicStatus("idle");

    const minUiDelay = new Promise((r) => setTimeout(r, 500));

    try {
      await Promise.all([
        Promise.allSettled(uploadPromisesRef.current),
        minUiDelay,
      ]);
      if (finalizeMeetingFn) {
        await finalizeMeetingFn(meetingId);
      }
      setStatus("Completed");
    } catch (err) {
      console.error("Finalization error:", err);
      setStatus("Failed");
    } finally {
      releaseTracks();
    }
  }, [finalizeMeetingFn, meetingId, releaseTracks]);

  const createAndStartRecorder = useCallback(
    (stream) => {
      const mimeType = mimeTypeRef.current;
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      const localChunks = [];

      rec.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          localChunks.push(event.data);
        }
      };

      rec.onerror = () => {
        setMicStatus("error");
        setStatus("Failed");
        isStoppingRef.current = true;
        stopHardware();
      };

      rec.onstop = async () => {
        // Upload complete standalone playable WebM blob (with valid header)
        if (localChunks.length > 0) {
          const fullBlob = new Blob(localChunks, {
            type: mimeType || "audio/webm",
          });
          const currentIndex = chunkIndexRef.current++;
          handleChunkUpload(fullBlob, currentIndex);
        }

        // Only finalize after the final slice finishes flushing
        if (isStoppingRef.current) {
          await finalizeSession();
        }
      };

      recorderRef.current = rec;
      rec.start();
    },
    [finalizeSession, handleChunkUpload, stopHardware]
  );

  const onStop = useCallback(() => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    isPausedRef.current = false;
    clearTimer();
    clearSliceInterval();

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop(); // Triggers rec.onstop -> upload last chunk -> finalizeSession -> releaseTracks
      } catch {
        finalizeSession();
      }
    } else {
      finalizeSession();
    }
  }, [clearTimer, clearSliceInterval, finalizeSession]);

  const startSliceLoop = useCallback(() => {
    clearSliceInterval();
    sliceIntervalRef.current = setInterval(() => {
      if (
        isStoppingRef.current ||
        isPausedRef.current ||
        !activeStreamRef.current
      ) {
        return;
      }
      if (recorderRef.current && recorderRef.current.state === "recording") {
        const oldRec = recorderRef.current;
        createAndStartRecorder(activeStreamRef.current);
        try {
          oldRec.stop();
        } catch {
          // Ignore if already stopped
        }
      }
    }, CHUNK_DURATION_MS);
  }, [clearSliceInterval, createAndStartRecorder]);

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

        isStoppingRef.current = false;
        isPausedRef.current = false;
        stopHardware();
        chunkIndexRef.current = 0;
        uploadPromisesRef.current = [];
        setElapsedSeconds(0);
        setPendingUploads(0);

        let recordingStream;

        if (activeMode === "meet") {
          // 1. Capture Google Meet Tab Audio
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });

          if (displayStream.getAudioTracks().length === 0) {
            displayStream.getTracks().forEach((t) => t.stop());
            alert(
              'Browser popup-la "Also share tab audio" toggle-ai kandippa ON pannunga!'
            );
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

        mimeTypeRef.current = getSupportedMimeType();
        activeStreamRef.current = recordingStream;
        setMicStatus("active");

        createAndStartRecorder(recordingStream);
        setStatus("Recording");
        startTimer();
        startSliceLoop();
      } catch (err) {
        console.error("Recording start error:", err);
        stopHardware();
        setMicStatus(err.name === "NotAllowedError" ? "denied" : "error");
        setStatus("Failed");
      }
    },
    [
      captureMode,
      createAndStartRecorder,
      onStop,
      startSliceLoop,
      startTimer,
      stopHardware,
    ]
  );

  const onPause = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      isPausedRef.current = true;
      recorderRef.current.pause();
      clearTimer();
      clearSliceInterval();
      setMicStatus("paused");
      setStatus("Paused");
    }
  }, [clearTimer, clearSliceInterval]);

  const onResume = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "paused") {
      isPausedRef.current = false;
      recorderRef.current.resume();
      startTimer();
      startSliceLoop();
      setMicStatus("active");
      setStatus("Recording");
    }
  }, [startSliceLoop, startTimer]);

  const onRestart = useCallback(async () => {
    isStoppingRef.current = false;
    isPausedRef.current = false;
    stopHardware();
    chunkIndexRef.current = 0;
    uploadPromisesRef.current = [];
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