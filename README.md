# Runtime Season

A static website for Runtime Season — a curated collection of new media art works exploring ecology, machine learning, and politics. Produced by [Source Material](https://sourcematerial.org), Seattle.

The site serves as both a teaser for an upcoming book and a standalone online presence for the anthology.

**Live site:** [runtimeseason.com](https://runtimeseason.com/)

---

## Tech stack

| Tool | Role |
|------|------|
| [Node.js](https://nodejs.org) (v24) | Runtime for the build script |
| [Nunjucks](https://mozilla.github.io/nunjucks/) | HTML templating (`templates/*.njk`) |
| [marked](https://marked.js.org/) | Renders markdown bodies to HTML |
| [gray-matter](https://github.com/jonschlinkert/gray-matter) | Parses YAML frontmatter from `index.md` files |
| [chokidar](https://github.com/paulmillr/chokidar) | File watching for the dev server (`npm run dev`) |
| [three.js](https://threejs.org) | The 3D ship (`ship/`) |
| [Vite](https://vite.dev) | Builds the ship into `embeds/ship/` |

The generator itself is a single script, `build.js`. There is no framework, database, CMS, or server.

---

## How it works

This is a custom static site generator. Artist content lives as markdown files in the `artists/` directory. Running the build script compiles everything into plain HTML in the `dist/` folder, which is what gets deployed.

There is no database, no CMS, and no server required. Content is edited directly as text files.

### Site structure

```
runtime-season-anthology/
├── artists/                  # One folder per artist
│   └── firstname-lastname/
│       ├── index.md          # Artist metadata and bio
│       ├── work.md           # Optional: the text of a work that is not a video
│       └── images/           # The poster, its small copies, and other images
├── templates/                # Nunjucks HTML templates
│   ├── base.njk              # Shared page shell (head, ship backdrop, header)
│   ├── toc.njk               # The homepage, the artwork pages, and the About page
│   ├── _toc-list.njk         # The listing of the artists
│   ├── _meta.njk             # Link preview tags
│   ├── _loader.njk           # Loading screen (open /?loading=10 to hold it for 10 seconds)
│   └── artist.njk, about.njk # Old templates, not used by the build
├── static/                   # CSS, JS, global images
├── ship/                     # Source of the 3D ship (Vite project)
├── embeds/ship/              # Built ship — commit it after `npm run build:ship`
├── scripts/                  # Helper scripts (make-thumbs.js)
├── build.js                  # The build script
├── dev.js                    # Local dev server with rebuild on change
└── dist/                     # Compiled output — do not edit directly
```

### Link previews

`build.js` writes the Open Graph tags of each page (`templates/_meta.njk`). An artwork page uses a small copy of its poster (`poster-share.jpg`, about 300 KB at most) and the start of its text. `node scripts/make-thumbs.js` makes that copy. All other pages, and artworks with no poster, use `static/images/og.jpg` (2400 × 1260).

Link previews need full addresses. No domain is in the code: the build reads it from the `SITE_URL` environment variable. Set `SITE_URL` for each build that goes to the server (see "Building for the server"). A build without `SITE_URL` has relative paths in its tags, so link previews do not work.

### Pages

All pages except the ship use `templates/toc.njk`. An artwork page and the About page are the homepage with one panel open.

| Page | URL | Source |
|------|-----|--------|
| Homepage (the listing) | `/` | All artist folders |
| Artwork page | `/artists/firstname-lastname/` | `artists/firstname-lastname/index.md` |
| About page | `/about/` | The about text in `templates/toc.njk` |
| Old listing address | `/toc/` | A redirect to `/`, written by `build.js` |
| Ship | `/ship/` | `embeds/ship/`, built from `ship/` |

---

## Adding an artist

1. Create a new folder under `artists/` named as `firstname-lastname` (lowercase, hyphenated)
2. Add an `index.md` file with the following frontmatter:

```markdown
---
name: Artist Name
work_title: Title of the Work
country: France
medium: Video, Essay
year: 2025
video_url: https://player.vimeo.com/video/000000000
work_url: https://vimeo.com/000000000
essay_url: https://example.com/essay
---

Bio and artist statement in markdown here...
```

3. Put the poster in `images/poster.jpg`. Then run `node scripts/make-thumbs.js` to make its small copies (macOS only).
4. Run the build (see below)

All frontmatter fields are optional except `name`. Videos should be hosted on Vimeo or YouTube — use the embed URL, not the regular watch URL. For more than one video, add an `additional_video_urls` list, and name all of them with `video_labels`. `work_url` is the link to the original work. Do not put a website in `video_url`: a work on its own site shows its poster and the link. A work that is not a video has no `video_url`. Put its text in `work.md`, or its pages in `images/page-01.jpg`, `images/page-02.jpg`, and so on. It then scrolls with the page. Images (stills, portraits) live in the repo.

The listing is generated automatically from all artist folders. Artists are sorted alphabetically by `name`. The build ignores the `order` and `featured_image` fields.

---

## Running the build

You need [Node.js](https://nodejs.org) 24. Install the dependencies (first time only):

```bash
npm install
```

To work on the site, start the dev server:

```bash
npm run dev
```

Then open http://localhost:8080. The dev server rebuilds the site when you change a file in `artists/`, `templates/`, `static/` or `embeds/`. Set `PORT` to use a different port.

To build the site one time:

```bash
npm run build
```

Output is written to `dist/`. Do not open `dist/index.html` from the disk: the pages use paths from the root of the domain, so they need a web server.

The ship is a separate Vite build in `ship/`. Run `npm run build:ship` after a change there, and commit the result in `embeds/ship/`. The site build copies `embeds/ship/` into `dist/ship/`, but it does not rebuild the ship.

---

## Building for the server

The site is hosted on a plain web server at https://runtimeseason.com/. The server only needs to serve static files. These are the steps to make the files for the upload:

1. Get the newest `main` branch:

   ```bash
   git pull
   ```

2. Install the exact dependencies from `package-lock.json`:

   ```bash
   npm ci
   ```

3. Build the site with the address of the live site. The build first deletes the old `dist/` folder.

   ```bash
   SITE_URL=https://runtimeseason.com npm run build
   ```

4. Upload the contents of `dist/` to the web root of runtimeseason.com. Replace all old files.

The finished `dist/` folder is about 46 MB, with about 200 files.

### Server requirements

- Serve the site at the root of the domain (`https://runtimeseason.com/`), not in a subfolder. All links start at `/`.
- Serve `index.html` for a folder address. For example, `/about/` must serve `/about/index.html`.
- Send the correct content type for `.js` files (`text/javascript`). The ship loads its code as JavaScript modules, and browsers refuse modules with a wrong type.
- Use HTTPS.

### Preview on GitHub Pages

Until runtimeseason.com is live, a preview stays on GitHub Pages at https://delta-ark-anthology.futurefocus.studio/ for the stakeholders. Each push to `main` runs the workflow `.github/workflows/deploy.yml`, which builds the site and publishes it there. When the server is live, delete that workflow and turn off GitHub Pages in **Settings → Pages**.

### Check a build before the upload

Serve `dist/` on your computer with any static file server, then open http://localhost:3000:

```bash
npx serve dist
```

Check the homepage, one artwork page, and the About page. The link preview tags in `dist/index.html` must start with `https://runtimeseason.com/`.

---

## Content guidelines

- **Videos** — host on Vimeo or YouTube, embed using the platform's embed URL
- **Images** — include in the artist's `images/` folder; keep file sizes reasonable
- **Essays** — if hosted externally, link via `essay_url` in frontmatter; if included as text, write directly in the markdown body
- **Folder names** — use lowercase and hyphens only, e.g. `jean-pierre-dupont`
