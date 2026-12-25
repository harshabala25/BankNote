export function ActivityLog({ messages }: { messages: string[] }) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">Activity</h2>
      <ol
        aria-live="polite"
        className="list-decimal space-y-1 rounded-xl bg-zinc-100 py-3 pr-4 pl-9 font-mono text-sm dark:bg-zinc-900"
      >
        {messages.map((message, i) => (
          <li key={i}>{message}</li>
        ))}
      </ol>
    </section>
  );
}
