# ModelHike documentation site

The static site uses Next.js and Markdoc. Run these commands from the monorepo root with Node.js 22 or later.

```sh
git submodule update --init --recursive
npm --prefix docs ci
npm --prefix docs run dev
```

Open [localhost:3000](http://localhost:3000). Run `npm --prefix docs run build` to validate the content and export the site to `docs/out/`. Serve that directory with a static web server at the site root.

## Edit a page

Write cross-package guides in `content/` and register their routes in `lib/pages.mjs`. Package reference routes in that manifest render the canonical Markdown files directly from `src/`. Update those files in their owning package and update the submodule revision when the changes are published.

Pages support fenced code, tables, heading anchors, and the `callout` and `step` Markdoc tags. Give each page a clear outcome, put prerequisites before the first command, and show the expected result after commands a reader should verify.

Run `npm --prefix docs run check` to validate the Markdoc schema, internal routes, and heading links without building the site.

## Verify the HelpDesk examples

Build the CLI first, then run `npm --prefix docs run smoke` from the monorepo root. It validates the same HelpDesk model used throughout the site and compares the generated output byte for byte with the dry run for all three blueprints. It uses `bin/modelhike` by default. Set `MODELHIKE_CLI` to test another binary.

Run `npm --prefix docs run smoke -- --build-node` to install dependencies and build the generated React and NestJS projects in the temporary workspace as well. The Spring Boot guide has the separate Java build command.

Run `npm --prefix docs run smoke:model` to validate the HelpDesk tutorial directly from its code blocks and compare the published TypeScript examples with generated files. The check also exercises the illustrated REST operations, reference diagnostic, and workflow model edits.

## Visual theme

The palette and logo come from [modelhike.com](https://modelhike.com/). The docs serve those brand assets locally. The display font is [Wremena by The Temporary State](https://www.1001fonts.com/wremena-font.html), with Inter for interface text and Geist Mono for code.
