import { readPage, sourceHref } from '../lib/content.mjs';
import { groups, learningPath } from '../lib/pages.mjs';
import { MarkdocContent } from './markdoc';
import { Search } from './search';

function NavigationLinks({ pages, page }) {
  return (
    <ul>
      {pages.map(({ href, title }) => {
        const current = page.href === href ? 'page' : undefined;
        const withinSection = href === '/reference/dsl/' && page.href.startsWith(href);
        return (
          <li key={href}>
            <a href={href} aria-current={current || (withinSection ? 'location' : undefined)}>{title}</a>
          </li>
        );
      })}
    </ul>
  );
}

function Navigation({ page, activeGroup }) {
  return (
    <nav aria-label="Documentation">
      {groups.map((group) => group.collapsible ? (
        <details key={group.title} className="nav-group nav-disclosure" open={activeGroup === group}>
          <summary>{group.title}</summary>
          <NavigationLinks pages={group.pages} page={page} />
        </details>
      ) : (
        <section key={group.title} className="nav-group" aria-label={group.title}>
          <p>{group.title}</p>
          <NavigationLinks pages={group.pages} page={page} />
        </section>
      ))}
    </nav>
  );
}

function Contents({ headings }) {
  const entries = headings.filter(({ level }) => level === 2 || level === 3);
  if (!entries.length) return null;

  return (
    <nav aria-label="On this page" className="contents">
      <strong>On this page</strong>
      <ul>{entries.map(({ id, title, level }) => (
        <li key={id} className={level === 3 ? 'toc-nested' : undefined}>
          <a href={`#${id}`}>{title}</a>
        </li>
      ))}</ul>
    </nav>
  );
}

function LessonNavigation({ page }) {
  const index = learningPath.indexOf(page);
  if (index === -1) return null;
  const previous = learningPath[index - 1];
  const next = learningPath[index + 1];
  return (
    <nav className="lesson-navigation" aria-label="Continue the HelpDesk learning path">
      {previous && <a href={previous.href} rel="prev">
        <span><span aria-hidden="true">← </span>Previous</span>
        <strong>{previous.title}</strong>
      </a>}
      {next && <a className="next-lesson" href={next.href} rel="next">
        <span>Next<span aria-hidden="true"> →</span></span>
        <strong>{next.title}</strong>
      </a>}
    </nav>
  );
}

export function Document({ page }) {
  const { headings, tree } = readPage(page);
  const isHome = page.href === '/';
  const group = groups.find(({ pages }) => pages.some(({ href }) => href === page.href
    || (href === '/reference/dsl/' && page.href.startsWith(href))));
  const isSpecification = page.href !== '/reference/dsl/' && page.href.startsWith('/reference/dsl/');

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="masthead">
        <div className="masthead-inner">
          <a className="wordmark" href="/" aria-label="ModelHike documentation home">
            <span className="brand-icon" aria-hidden="true" />
            ModelHike <span className="brand-docs">Docs</span>
          </a>
          <Search />
          <a className="github-link" href="https://github.com/modelhike/modelhike-monorepo">GitHub <span aria-hidden="true">↗</span></a>
        </div>
      </header>
      <div className={`site-grid${isHome ? ' home-grid' : ''}`}>
        <aside className="desktop-nav"><Navigation page={page} activeGroup={group} /></aside>
        <details className="mobile-nav">
          <summary>Browse documentation</summary>
          <Navigation page={page} activeGroup={group} />
        </details>
        <main id="main" className={isHome ? 'home-content' : 'doc-content'} tabIndex={-1}>
          {!isHome && <p className="breadcrumb">
            <a href="/">Docs</a><span aria-hidden="true">/</span>
            {isSpecification ? <a href="/reference/dsl/">DSL specifications</a> : group?.title}
          </p>}
          <MarkdocContent tree={tree} />
          <LessonNavigation page={page} />
          <footer className="doc-footer">
            <a href={sourceHref(page)}>View page source <span aria-hidden="true">↗</span></a>
          </footer>
        </main>
        {!isHome && <Contents headings={headings} />}
      </div>
    </>
  );
}
