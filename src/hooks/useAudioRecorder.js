import { useCallback, useEffect, useRef, useState } from "react";
import { meetingApi } from "../services/api";

function getSupportedAudioMimeType() {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const type of candidates) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type;
    }
  }
  return "";
}

export function useAudioRecorder({
  meetingId,
  initialElapsedSeconds = 0,
  initialChunkIndex = 0,
  onElapsedChange,
  onChunkUploaded,
  onError,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [micStatus, setMicStatus] = useState("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(initialElapsedSeconds);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);

  const activeMeetingIdRef = useRef(meetingId || null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const audioCtxRef = useRef(null);
  const meterIntervalRef = useRef(null);
  const timerRef = useRef(null);
  const chunkIndexRef = useRef(initialChunkIndex);
  const uploadQueueRef = useRef([]);

  useEffect(() => {
    if (meetingId) {
      activeMeetingIdRef.current = meetingId;
    }
  }, [meetingId]);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterIntervalRef.current) {
      clearInterval(meterIntervalRef.current);
      meterIntervalRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (onElapsedChange) onElapsedChange(next);
        return next;
      });
    }, 1000);
  }, [onElapsedChange]);

  const stopHardware = useCallback(() => {
    clearTimers();
    if (recorderRef.current) {
      // Prevent final trailing chunk upload when discarding/stopping hardware directly
      recorderRef.current.ondataavailable = null;
      if (recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore if already inactive
        }
      }
      recorderRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsRecording(false);
    setIsPaused(false);
    setAudioLevel(0);
    setMicStatus("idle");
  }, [clearTimers]);

  useEffect(() => {
    return () => {
      stopHardware();
    };
  }, [stopHardware]);

  const uploadChunk = useCallback(
    (targetMeetingId, blob, index) => {
      if (!targetMeetingId || !blob || blob.size === 0) return;

      const startOffset = index * 5.0;
      const duration = 5.0;

      setUploadingCount((prev) => prev + 1);

      const task = meetingApi
        .uploadChunk(targetMeetingId, blob, index, startOffset, duration)
        .then(() => {
          if (onChunkUploaded) onChunkUploaded(index);
        })
        .catch((err) => {
          console.error(`Chunk ${index} failed:`, err);
          if (onError) onError(`Chunk upload warning: ${err.message}`);
        })
        .finally(() => {
          setUploadingCount((prev) => Math.max(0, prev - 1));
        });

      uploadQueueRef.current.push(task);
    },
    [onChunkUploaded, onError]
  );

  const startRecording = useCallback(
    async (explicitMeetingId) => {
      const targetId = explicitMeetingId || activeMeetingIdRef.current;
      if (!targetId) {
        if (onError) onError("No active meeting ID found for recording.");
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicStatus("error");
        if (onError)
          onError("Microphone API unavailable. Use localhost or HTTPS.");
        return;
      }

      try {
        stopHardware();
        activeMeetingIdRef.current = targetId;
        chunkIndexRef.current = 0;
        uploadQueueRef.current = [];
        setUploadingCount(0);

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        streamRef.current = stream;

        // Throttled to 220ms + state deduplication to avoid excessive context re-renders
        try {
          const AudioContextCls =
            window.AudioContext || window.webkitAudioContext;
          if (AudioContextCls) {
            const audioCtx = new AudioContextCls();
            if (audioCtx.state === "suspended") {
              await audioCtx.resume();
            }
            audioCtxRef.current = audioCtx;
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 128;
            source.connect(analyser);

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            meterIntervalRef.current = setInterval(() => {
              analyser.getByteFrequencyData(dataArray);
              let sum = 0;
              for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
              const avg = sum / dataArray.length;
              const nextLevel = Math.min(100, Math.round((avg / 128) * 100));
              setAudioLevel((prev) =>
                Math.abs(prev - nextLevel) < 3 ? prev : nextLevel
              );
            }, 220);
          }
        } catch {
          // Audio level meter is optional
        }

        const mimeType = getSupportedAudioMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, {
              mimeType,
              audioBitsPerSecond: 64000, // Compact 64kbps Opus for fast chunk uploads
            })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            const idx = chunkIndexRef.current++;
            uploadChunk(targetId, event.data, idx);
          }
        };

        recorder.onerror = (event) => {
          setMicStatus("error");
          if (onError)
            onError(event?.error?.message || "Microphone recording error.");
          stopHardware();
        };

        recorderRef.current = recorder;
        recorder.start(5000);
        setIsRecording(true);
        setIsPaused(false);
        setMicStatus("active");
        startTimer();
      } catch (err) {
        console.error("getUserMedia error:", err);
        setMicStatus(err.name === "NotAllowedError" ? "denied" : "error");
        setIsRecording(false);
        if (onError) {
          onError(
            err.name === "NotAllowedError"
              ? "Microphone permission denied. Allow mic access in browser settings."
              : `Microphone error: ${err.message}`
          );
        }
        throw err;
      }
    },
    [onError, startTimer, stopHardware, uploadChunk]
  );

  const pauseRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.pause();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsPaused(true);
      setAudioLevel(0);
      setMicStatus("paused");
    }
  }, []);

  const resumeRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "paused") {
      recorderRef.current.resume();
      startTimer();
      setIsPaused(false);
      setMicStatus("active");
    }
  }, [startTimer]);

  const stopRecording = useCallback(async () => {
    const targetId = activeMeetingIdRef.current;
    clearTimers();

    await new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === "inactive") {
        resolve();
        return;
      }
      rec.onstop = () => resolve();
      rec.stop();
    });
    recorderRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setIsRecording(false);
    setIsPaused(false);
    setAudioLevel(0);
    setMicStatus("idle");

    await Promise.allSettled(uploadQueueRef.current);
    uploadQueueRef.current = [];

    if (!targetId) return null;
    return await meetingApi.stopMeeting(targetId);
  }, [clearTimers]);

  const cancelRecording = useCallback(() => {
    activeMeetingIdRef.current = null;
    stopHardware();
    setElapsedSeconds(0);
    setUploadingCount(0);
    chunkIndexRef.current = 0;
    uploadQueueRef.current = [];
  }, [stopHardware]);

  const resetTimer = useCallback(() => {
    clearTimers();
    setElapsedSeconds(0);
    setUploadingCount(0);
    setIsRecording(false);
    setIsPaused(false);
    setAudioLevel(0);
    setMicStatus("idle");
    chunkIndexRef.current = 0;
    uploadQueueRef.current = [];
  }, [clearTimers]);

  return {
    isRecording,
    isPaused,
    micStatus,
    elapsedSeconds,
    uploadingCount,
    pendingUploads: uploadingCount,
    audioLevel,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    resetTimer,
  };
}