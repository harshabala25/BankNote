"use client";

import { useEffect, useRef, useState } from "react";
import { ActivityLog } from "@/components/ActivityLog";
import { Results } from "@/components/Results";
import { UploadBox } from "@/components/UploadBox";
import { analyzeStatement } from "@/lib/analyze-client";
import { MAX_PDF_BYTES, TOO_LARGE_MESSAGE } from "@/lib/limits";
import type { AuditResult, StreamEvent } from "@/lib/types";

export default function Home() {
  const [messages, setMessages] = useState<string[]>([]);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function handleEvent(event: StreamEvent) {
    switch (event.type) {
      case "status":
        setMessages((previous) => [...previous, event.message]);
        break;
      case "result":
        setResult(event.data);
        setRunning(false);
        break;
      case "error":
        setError(event.message);
        setRunning(false);
        break;
    }
  }

  async function start(file: File) {
    setMessages([]);
    setResult(null);
    setError(null);

    if (file.size > MAX_PDF_BYTES) {
      setError(TOO_LARGE_MESSAGE);
      return;
    }

    setRunning(true);
    request.current = new AbortController();
    const { signal } = request.current;
    try {
      await analyzeStatement(file, handleEvent, signal);
    } catch {
      if (signal.aborted) return;
      handleEvent({
        type: "error",
        message: "Something went wrong. Please try again.",
      });
    }
  }

  async function startSample() {
    try {
      const response = await fetch("/sample-statement.pdf");
      if (!response.ok) throw new Error("Sample missing");
      await start(new File([await response.blob()], "sample-statement.pdf"));
    } catch {
      setError("Couldn't load the sample statement. Please try again.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-8 sm:py-12">
      <header className="text-center">
        <h1 className="text-3xl font-bold">BankNote</h1>
        <p className="mt-2 text-zinc-500">
          Find the subscriptions on your statement and what you could save.
        </p>
      </header>
      <UploadBox disabled={running} onFile={start} onSample={startSample} />
      <p className="text-center text-sm text-zinc-500">
        Your PDF is sent to Google&apos;s Gemini API for analysis, and service names
        are searched with Tavily. BankNote doesn&apos;t store your PDF or cancel
        anything for you.
      </p>
      {(running || messages.length > 0) && (
        <ActivityLog messages={messages} running={running} />
      )}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {result && <Results result={result} />}
    </main>
  );
}
