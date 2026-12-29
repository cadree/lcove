import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

function getWebSpeechConstructor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  // Never start Web Speech inside the native webview. Older iOS builds do not
  // include NSSpeechRecognitionUsageDescription, and invoking speech there can crash.
  if (Capacitor.isNativePlatform()) return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface UseVoiceInputOptions {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  lang?: string;
}

export function useVoiceInput({ onTranscript, onError, lang = "en-US" }: UseVoiceInputOptions) {
  const isNative = Capacitor.isNativePlatform();
  const nativeSpeechAvailable = isNative && Capacitor.isPluginAvailable("SpeechRecognition");
  const [supported, setSupported] = useState<boolean>(() =>
    isNative ? false : Boolean(getWebSpeechConstructor()),
  );
  const [listening, setListening] = useState(false);

  const webRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!nativeSpeechAvailable) return;
    let cancelled = false;
    SpeechRecognition.available()
      .then(({ available }) => {
        if (!cancelled) setSupported(Boolean(available));
      })
      .catch(() => {
        if (!cancelled) setSupported(false);
      });
    return () => {
      cancelled = true;
    };
  }, [nativeSpeechAvailable]);

  const stop = useCallback(async () => {
    setListening(false);
    if (nativeSpeechAvailable) {
      await SpeechRecognition.stop().catch(() => {});
      await SpeechRecognition.removeAllListeners().catch(() => {});
      return;
    }
    if (webRecRef.current) {
      try {
        webRecRef.current.stop();
      } catch {
        // already stopped
      }
      webRecRef.current = null;
    }
  }, [isNative]);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  const start = useCallback(async () => {
    if (!supported) return;
    if (listening) {
      await stop();
      return;
    }

    if (isNative) {
      if (!nativeSpeechAvailable) return;
      try {
        const perm = await SpeechRecognition.checkPermissions();
        if (perm.speechRecognition !== "granted") {
          const req = await SpeechRecognition.requestPermissions();
          if (req.speechRecognition !== "granted") {
            onErrorRef.current?.("Microphone or speech permission was denied.");
            return;
          }
        }
        setListening(true);
        await SpeechRecognition.removeAllListeners().catch(() => {});
        await SpeechRecognition.addListener("partialResults", (data) => {
          const text = data.matches?.[0]?.trim();
          if (text) onTranscriptRef.current(text, false);
        });
        await SpeechRecognition.addListener("listeningState", (data) => {
          if (data.status === "stopped") setListening(false);
        });
        const res = await SpeechRecognition.start({
          language: lang,
          maxResults: 1,
          partialResults: true,
          popup: false,
        });
        const finalText = res.matches?.[0]?.trim();
        if (finalText) onTranscriptRef.current(finalText, true);
      } catch (err) {
        setListening(false);
        onErrorRef.current?.(err instanceof Error ? err.message : "Could not start voice input.");
      }
      return;
    }

    const Ctor = getWebSpeechConstructor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        let combined = "";
        let isFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          combined += item[0]?.transcript || "";
          if (item.isFinal) isFinal = true;
        }
        const trimmed = combined.trim();
        if (trimmed) onTranscriptRef.current(trimmed, isFinal);
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          onErrorRef.current?.("Microphone permission was denied. You can keep typing.");
        } else if (event.error !== "aborted" && event.error !== "no-speech") {
          onErrorRef.current?.("Voice input could not hear you. Try again or type.");
        }
      };
      rec.onend = () => {
        setListening(false);
        webRecRef.current = null;
      };
      webRecRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      onErrorRef.current?.("Voice input is unavailable right now.");
    }
  }, [isNative, nativeSpeechAvailable, lang, listening, stop, supported]);

  return { supported, listening, start, stop };
}
