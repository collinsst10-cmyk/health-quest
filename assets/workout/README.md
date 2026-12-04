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

## Exercise thumbnails (`exercises/`)
Illustrative exercise images (`.webp` ones show the movement in 2–4 steps, left to right):
- `bench-press.jpg` — 벤치프레스
- `incline-dumbbell-press.jpg` — 인클라인 덤벨 프레스
- `lat-pulldown.webp` — 랫풀다운
- `barbell-row.webp` — 바벨로우
- `squat.jpg` — 스쿼트
- `deadlift.webp` — 데드리프트
- `pull-up.webp` — 풀업
- `chin-up.webp` — 친업

The id → file mapping lives in `EXERCISE_IMAGES` (js/data/bodyParts.js).

These are illustrative thumbnails, not authoritative exercise-technique guidance. Verify exercise instructions separately before presenting safety-critical coaching.

## Integration
- Use `object-fit: cover` for body-part cards.
- Use `object-fit: contain` for exercise thumbnails where the full movement illustration should remain visible.
- Keep the official YONGWON GYM palette in the UI: white, light gray, black/charcoal, vivid red.
- Keep original image files unchanged.
