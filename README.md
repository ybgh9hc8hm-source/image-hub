# image-hub

A small image service for public product images: upload from a web page, get a permanent URL, serve it from Cloudflare's edge in front of jsDelivr. Free, no card, no paid product.

Live: **https://image-hub.triplestore.workers.dev** (admin page at `/admin`).

## What it does

- **Upload** one or many images at `/admin`. Each image is converted in the browser to WebP at three sizes (longest side 1600 / 800 / 400 px) and committed to this repo through the GitHub API.
- **Named by content hash.** The file name is the first 20 hex characters of the SHA-256 of the bytes you uploaded. The same picture uploaded twice is the same name and is skipped; a changed picture is a new name, so a new URL, and the old URL keeps working forever.
- **Served by the Worker** at `/i/<name>`: edge cache first, then jsDelivr, then `raw.githubusercontent.com` as a fallback while jsDelivr is picking up a new commit. jsDelivr's cache headers pass through, and the edge copy is cached for a year because the name can never mean different bytes.
- **Listing** with copy buttons for the full URL, the 400 and 800 variants, and a ready `<img srcset>` snippet.
- **Request counts** from Cloudflare's own Workers analytics (GraphQL), scoped to this script. Nothing is counted by hand.

## URLs

```
/i/<hash>.webp        full size, longest side 1600
/i/<hash>-800.webp    longest side 800
/i/<hash>-400.webp    longest side 400
```

## Switching a project to it

1. Upload the images on the admin page.
2. Copy the URLs. For a product grid, use the 400 for the card and the 800/1600 in `srcset`; the HTML button gives you the snippet.
3. Replace the old image host in the site's data or code with the `/i/...` URL. Nothing else changes: no SDK, no key, no signed URL.

The Worker is a plain HTTP origin, so it works from any framework, a static build, an email template, or a CMS.

## Layout of this repo

```
img/<hash>.webp          the images
img/<hash>-800.webp
img/<hash>-400.webp
meta/index.json          original file names, upload times, dimensions
worker/worker.src.js     the Worker (routes, serving, upload, listing, stats)
worker/admin.html        the admin page
worker/build.mjs         inlines admin.html into dist/worker.js
dist/worker.js           exactly what is deployed
```

## Restoring a file

The repo history is the backup. Every upload is its own commit, and a file's name never changes meaning.

- **One file, from the web UI:** open `img/<hash>.webp`, click *History*, pick the commit that added it, and download the file from that commit.
- **One file, from a clone:**
  ```
  git clone https://github.com/ybgh9hc8hm-source/image-hub
  cd image-hub
  git log --oneline -- img/<hash>.webp      # find the commit that added it
  git checkout <commit> -- img/<hash>.webp  # restore it into the working tree
  ```
  Then commit and push, and the Worker serves it again at the same URL.
- **Everything, at a point in time:** `git clone` then `git checkout <commit>`; or use GitHub's *Download ZIP* on any commit.
- If this repo were ever deleted, jsDelivr keeps serving copies it has already cached for a while, but the repo is the real copy: keep it.

## Secrets

Set as Worker secrets, never in this repo and never in the page:

- `GITHUB_TOKEN` — commits the uploads. Server-side only; the browser never sees it.
- `ADMIN_PASSWORD` — HTTP Basic auth for `/admin` and `/api/*` (user name is ignored, use `admin`).
- `CF_TOKEN`, `CF_ACCOUNT` — read this script's request counts from Cloudflare analytics.

## Limits, honestly

- **Public by design.** Everything uploaded is world-readable. Do not put private images here.
- **jsDelivr:** 20 MB per file, 50 MB per repo served from the CDN (soft limits), and their terms do not allow using jsDelivr as a general-purpose image host at scale. Fine for a product catalog; if one grows very large, move the files to a dedicated image host — the Worker only needs its `JSD`/`RAW` constants changed.
- **Workers free plan:** 100,000 requests/day. Most repeat views are answered from the visitor's browser cache or the edge, so this is a lot of real visits.
- **No server-side resizing.** Variants are made in the browser at upload time, because encoding an image inside the Worker would blow the free plan's 10 ms CPU limit per request. Uploading through the API without variants stores only what you send.
- **No delete button.** Deleting would break the "a URL never changes meaning" promise. Remove a file with a commit if you really need to.
- **No private files, no signed URLs, no per-file permissions.** That is what a database with row-level security is for.
