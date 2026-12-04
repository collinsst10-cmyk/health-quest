# YONGWON GYM image assets

AI-generated visual assets for the YONGWON GYM mobile workout flow.

## Body-part cards (`body-parts/`)
Eight clean, text-free image crops (3:4 portrait) for the selection grid:
- `chest.jpg` — 가슴
- `back.jpg` — 등
- `shoulders.jpg` — 어깨
- `legs.jpg` — 하체
- `arms.jpg` — 팔
- `abs.jpg` — 복근
- `cardio.jpg` — 유산소
- `full-body.jpg` — 전신

Overlay all Korean and English labels in the app. Do not bake text into these images.

## Exercise images
Exercise images moved to the shared library in `assets/exercises/` (see its README). Use `ExerciseImage` / `exerciseImageSrc` from `js/ui/exerciseImage.js`; never link image files directly from a page.

## Integration
- Use `object-fit: cover` for body-part cards.
- Use `object-fit: contain` for exercise thumbnails where the full movement illustration should remain visible.
- Keep the official YONGWON GYM palette in the UI: white, light gray, black/charcoal, vivid red.
- Keep original image files unchanged.
