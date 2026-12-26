'use client';

import { useEffect, useRef, useState } from 'react';

const suggestions = [
  { title: 'Generate the HelpDesk frontend', href: '/quickstart/' },
  { title: 'CLI commands', href: '/reference/cli/' },
  { title: 'DSL specifications', href: '/reference/dsl/' },
];

function findMatches(index, query) {
  const phrase = query.toLowerCase().trim();
  if (!phrase) return suggestions;
  const words = phrase.split(/\s+/);
  return index.flatMap((entry) => {
    const title = entry.title.toLowerCase();
    const page = entry.page.toLowerCase();
    const text = entry.text.toLowerCase();
    if (!words.every((word) => title.includes(word) || page.includes(word) || text.includes(word))) return [];
    const score = (title.includes(phrase) ? 20 : 0) + (page.includes(phrase) ? 4 : 0)
      + words.filter((word) => title.includes(word)).length * 3;
    return [{ entry, score }];
  }).sort((first, second) => second.score - first.score).slice(0, 9).map(({ entry }) => entry);
}

export function Search() {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const field = useRef(null);
  const pending = useRef(null);
  const [index, setIndex] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('idle');

  function openSearch() {
    if (dialog.current.open) return;
    dialog.current.showModal();
    field.current.focus();
    if (pending.current) return;
    setStatus('loading');
    pending.current = fetch('/search-index.json')
      .then((response) => {
        if (!response.ok) throw new Error('Search index could not be loaded');
        return response.json();
      })
      .then((entries) => {
        setIndex(entries);
        setStatus('ready');
      })
      .catch(() => {
        setStatus('error');
        pending.current = null;
      });
  }

  useEffect(() => {
    function shortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        trigger.current.click();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  const results = findMatches(index, query);
  return (
    <>
      <button type="button" className="search-trigger" ref={trigger} onClick={openSearch}>
        <span className="search-icon" aria-hidden="true" />
        <span>Search docs</span><kbd aria-hidden="true">⌘ / Ctrl K</kbd>
      </button>
      <dialog
        className="search-dialog"
        ref={dialog}
        aria-labelledby="search-title"
        onClose={() => trigger.current.focus()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            dialog.current.close();
          }
        }}
      >
        <div className="search-dialog-top">
          <h2 id="search-title">Search documentation</h2>
          <button type="button" onClick={() => dialog.current.close()} aria-label="Close search">×</button>
        </div>
        <form role="search" onSubmit={(event) => {
          event.preventDefault();
          if (results[0]) {
            dialog.current.close();
            window.location.assign(results[0].href);
          }
        }}>
          <input aria-label="Search query" placeholder="Search commands, guides, and syntax…" type="search" ref={field} value={query} onChange={(event) => setQuery(event.target.value)} />
        </form>
        <div className="search-results">
          {query.trim() && <p className="search-status" role="status">
            {status === 'loading' ? 'Loading search…' : status === 'error' ? 'Search could not load. Reopen search to retry.' : results.length ? `${results.length} results` : 'No results found.'}
          </p>}
          <ul>
            {results.map((result) => <li key={result.href}>
              <a href={result.href} onClick={() => dialog.current.close()}>
                {result.title}{result.page && result.page !== result.title && <small>{result.page}</small>}
              </a>
            </li>)}
          </ul>
        </div>
      </dialog>
    </>
  );
}
