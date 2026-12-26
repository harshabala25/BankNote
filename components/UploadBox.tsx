"use client";

interface UploadBoxProps {
  disabled: boolean;
  onFile: (file: File) => void;
  onSample: () => void;
}

export function UploadBox({ disabled, onFile, onSample }: UploadBoxProps) {
  return (
    <section className="flex flex-col items-center gap-3">
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files[0];
          if (file && !disabled) onFile(file);
        }}
        className={`w-full rounded-xl border-2 border-dashed border-zinc-300 p-6 text-center sm:p-10 focus-within:border-emerald-600 dark:border-zinc-700 ${
          disabled ? "opacity-50" : "cursor-pointer hover:border-emerald-600"
        }`}
      >
        <span className="block font-medium">
          Drop a statement PDF here or click to choose
        </span>
        <span className="mt-1 block text-sm text-zinc-500">PDF, max 4 MB</span>
        <input
          type="file"
          accept="application/pdf"
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = "";
          }}
        />
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={onSample}
        className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
      >
        Try Sample Statement
      </button>
    </section>
  );
}
