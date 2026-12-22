# image-hub

The image engine for his sites: upload from one page, get a permanent URL, serve it from jsDelivr's CDN. Free, no card, no paid product anywhere in the path.

- Admin and catalogue: **https://image-hub.triplestore.workers.dev/admin**
- Public image URL: `https://cdn.jsdelivr.net/gh/ybgh9hc8hm-source/img-<project>@main/<hash>.webp`

## The shape, and why

**Public images never touch the Worker.** A site's `<img>` points straight at `cdn.jsdelivr.net`. jsDelivr has no bandwidth limit, no request limit and no paid tier; it exists to absorb exactly this traffic. A Worker in front of every image would cap the whole catalog at the free plan's 100,000 requests a day, which is the opposite of what a real store needs. The Worker is only:

- the admin page and the upload/delete/sign API (used by one person, a few times a day),
- the catalogue across every project,
- `/s/<project>/<file>` for private files,
- a redirect for old `/i/<project>/<file>` URLs minted before the switch.

Nothing in the image path does per-request work on a capped service. GitHub only stores.

**One repo per project, not one repo with folders.** `img-<project>` for public, `img-<project>-private` for private.

- jsDelivr caps a *package* at 150 MB (and a single file at 20 MB). A repo is the unit that cap applies to, so a repo per project means one project's growth can never push another's files out of the CDN.
- Git history is the backup, and history belongs to one project: a Fares restore never touches another client's repo.
- Blast radius: a bad commit, an accidental archive or a token problem is one project.
- The catalogue finds projects by the `img-` prefix, so adding a project is just the first upload. No config to edit.
- A project can later move to its own GitHub account without disturbing the others.

## URLs

```
/i/<hash>.webp          full size, longest side 1600   (jsDelivr)
/i/<hash>-800.webp      800
/i/<hash>-400.webp      400 — the card/thumbnail size
```

Names are the first 20 hex characters of the SHA-256 of the uploaded bytes. The same picture twice is the same name and is skipped; a changed picture is a new name, so a new URL, and the old URL keeps working.

## Upload

Admin page → set a project (`fares`, `triple`, ...) → choose visibility → drop images. In the browser each image becomes WebP at 1600 / 800 / 400 (quality 0.84 / 0.82 / 0.82) and the three files plus the original hash are posted to `/api/upload`, which commits them to the project's repo through the GitHub API. The GitHub token is a Worker secret; the browser never sees it.

Server-side resizing is deliberately not done: encoding an image inside a Worker blows the free plan's 10 ms CPU limit per request.

## Big files: over 20 MB

Anything over 20 MB (or not an image) skips the CDN path and goes up as a **GitHub Release asset** (up to 2 GB, free). The URL is then
`https://github.com/ybgh9hc8hm-source/img-<project>/releases/download/asset-<hash>/<hash>.<ext>`.
The catalogue marks the row `RELEASE` and copies that URL instead. Trade-off: release downloads come from github.com, not a CDN — slower for a visitor, and not something to put in a product grid. It is the right place for a source file, a big PDF, a raw photo or a video.

## Private images

Private uploads go to `img-<project>-private` (a private repo). They never reach jsDelivr, so they can never become public. `/s/<project>/<file>` answers **404** unless the request carries a signature: `?t=<expiry>.<hmac>` signed with the Worker's `SIGNING_KEY`. The admin's **Signed link** button mints one (default 24 h, up to 30 days) and copies it.

Trade-offs, plainly:

- A signed link is only as private as the person you send it to. Anyone holding it can open it until it expires.
- Signed responses are cached in the viewer's browser for 5 minutes, so an expired link can still render for someone who loaded it a minute ago.
- Private files are served by the Worker, so they are the one thing that does count against its daily request cap. That is fine because they are low volume; a site whose *main* images were private would need a different plan.

## Catalogue and delete

One page lists every project: thumbnail, name, project, route (`JSDELIVR`, `RELEASE`, `PRIVATE`), size, date, and copy buttons for the full URL and the thumbnail. Search filters by name, project or hash. Deleting is a separate confirmed action (a modal, then `POST /api/delete` with the hash as confirmation).

Deleting removes the files from the repo at once, but **it is not an unpublish**: jsDelivr keeps a permanent copy of any file it has already served, and raw.githubusercontent.com caches for a few minutes. If a file must never be public, it must never go on the public path — that is what private projects are for.

## When a repo should split

- jsDelivr serves a package up to **150 MB**; a typical asset set (three WebP) is 150–400 KB, so 150 MB is roughly 400–900 images.
- GitHub asks for **≤3,000 entries in one directory**; three files per image means ~1,000 images per repo directory before listing gets slow.
- Practical rule: **start a new repo at about 400 images or 100 MB**, whichever comes first, and before a directory passes ~2,500 entries.

Migration when it does: upload new images into `img-<project>-2` (a second project name). Nothing has to be copied and nothing breaks — every URL already published points at the old repo and keeps working as long as that repo exists, and jsDelivr keeps serving copies even if it is archived. Only future uploads change repo. If you ever do want to move files, `git clone` the old repo and push it as the new one; the hashes and therefore the file names stay identical.

## Switching a site to it

The step-by-step version, including how to move an existing set of images in without breaking live URLs, is in [SWITCHING.md](SWITCHING.md).

1. Upload the images under a project name.
2. Copy the URLs from the catalogue. In a grid use the 400 for the card and `srcset` 400/800/1600 for the hero.
3. Replace the old image host in the site's data. No SDK, no key, no signed URL — it is a plain `<img src>`.

The Worker's `/i/<project>/<file>` also answers with a 302 to jsDelivr, which is how a URL minted by an earlier version of this service keeps working without a code change.

## Restoring a file

The repo history is the backup. Every upload is its own commit and a name never changes meaning.

- Web UI: open the file → *History* → the commit that added it → download from there.
- Clone: `git log --oneline -- <hash>.webp`, then `git checkout <commit> -- <hash>.webp`, commit, push. The Worker needs no change: same name, same URL.
- Everything at a point in time: `git checkout <commit>`, or *Download ZIP* on any commit.
- Release assets live under the release tagged `asset-<hash>`; re-upload the same file to the same tag and the URL works again.

## Secrets (Worker)

| Secret | Used for |
| --- | --- |
| `GITHUB_TOKEN` | commits uploads, deletes, release assets, reads the catalogue |
| `ADMIN_PASSWORD` | admin login (user name `admin`) |
| `SIGNING_KEY` | signs private links and the admin session cookie |
| `CF_TOKEN`, `CF_ACCOUNT` | request counts from Cloudflare's own Workers analytics |

None of them is in this repo, in the page, or in chat. The request numbers on the admin page are Cloudflare's GraphQL analytics scoped to this script, not a counter of our own.

## Limits, honestly

- **Public is public.** Everything in `img-*` is world-readable and stays readable via jsDelivr once fetched.
- **jsDelivr's terms** do not allow using it as a general-purpose image host at unlimited scale. For a catalog this size it is fine; if one project grows into millions of views, a dedicated image host (or a paid plan) is the move, and the only thing that changes is the URL base in the site.
- **20 MB / file** on the CDN path, **2 GB** on the release path, **150 MB** per package on jsDelivr.
- **No server-side transforms** (no on-the-fly resize or format negotiation). Variants are made at upload time.
- **Uploads are one file at a time on GitHub's side**; a big batch is slower than a CDN upload would be.
- **The admin is one shared password.** No user accounts, no audit log. It is a single-person tool; treat it that way.
