# Personal website

Static site for `www.pedri.it`, published by GitHub Pages from `main` of this user-site repo (`sergio0694.github.io`); the custom domain is set by a root `CNAME` file. It hosts the OneLocker homepage, privacy policy and terms of use that Google requires to move the Drive API from testing to production, and may later host other projects and blog posts.

## Rules

- Hand-written HTML and CSS only. Do not add Jekyll, a site generator, a bundler or npm. The root `.nojekyll` file makes Pages serve the files as they are; keep it. Reason: all edits are made by agents, plain HTML allows any design, and nothing needs installing or building.
- Every page must work when opened by double-click from disk. Use relative links and assets (`../style.css`), never root-absolute ones (`/style.css`). Link to pages as `folder/index.html`, not `folder/`, because a local file has no server to resolve the index.
- Each page is `folder/index.html`, so it is served at `/folder/`. Directory and file names are lowercase.
- Header, navigation and footer are repeated in every page; when one changes, update all pages. Shared styling lives in one stylesheet.
- OneLocker pages live at `/onelocker/`, `/onelocker/privacy/` and `/onelocker/terms/`. These exact URLs are registered with Google's OAuth consent screen: never rename or move them.
- Pages need `<meta name="viewport">`, a `lang` attribute, and light and dark themes through `prefers-color-scheme`.

## Validating changes

There is no build or test step. Open each changed page locally and click every internal link. After pushing, Pages deploys within a minute or two.

## Writing

Plain prose, no marketing register, emoji or exclamation marks. Commit subjects are imperative sentences describing the outcome, not category prefixes. Markdown paragraphs are one line, never hard-wrapped.
