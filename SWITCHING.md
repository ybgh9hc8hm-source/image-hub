# Switching a real site to image-hub

Two halves: get the images in, then change the site without breaking a single live URL. Do them in that order — never edit the site first and hope the images land.

## 1. Get the images in

1. **Pick the project name before you start.** Short, lowercase, the site's own name: `fares`, `triple`, `ghaym`. It becomes the repo (`img-fares`) and never changes; a rename means new URLs.
2. **Use the originals**, not files downloaded back off the old CDN. Re-encoding a re-encode loses quality, and the hash should be of the real picture.
3. **Upload them all** on the admin page: type the project, drag the folder in. Every file becomes WebP at 1600 / 800 / 400 and is named by the hash of its bytes.
   - Re-running a batch is safe: an identical file is recognised and skipped.
   - A folder of 200 images takes a few minutes; it commits one file at a time to GitHub, which is the slow part.
4. **Export the map.** The catalogue's *Export JSON* button downloads `image-hub-map-<date>.json`: original file name → full URL, thumbnail URL, hash, project, size. This file is what lets you rewrite the site without guessing which hash belongs to which product.

## 2. Change the site without breaking live URLs

The rule: **an old URL must keep working until the new one is live.** Nothing here requires deleting the old host on the same day.

### Find every place an image URL lives

- the product data: a `image_url` column, a CMS field, a JSON file in the build
- `<img src>` and `srcset` in templates and components
- `og:image` and JSON-LD `image` (must be absolute URLs)
- CSS `background-image`, favicons, web app manifest icons
- the sitemap's image entries and any email/marketing templates

Grep the repo for the old host once (`rg -i 'supabase.co/storage|cloudinary|your-old-host'`); the results are your worklist.

### Rewrite with the map, not with a pattern

Old URLs are usually built from a filename (`/products/gift-033-1.webp`), and the new name is a hash — there is no pattern to rewrite, which is why the export exists. Load the map into whatever the site reads, and resolve each old file name to its new URL.

Two workable shapes:

- **Data-driven site (recommended):** add one field per product (`image_url`, `image_thumb`) and fill it from the map. The templates read the field. Rollback is putting the old value back.
- **Static build:** generate the pages from the map at build time, or write the map into the build as a JSON file and let a small helper resolve `name → url`.

If the site can only be edited page by page, do it in that order and leave the old host live throughout; a half-migrated site that still serves the old URLs is fine, a half-migrated site that 404s is not.

### Use the sizes

```html
<img src="…-400.webp"
     srcset="…-400.webp 400w, …-800.webp 800w, ….webp 1600w"
     sizes="(max-width:600px) 400px, 800px"
     width="800" height="800" alt="…" loading="lazy">
```

The 400 is the grid card, the 800 the product page, the full one the lightbox or the hero. Width and height come from the catalogue's stored dimensions, so the layout does not jump.

### Verify before calling it done

1. Load one product page in a private window with the cache empty, and confirm the network panel shows `cdn.jsdelivr.net`, not the Worker and not the old host.
2. `curl -sI <url>` on three of them: `200` and `content-type: image/webp`.
3. Open the `og:image` URL on its own — that is what a WhatsApp or Facebook preview will fetch.
4. Check one image that is *not* on the homepage: a deep product page is where a half-done migration shows up.
5. Keep the old host live for a week or two after the switch. Then, and only then, stop paying attention to it.

### Rollback

Nothing was deleted from the old host, so rollback is pointing the field back. Uploads to image-hub are additive: the files stay, and the URLs you published keep working.

## 3. Moving an existing set without re-uploading by hand

If the images already live in a git repo (for example the current `img-<project>` that Fares uses through a Worker), you do not need to touch the CDN path at all: that repo already *is* the store. Only the site's URLs matter, and they already work. A move is only worth doing when the old repo's names are wrong or the repo is over its size budget — in that case upload the originals again into the new project and rewrite with the map, exactly as above.

## What not to do

- Do not delete the old repo or bucket on switch day.
- Do not hotlink the Worker's `/i/` path for new work; that path exists only so old URLs survive. Point new sites at jsDelivr.
- Do not put anything private on the public path. jsDelivr keeps a permanent copy of what it has served; deleting later does not unpublish it.
