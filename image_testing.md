# Forge — Image Attachment Testing Playbook

Save-only. This file is read by the testing_agent when validating image-input flows.

## Image Handling Rules
- Always use **base64-encoded** images for all tests and requests.
- Accepted formats: **JPEG, PNG, WEBP** only.
- Do not use SVG, BMP, HEIC, or other formats.
- Do not upload blank, solid-color, or uniform-variance images.
- Every image must contain real visual features — objects, edges, textures, or shadows.
- If a file is not PNG/JPEG/WEBP, transcode to PNG or JPEG **and** re-detect the MIME.
- If the image is animated (GIF/APNG/animated WEBP), extract the first frame only.
- Resize oversized images to reasonable bounds (max ~1024 px on the long edge is fine).

## Forge-specific expectations
- `POST /api/projects/{id}/messages` accepts an optional `image_base64` string field.
- The frontend sends the raw base64 (no `data:` URI prefix). Backend gracefully strips the prefix if present.
- `Message.image_base64` is persisted so the chat bubble can re-render the image on reload.
- Vision model: `claude-sonnet-4-5-20250929` via `emergentintegrations.llm.chat.ImageContent`.
