import { useCallback, useEffect, useRef, useState } from "react";
import { meetingApi } from "../services/api";

const CHUNK_DURATION_MS = 5000;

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
  const chunkCycleTimerRef = useRef(null);
  const chunkIndexRef = useRef(initialChunkIndex);
  const uploadQueueRef = useRef([]);
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const isStoppingRef = useRef(false);
  const mimeTypeRef = useRef("");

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
    if (chunkCycleTimerRef.current) {
      clearTimeout(chunkCycleTimerRef.current);
      chunkCycleTimerRef.current = null;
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

  const uploadChunk = useCallback(
    (targetMeetingId, blob, index) => {
      if (!targetMeetingId || !blob || blob.size === 0) return;

      const startOffset = index * (CHUNK_DURATION_MS / 1000);
      const duration = CHUNK_DURATION_MS / 1000;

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

  const stopHardware = useCallback(() => {
    isRecordingRef.current = false;
    isPausedRef.current = false;
    isStoppingRef.current = true;
    clearTimers();

    if (recorderRef.current) {
      recorderRef.current.ondataavailable = null;
      recorderRef.current.onstop = null;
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

  // Spawns a fresh MediaRecorder for each 5s segment so EVERY chunk has a valid WebM header
  const startNextSegment = useCallback(() => {
    const stream = streamRef.current;
    const targetId = activeMeetingIdRef.current;
    if (
      !stream ||
      !targetId ||
      !isRecordingRef.current ||
      isPausedRef.current ||
      isStoppingRef.current
    ) {
      return;
    }

    const mimeType = mimeTypeRef.current;
    let recorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, {
            mimeType,
            audioBitsPerSecond: 64000,
          })
        : new MediaRecorder(stream);
    } catch (err) {
      console.error("Failed to create MediaRecorder:", err);
      setMicStatus("error");
      if (onError) onError(`Recorder error: ${err.message}`);
      return;
    }

    const segmentChunks = [];

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        segmentChunks.push(event.data);
      }
    };

    recorder.onstop = () => {
      if (segmentChunks.length > 0 && targetId) {
        const blobType =
          mimeType || segmentChunks[0]?.type || "audio/webm";
        const completeBlob = new Blob(segmentChunks, { type: blobType });
        const idx = chunkIndexRef.current++;
        uploadChunk(targetId, completeBlob, idx);
      }
    };

    recorder.onerror = (event) => {
      setMicStatus("error");
      if (onError) {
        onError(event?.error?.message || "Microphone recording error.");
      }
      stopHardware();
    };

    recorderRef.current = recorder;
    recorder.start(); // No timeslice -> produces a single complete standalone file on stop()

    chunkCycleTimerRef.current = setTimeout(() => {
      if (
        !isRecordingRef.current ||
        isPausedRef.current ||
        isStoppingRef.current
      ) {
        return;
      }
      // Start the next segment immediately after stopping the current one
      if (recorder.state === "recording") {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors
        }
      }
      startNextSegment();
    }, CHUNK_DURATION_MS);
  }, [onError, stopHardware, uploadChunk]);

  const startRecording = useCallback(
    async (explicitMeetingId) => {
      const targetId = explicitMeetingId || activeMeetingIdRef.current;
      if (!targetId) {
        if (onError) onError("No active meeting ID found for recording.");
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicStatus("error");
        if (onError) {
          onError("Microphone API unavailable. Use localhost or HTTPS.");
        }
        return;
      }

      try {
        stopHardware();
        isStoppingRef.current = false;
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
        mimeTypeRef.current = getSupportedAudioMimeType();

        // Live audio level meter (throttled to 220ms)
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

        isRecordingRef.current = true;
        isPausedRef.current = false;
        setIsRecording(true);
        setIsPaused(false);
        setMicStatus("active");
        startTimer();
        startNextSegment();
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
    [onError, startNextSegment, startTimer, stopHardware]
  );

  const pauseRecording = useCallback(() => {
    if (!isRecordingRef.current || isPausedRef.current) return;
    isPausedRef.current = true;

    if (chunkCycleTimerRef.current) {
      clearTimeout(chunkCycleTimerRef.current);
      chunkCycleTimerRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === "recording") {
      try {
        recorderRef.current.stop(); // Flushes the current segment cleanly
      } catch {
        // Ignore
      }
    }

    setIsPaused(true);
    setAudioLevel(0);
    setMicStatus("paused");
  }, []);

  const resumeRecording = useCallback(() => {
    if (!isRecordingRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    setIsPaused(false);
    setMicStatus("active");
    startTimer();
    startNextSegment();
  }, [startNextSegment, startTimer]);

  const stopRecording = useCallback(
    async ({ skipFinalize = false } = {}) => {
      const targetId = activeMeetingIdRef.current;
      isRecordingRef.current = false;
      isPausedRef.current = false;
      isStoppingRef.current = true;
      clearTimers();

      await new Promise((resolve) => {
        const rec = recorderRef.current;
        if (!rec || rec.state === "inactive") {
          resolve();
          return;
        }
        const prevOnStop = rec.onstop;
        rec.onstop = (ev) => {
          if (typeof prevOnStop === "function") prevOnStop(ev);
          resolve();
        };
        try {
          rec.stop();
        } catch {
          resolve();
        }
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

      if (skipFinalize || !targetId) return null;
      return await meetingApi.stopMeeting(targetId);
    },
    [clearTimers]
  );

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
    isRecordingRef.current = false;
    isPausedRef.current = false;
    isStoppingRef.current = false;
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