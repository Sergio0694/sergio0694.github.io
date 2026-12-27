# Personal website

Static site for `www.pedri.it`, published by GitHub Pages from `main` of this user-site repo (`sergio0694.github.io`). It hosts the OneLocker homepage, privacy policy and terms of use, and may later host other projects and blog posts.

## Layout

All site content lives in `site\`, which is what gets published; the repo root holds only repo files. `.github\workflows\pages.yml` uploads `site\` and deploys it on every push to `main`. The custom domain is configured in the repo's Pages settings, not by a `CNAME` file, which a workflow-based deployment ignores.

## Rules

- Hand-written HTML, CSS and plain JavaScript modules only. Do not add Jekyll, a site generator, a bundler, npm or a JavaScript library. Reason: all edits are made by agents, plain files allow any design, and nothing needs installing or building.
- `/onelocker/icon-packs/` is a client-side tool for OneLocker's `.oliconpack` files: a chooser page, the editor at `editor/` and the format guide at `guide/`. Files are processed in the browser and never uploaded; the chooser hands an opened pack to the editor through IndexedDB. `icon-packs\rules.js` and the guide's schema and limits copy the app's import rules (OneLocker's `docs\ICON-PACKS.md` and `IconPackReader`); change them together. The app refuses unknown manifest properties and backslashes in entry names.
- Every page is served from a folder URL (`/onelocker/privacy/`), and links between pages use that folder form, relative to the page (`../privacy/`, `../`, `./`), never `index.html` and never root-absolute (`/style.css`). Assets are relative too (`../style.css`). Pages are not meant to be opened by double-click: a file opened from disk has no server to resolve the folder, so preview with `dotnet run build\preview.cs`.
- Each page is `folder/index.html`, and it is also reachable at `folder/index.html` on the live site, which search engines would index as a duplicate. So every page declares its folder URL on `https://www.pedri.it` as `<link rel="canonical">`, and `site\sitemap.xml` lists exactly those URLs. A new page needs both. Directory and file names are lowercase.
- The only third-party code is Microsoft's `ms-store-badge` web component, which renders the Store badge. Keep `productid` as is and give each badge a distinct `cid` (`onelocker-site-<placement>`) so Partner Center reports show which one was clicked. Do not host a copy of the badge image.
- Header, navigation and footer are repeated in every page; when one changes, update all pages. Shared styling lives in one stylesheet.
- OneLocker pages live at `/onelocker/`, `/onelocker/privacy/` and `/onelocker/terms/`. These exact URLs are registered with Google's OAuth consent screen: never rename or move them.
- Pages need `<meta name="viewport">`, a `lang` attribute, a `<meta name="description">`, Open Graph tags (`og:type`, `og:title`, `og:description`, `og:url` equal to the canonical address, `og:image` with `og:image:alt`) and `twitter:card` set to `summary`, so a shared link shows a small thumbnail. The OneLocker pages use `onelocker\images\icon.png`, a PNG because link previews do not render SVG; the home page uses the live GitHub avatar address so the picture stays current. Pages also need light and dark themes through `prefers-color-scheme`.

## Validating changes

There is no build or test step. Preview the site with `dotnet run build\preview.cs` from the repository root, which serves `site\` at `http://localhost:8080/` the way Pages does, then click every internal link. After pushing, the workflow deploys within a minute or two.

## Writing

Plain prose, no marketing register, emoji or exclamation marks. Commit subjects are imperative sentences describing the outcome, not category prefixes. Markdown paragraphs are one line, never hard-wrapped.
