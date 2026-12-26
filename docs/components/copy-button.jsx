'use client';

import { useState } from 'react';

export function CopyButton({ code }) {
  const [status, setStatus] = useState('Copy');

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('Copied');
    } catch {
      setStatus('Copy unavailable');
    }
  }

  return <button className="copy-button" type="button" onClick={copy} aria-live="polite">{status}</button>;
}
