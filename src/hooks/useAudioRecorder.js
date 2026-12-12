import { useCallback, useEffect, useRef, useState } from "react";
import { meetingApi } from "../services/api";

const CHUNK_INTERVAL_MS = 5000;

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
  const [elapsedSeconds, setElapsedSeconds] = useState(initialElapsedSeconds);
  const [audioLevel, setAudioLevel] = useState(0);
  const [uploadingCount, setUploadingCount] = useState(0);

  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunkIndexRef = useRef(initialChunkIndex);
  const offsetSecondsRef = useRef(initialElapsedSeconds);
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const cycleTimerRef = useRef(null);
  const elapsedTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!isRecordingRef.current) {
      setElapsedSeconds(initialElapsedSeconds);
      offsetSecondsRef.current = initialElapsedSeconds;
      chunkIndexRef.current = initialChunkIndex;
    }
  }, [initialElapsedSeconds, initialChunkIndex]);

  const cleanupAudioMeter = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback((stream) => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((sum, v) => sum + v, 0) / dataArray.length;
        setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
        rafRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();
    } catch {
      // Visualizer optional
    }
  }, []);

  const sendChunkBlob = useCallback(
    async (blob, index, startOffset, duration) => {
      if (!blob || blob.size === 0 || !meetingId) return;
      setUploadingCount((c) => c + 1);
      try {
        await meetingApi.uploadChunk(meetingId, blob, index, startOffset, duration);
        if (onChunkUploaded) onChunkUploaded(index);
      } catch (err) {
        if (onError) onError(`Chunk #${index + 1} upload failed: ${err.message}`);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    },
    [meetingId, onChunkUploaded, onError]
  );

  const recordSingleSegment = useCallback(() => {
    if (!streamRef.current || !isRecordingRef.current || isPausedRef.current) return;

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";

    const recorder = new MediaRecorder(streamRef.current, { mimeType });
    recorderRef.current = recorder;
    const chunks = [];
    const currentIndex = chunkIndexRef.current;
    const currentOffset = offsetSecondsRef.current;
    const segmentStartTime = Date.now();

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.onstop = () => {
      const actualDuration = Math.max(
        0.5,
        Number(((Date.now() - segmentStartTime) / 1000).toFixed(2))
      );
      const blob = new Blob(chunks, { type: mimeType });
      chunkIndexRef.current += 1;
      offsetSecondsRef.current = Number((currentOffset + actualDuration).toFixed(2));
      sendChunkBlob(blob, currentIndex, currentOffset, actualDuration);

      if (isRecordingRef.current && !isPausedRef.current) {
        recordSingleSegment();
      }
    };

    recorder.start();

    cycleTimerRef.current = setTimeout(() => {
      if (recorder.state === "recording") {
        recorder.stop();
      }
    }, CHUNK_INTERVAL_MS);
  }, [sendChunkBlob]);

  const startRecording = useCallback(
    async (overrideMeetingId) => {
      const targetId = overrideMeetingId || meetingId;
      if (!targetId) {
        if (onError) onError("Create a meeting session before starting recording.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        streamRef.current = stream;
        isRecordingRef.current = true;
        isPausedRef.current = false;
        setIsRecording(true);
        setIsPaused(false);

        startAudioMeter(stream);
        await meetingApi.setStatus(targetId, "Recording");

        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = setInterval(() => {
          if (isRecordingRef.current && !isPausedRef.current) {
            setElapsedSeconds((prev) => {
              const next = prev + 1;
              if (onElapsedChange) onElapsedChange(next);
              return next;
            });
          }
        }, 1000);

        recordSingleSegment();
      } catch (err) {
        if (onError) {
          onError(`Microphone access error: ${err.message || "Permission denied"}`);
        }
      }
    },
    [meetingId, onElapsedChange, onError, recordSingleSegment, startAudioMeter]
  );

  const pauseRecording = useCallback(async () => {
    if (!isRecordingRef.current || isPausedRef.current) return;
    isPausedRef.current = true;
    setIsPaused(true);
    clearTimeout(cycleTimerRef.current);
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
    if (meetingId) {
      await meetingApi.setStatus(meetingId, "Paused").catch(() => {});
    }
  }, [meetingId]);

  const resumeRecording = useCallback(async () => {
    if (!isRecordingRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    setIsPaused(false);
    if (meetingId) {
      await meetingApi.setStatus(meetingId, "Recording").catch(() => {});
    }
    recordSingleSegment();
  }, [meetingId, recordSingleSegment]);

  const stopRecording = useCallback(async () => {
    isRecordingRef.current = false;
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);

    clearTimeout(cycleTimerRef.current);
    clearInterval(elapsedTimerRef.current);

    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    cleanupAudioMeter();

    if (meetingId) {
      await new Promise((r) => setTimeout(r, 900));
      return meetingApi.stopMeeting(meetingId);
    }
    return null;
  }, [cleanupAudioMeter, meetingId]);

  const resetTimer = useCallback(() => {
    setElapsedSeconds(0);
    chunkIndexRef.current = 0;
    offsetSecondsRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      clearTimeout(cycleTimerRef.current);
      clearInterval(elapsedTimerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      cleanupAudioMeter();
    };
  }, [cleanupAudioMeter]);

  return {
    isRecording,
    isPaused,
    elapsedSeconds,
    audioLevel,
    uploadingCount,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    resetTimer,
  };
}
