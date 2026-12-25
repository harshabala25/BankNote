"use client";

import { useEffect, useRef, useState } from "react";
import { ActivityLog } from "@/components/ActivityLog";
import { Results } from "@/components/Results";
import { UploadBox } from "@/components/UploadBox";
import { mockEvents } from "@/lib/mock";
import type { AuditResult, StreamEvent } from "@/lib/types";

export default function Home() {
  const [messages, setMessages] = useState<string[]>([]);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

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

  // Mock run: plays fake events on a timer. The file is not read or sent yet.
  function start() {
    setMessages([]);
    setResult(null);
    setError(null);
    setRunning(true);
    timers.current = mockEvents.map((event, i) =>
      window.setTimeout(() => handleEvent(event), (i + 1) * 600),
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-12">
      <header className="text-center">
        <h1 className="text-3xl font-bold">BankNote</h1>
        <p className="mt-2 text-zinc-500">
          Find the subscriptions on your statement and what you could save.
        </p>
      </header>
      <UploadBox disabled={running} onFile={start} onSample={start} />
      {messages.length > 0 && <ActivityLog messages={messages} />}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {result && <Results result={result} />}
    </main>
  );
}
