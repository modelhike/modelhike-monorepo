import React from 'react';
import Markdoc from '@markdoc/markdoc';
import { CopyButton } from './copy-button';

function Heading({ level, id, children }) {
  const Element = `h${level}`;
  return (
    <Element id={id}>
      {level > 1 ? (
        <a className="heading-link" href={`#${id}`}>{children}<span aria-hidden="true">#</span></a>
      ) : children}
    </Element>
  );
}

function CodeBlock({ children, 'data-language': language }) {
  const code = React.Children.toArray(children).join('');
  return (
    <div className="code-block">
      <div className="code-bar">
        <span>{({ sh: 'Shell', bash: 'Shell', text: 'Output', json: 'JSON', blood: 'Blood', modelhike: 'ModelHike', ts: 'TypeScript' })[language] || language || 'Code'}</span>
        <CopyButton code={code} />
      </div>
      <pre tabIndex={0}><code>{code.trimEnd()}</code></pre>
    </div>
  );
}

function Callout({ kind, title, children }) {
  return (
    <aside className={`callout callout-${kind}`}>
      <strong>{title}</strong>
      {children}
    </aside>
  );
}

function Step({ number, children }) {
  return (
    <section className="step">
      <span className="step-number" aria-label={`Step ${number}`}>{number}</span>
      <div>{children}</div>
    </section>
  );
}

function Hero({ title, highlight, description, children }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <h1>{title} <span>{highlight}</span></h1>
        <p>{description}</p>
        <div className="hero-actions">
          <a className="primary-link" href="/guides/model/">Write your first model <span aria-hidden="true">→</span></a>
          <a className="secondary-link" href="/guides/helpdesk-example/">See the complete example</a>
        </div>
      </div>
      {children}
    </section>
  );
}

function HeroExample({ children }) {
  return (
    <figure className="hero-example">
      <figcaption className="example-title">HelpDesk <span aria-hidden="true">→</span> Requester.ts</figcaption>
      {children}
    </figure>
  );
}

function CardGrid({ children }) {
  return <div className="card-grid">{children}</div>;
}

function LearningPath({ children }) {
  return <nav className="learning-path" aria-label="HelpDesk learning path">{children}</nav>;
}

function Card({ title, href, children }) {
  return (
    <a className="task-card" href={href}>
      <strong>{title}<span aria-hidden="true">↗</span></strong>
      {children}
    </a>
  );
}

function Table({ children }) {
  return <div className="table-wrap" tabIndex={0} role="region" aria-label="Reference table"><table>{children}</table></div>;
}

export function MarkdocContent({ tree }) {
  return Markdoc.renderers.react(tree, React, {
    components: { Heading, CodeBlock, Callout, Step, Hero, HeroExample, CardGrid, Card, LearningPath, DocTable: Table },
  });
}
