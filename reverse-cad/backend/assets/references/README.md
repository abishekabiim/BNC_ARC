# BNC ARC Reference Image Library

Each subdirectory holds reference photos for one category of object. The library
is matched against the user's prompt and the best-fitting categories' images are
sent to the AI during generation to improve visual/geometric accuracy.

## Source of truth

Categories are **not** maintained by hand here. They are defined in
[`../../scripts/download-references.mjs`](../../scripts/download-references.mjs)
(the `TAXONOMY` object: ~238 categories spanning mechanical parts, fasteners,
tools, electronics, vehicles, aerospace, furniture, kitchenware, appliances,
plumbing, building, sports, medical, optics, instruments, robotics, …).

Running the downloader:
- (re)writes `categories.json` — the keyword→folder map that
  [`src/reference-library.ts`](../../src/reference-library.ts) loads at runtime, and
- downloads freely-licensed (CC / public-domain) photos from Wikimedia Commons
  into each `{category}/` folder.

```bash
cd backend
node scripts/download-references.mjs              # all categories, ~26 images each
node scripts/download-references.mjs gear bearing # only these categories
node scripts/download-references.mjs --target 30  # override per-category count
```

Re-running skips categories that already have enough images, so it is safe to
stop and resume.

## Matching

`matchReferenceImages(prompt)` is phrase-aware and scored:
- multi-word keywords ("ball bearing", "office chair") match as phrases and rank high,
- single-word keywords match on word boundaries,
- the highest-scoring categories win; up to 4 images total are returned,
- no match → returns nothing (generation proceeds without references).

## How generation uses references

- **Bare generic request** ("a drone", "a chair") → a deterministic generator may
  produce a clean canned model; references are secondary.
- **Specific request** ("DJI Avata 2 drone", "racing drone", "gaming laptop") or any
  **image upload** → the generator is bypassed; the AI web-researches the real product
  and uses the matched reference photos to model it accurately.

## Adding images manually

Drop JPG/PNG/WEBP files into any category folder (filenames don't matter). To add a
brand-new category, add it to the `TAXONOMY` in the downloader and re-run — that keeps
`categories.json` and the matcher in sync automatically.
