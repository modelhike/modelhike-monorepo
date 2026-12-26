import { existsSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import Markdoc from '@markdoc/markdoc';
import GithubSlugger from 'github-slugger';
import { pages } from './pages.mjs';

const root = resolve(process.cwd(), '..');
const bySource = new Map(pages.map((page) => [page.source, page]));
const repository = 'https://github.com/modelhike/';

const schema = {
  nodes: {
    heading: {
      ...Markdoc.nodes.heading,
      attributes: { ...Markdoc.nodes.heading.attributes, id: { type: String } },
      transform(node, config) {
        const { level, id } = node.attributes;
        return new Markdoc.Tag('Heading', { level, id }, node.transformChildren(config));
      },
    },
    fence: {
      ...Markdoc.nodes.fence,
      transform(node, config) {
        const fence = Markdoc.nodes.fence.transform(node, config);
        return new Markdoc.Tag('CodeBlock', fence.attributes, fence.children);
      },
    },
    table: { ...Markdoc.nodes.table, render: 'DocTable' },
  },
  tags: {
    'helpdesk-model': {
      transform() {
        const source = readFileSync(resolve(root, 'docs/public/examples/helpdesk.modelhike'), 'utf8');
        return new Markdoc.Tag('CodeBlock', { 'data-language': 'modelhike' }, [source]);
      },
    },
    callout: {
      render: 'Callout',
      attributes: {
        title: { type: String, required: true },
        kind: { type: String, matches: ['note', 'warning'], default: 'note' },
      },
    },
    step: {
      render: 'Step',
      attributes: {
        number: { type: Number, required: true },
      },
    },
    hero: {
      render: 'Hero',
      attributes: {
        title: { type: String, required: true },
        highlight: { type: String, required: true },
        description: { type: String, required: true },
      },
    },
    cards: { render: 'CardGrid', children: ['tag'] },
    'learning-path': { render: 'LearningPath', children: ['heading', 'list'] },
    'hero-example': { render: 'HeroExample', children: ['fence'] },
    card: {
      render: 'Card',
      attributes: {
        title: { type: String, required: true },
        href: { type: String, required: true },
      },
    },
  },
};

function astText(node) {
  if (node.type === 'softbreak') return ' ';
  return node.attributes.content ?? node.children.map(astText).join('');
}

function docsLink(href, page) {
  const [target, fragment] = href.split('#', 2);
  if (!target || target.startsWith('/') || /^(?!https?:)[\w+.-]+:/i.test(target)) return href;

  const canonical = target.match(/^https:\/\/github\.com\/modelhike\/([^/]+)\/blob\/main\/(.+)$/);
  if (!canonical && /^(?:https?:)?\/\//i.test(target)) return href;

  const source = canonical
    ? `src/${canonical[1]}/${canonical[2]}`
    : posix.normalize(posix.join(posix.dirname(page.source), decodeURI(target)));
  const route = bySource.get(source)?.href;
  const hash = fragment === undefined ? '' : `#${fragment}`;
  // The package CLI reference uses the shorter DevTester anchor.
  if (route === '/reference/playground-server/' && fragment === 'devtester') {
    return `${route}#devtester-devtester`;
  }
  if (route) return `${route}${hash}`;
  if (canonical) return href;

  if (page.packageName && source.startsWith(`src/${page.packageName}/`) && existsSync(resolve(root, source))) {
    return `${repository}${page.packageName}/blob/main/${source.split('/').slice(2).join('/')}${hash}`;
  }
  throw new Error(`unresolved relative link ${href}`);
}

export function readPage(page) {
  const location = resolve(root, page.source);
  const ast = Markdoc.parse(readFileSync(location, 'utf8'));
  const issues = Markdoc.validate(ast, schema).map(({ lines, error }) => `line ${(lines[0] ?? 0) + 1}: ${error.message}`);
  const slugger = new GithubSlugger();
  const headings = [];
  const links = [];
  const sections = [{ title: page.title, href: page.href, text: page.description || '' }];
  let section = sections[0];

  for (const node of ast.walk()) {
    if (node.type === 'heading') {
      const title = astText(node);
      const id = slugger.slug(title);
      node.attributes.id = id;
      headings.push({ title, id, level: node.attributes.level });
      if (node.attributes.level > 1) {
        section = { title, href: `${page.href}#${encodeURIComponent(id)}`, text: '' };
        sections.push(section);
      }
    }
    if (node.type === 'paragraph' || node.type === 'fence') {
      section.text = `${section.text} ${astText(node).replace(/\s+/g, ' ')}`.trim().slice(0, 650);
    }
    if (typeof node.attributes.href === 'string') {
      try {
        node.attributes.href = docsLink(node.attributes.href, page);
        links.push(node.attributes.href);
      } catch (error) {
        issues.push(error.message);
      }
    }
  }
  return { page, headings, links, issues, sections, tree: Markdoc.transform(ast, schema) };
}

export function searchIndex() {
  return pages.flatMap((page) => readPage(page).sections.map((section) => ({
    ...section,
    page: page.title,
  })));
}

export function sourceHref(page) {
  if (page.packageName) {
    return `${repository}${page.packageName}/blob/main/${page.source.split('/').slice(2).join('/')}`;
  }
  return `${repository}modelhike-monorepo/blob/main/${page.source}`;
}
