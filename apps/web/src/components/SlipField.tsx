'use client';
import { HINTS } from '@pocket-ledger/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));

/**
 * One slip photo: choose a file, drop it here, or paste it with Ctrl+V.
 * Shows the photo before it is saved, because a saved slip cannot be removed.
 */
export function SlipField({ label, file, onFile, disabled }: {
  label: string; file: File | null; onFile: (file: File | null) => void; disabled?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const take = useCallback(async (next: File | undefined) => {
    try {
      if (!next) throw new Error('No file');
      (await createImageBitmap(next)).close(); // proves the browser can really read it
      setError(null);
      onFile(next);
    } catch {
      setError('Yeh photo nahi khul saki. JPG ya PNG photo lagayein.');
    }
  }, [onFile]);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (disabled) return;
    const paste = (e: ClipboardEvent) => {
      // Several fields can be on the page. Only the one the user can reach listens.
      if (e.defaultPrevented) return; // another slip field took it
      const own = box.current?.closest('dialog') ?? null;
      if (own ? !own.open : document.querySelector('dialog[open]')) return;
      // A split payment has one field per bank: fill the first empty one.
      if (file && box.current?.closest('form')?.querySelector('[data-slip="empty"]')) return;
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!image) return; // ordinary text goes to whichever input has the cursor
      e.preventDefault();
      void take(image);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [disabled, take, file]);

  // A photo dropped just outside the box would otherwise open in the tab and lose the form.
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  return (
    <div ref={box} data-slip={file ? 'full' : 'empty'} role="group" aria-label={label} className="text-sm">
      <p className="font-medium">{label}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) void take(e.dataTransfer.files[0]);
        }}
        className={`mt-1 flex min-h-20 flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 ${over ? 'border-brand bg-brand-tint' : 'border-soft/60 bg-field'}`}
      >
        {file && preview ? (
          <>
            <img src={preview} alt="Selected slip" className="h-16 w-16 rounded border border-rule object-cover" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <button type="button" className="btn-text btn-danger" disabled={disabled} onClick={() => onFile(null)}>Remove</button>
          </>
        ) : (
          <>
            <label className={`btn-quiet has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${disabled ? 'opacity-50' : ''}`}>
              Choose file
              <input type="file" accept="image/*" className="sr-only" disabled={disabled}
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = ''; // so the same file can be chosen again after Remove
                  if (chosen) void take(chosen);
                }} />
            </label>
            <span className="min-w-40 flex-1 text-xs text-soft">{HINTS.slipWeb}</span>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-out">{error}</p>}
    </div>
  );
}
