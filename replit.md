# Meta Static Ads Generator

## Project Overview
A web-based tool for agencies and marketers to generate branded static ad creatives using AI. Supports brand kit management, asset libraries, reference ads, AI-powered ad generation (via FAL AI), prompt reverse engineering, and A/B variant testing for Meta (Facebook/Instagram) ad formats.

## Tech Stack
- **Backend**: Node.js / Express
- **Frontend**: Single HTML file (`views/index.html`) with Tailwind CSS (CDN), vanilla JS
- **Database**: PostgreSQL (Replit built-in, via `pg` library)
- **AI**: FAL AI (`@fal-ai/client`) for image generation, Google Gemini for creative planning/analysis
- **File Uploads**: Multer

## Entry Points
- `server.js` — All backend logic, API routes, AI orchestration
- `views/index.html` — Full frontend SPA
- `database/init.js` — DB connection pool and schema initialization/migrations

## Environment
- **Port**: 5000 (set via PORT env var in .replit)
- **Host**: 0.0.0.0

## Required Secrets
- `DATABASE_URL` — PostgreSQL connection string (auto-provisioned by Replit)
- `FAL_KEY` — FAL AI API key for image generation
- `GEMINI_API_KEY` — Google Gemini API key for AI planning features

## File Structure
- `public/uploads/brand/` — Brand kit assets (logos)
- `public/uploads/assets/` — Product/lifestyle images
- `public/uploads/templates/` — Ad templates
- `public/uploads/generated/` — AI-generated images

## Generator Modes
- **Remix Mode** (default): Reference-led campaign generation. Upload a remix reference (template) + product image, AI remixes in bulk. The remix reference controls layout and composition. User controls: total ad count (1-60), aspect ratio.
- **Concepts Mode**: Format-driven concept diversity. Upload a product identity image, select ad formats from the concept library (builtin + custom concepts), AI generates a concept plan pairing different formats with different brand profiles. User controls: total ad count (1-60), aspect ratio. Concept count = min(requested_ads, enabled_concept_count) — maximizes unique concepts before repeating. Ad allocation: first pass gives 1 ad to each concept, extras distributed round-robin. Personas cycle across concepts (persona count never caps concept count). Format deduplication enforced after AI planning. Preview plan shows ad allocation per concept and "X of Y available" concepts used.

## Asset Roles
Each asset in the `assets` table has an `asset_role` column (TEXT, default `'general'`):
- `product_identity` — Product images preserving exact packaging/labels
- `lifestyle_asset` — Lifestyle/contextual images
- `brand_reference` — Reference Ads: the brand's best existing ads (persistent ad memory)
- `template_reference` — Remix reference templates (composition anchors)
- `past_ad` — Previously generated or uploaded ads
- `logo` — Brand logos
- `general` — Uncategorized uploads

## Reference Ads
The brand's best existing ads, stored as persistent examples of on-brand advertising. Separate from Brand Assets (which are ingredients like product photos, packaging, lifestyle shots).
- Stored as assets with `asset_role = 'brand_reference'` (internal naming preserved)
- Managed in Brand Setup UI under the "Reference Ads" tab
- `GET /api/brand-references` returns all reference ads for current client
- `POST /api/assets/upload` with `asset_role=brand_reference` to upload
- During generation, reference ads are fetched automatically and injected as **soft prompt guidance** — they teach the system what on-brand advertising looks like
- In Concepts mode: Format example controls structure; reference ads influence ad style and polish
- In Remix mode: Remix reference remains dominant anchor; reference ads provide subtle style alignment

## Format Library
- `format-library.json` — 16 canonical ad formats (native-screenshot, ugc-product-in-hand, bold-billboard, claim-callout, iphone-notes, big-question, etc.) with metadata, visual/copy structure, rules, examples, and prompt guidance.
- `format-examples/` — Static example images for each format, served at `/format-examples/`.
- `/api/formats` — Returns public format metadata with thumbnail paths.

## Concept Mode Flow
1. User selects product identity image
2. User picks formats (or auto-pick) and imports brand profiles
3. User enters total ad count (1-60) — concept count is system-determined
4. `POST /api/concept/plan` accepts `totalAdsRequested`, auto-determines concept count (scaling formula: 1-3 ads → 1:1, 4-8 → ~half, 9-20 → ~third, 21-40 → ~quarter, 41-60 → ~fifth, capped at 15 concepts), distributes ads evenly across concepts
5. Plan previewed in workspace panel with format thumbnails, hooks, angles, ads-per-concept badges, total summary
6. User can remove concepts, then approve to generate all
7. Frontend expands each concept by its `ads_count` into individual generation calls to `POST /api/concept/generate`
8. Brand reference images are automatically fetched and injected as prompt guidance
9. Results appear in history board with progressive live feed

## Generation Input Priority
### Concepts Mode
1. Format library example (controls layout/structure — Image 1)
2. Product identity image (preserves packaging/brand — Image 2)
3. Brand kit + brand intelligence (colors, typography, personas)
4. Brand reference images (soft aesthetic context via prompt text)

### Remix Mode
1. Remix reference image (controls layout/composition — Image 1)
2. Product identity image (preserves packaging/brand — Image 2)
3. Brand kit + brand intelligence
4. Brand reference images (subtle tone alignment via prompt text)

## Ad Detail Modal
Premium fullscreen modal opened by clicking any generated ad (history board or results grid). Two-panel layout:
- **Left panel**: Large image preview, action row: Download, Remix This, Save as Template, Delete
- **Right panel**: Structured metadata sections — Brand, Mode, Format, Angle, Target Persona, Strategic Rationale, Hook Variants, Body Copy (Primary/Variant A/B), CTA, Prompt, Generation Details, Create Variation
- Fetches full detail via `GET /api/generations/:id/detail` which returns generation record, client info, and format library info
- Graceful fallback for older records without `ad_detail_meta` — shows minimal info (brand, mode) with "No detailed metadata" message
- **Remix This** closes the modal, switches to Remix mode, sets the ad as the remix reference, and guides the user to the standard Remix workflow (no browser prompts)

### ad_detail_meta Schema (JSON in generations.ad_detail_meta)
```json
{
  "angle": "string",
  "persona": "string",
  "hook_variants": ["string"],
  "body_copy": { "primary": "string", "variant_a": "string", "variant_b": "string" },
  "cta": "string",
  "rationale": "string",
  "generation_details": {
    "model": "string",
    "generation_time_ms": 0
  }
}
```
Populated during concept/campaign generation. Remix mode stores minimal metadata (generation_details only). Older records have null ad_detail_meta.

## Concept Library
User-facing concept management system in Brand Setup. Each concept is a **multi-example** entity — not a single image.

### Multi-Example Architecture
- Each concept stores: `cover_image` (display thumbnail), `example_images[]` (full set), `example_count`
- **Built-in concepts**: Seeded from `format-library.json` (16 formats) on app startup. Each format's full examples array is preserved (e.g., Feature Comparison has 11 examples, Big Question has 4). Seeding auto-syncs on every restart — new examples added to format-library.json propagate automatically.
- **Custom concepts**: Users upload 1-10 example ad images + name → Gemini analyzes ALL uploaded images to generate metadata (description, visual_structure, copy_structure, prompt_guidance, human_archetype, contains_human, tags, best_for, compatible_angles, rules, similarity). First image becomes cover_image.
- **Generation behavior**: During generation, 1-3 representative examples are selected per concept per generation run using deterministic rotation (not always the same image). Multiple examples are sent to the model as `image_urls[]`, with prompt instructions adapted for multi-image reference ("study ALL of them to understand the structural pattern"). This prevents overfitting to one specific ad's layout quirks.
- **Human archetype protection**: When concept examples contain people (doctors, customers, influencers, etc.), the system treats them as archetypal roles, not specific individuals. The concept analysis extracts `human_archetype` (role description) and `contains_human` (boolean). During generation, explicit "HUMAN SUBJECT RULES" instruct the AI to generate completely different people who fill the same role — varying face, age, ethnicity, hairstyle, expression, and pose — while preserving professional cues and trust signals.
- **Planner integration**: `/api/concept/plan` reads enabled concepts from `concept_library` table; disabled concepts excluded; fallback to format-library.json if no library entries
- **Generator integration**: `/api/concept/generate` resolves custom concept IDs (`custom-{id}`) from concept_library

### API Endpoints
- `GET /api/concept-library` — All concepts for current client, returns `cover_image`, `example_images[]`, `example_count`, `metadata`
- `PUT /api/concept-library/:id/toggle` — Toggle enabled/disabled
- `DELETE /api/concept-library/:id` — Delete custom concept only (builtins cannot be deleted)
- `POST /api/concept-library` — Add custom concept (multipart: `name` + `examples[]` images, all images analyzed by Gemini)

### Frontend
- Brand Setup tab "Concept Library" with grid of concept cards
- Each card: cover image thumbnail, "N examples" badge overlay, name, type badge (Built-in/Custom), toggle switch, delete (custom only)
- Click card → Concept Detail modal: all example images in grid (cover highlighted), description, generated metadata (visual structure, copy structure, prompt guidance, best for, compatible angles, tags), enable/disable, delete
- "Add Concept" modal: name input + image dropzone (1-10 images) → uploads to `/uploads/concepts/`

### File Storage
- Custom concept example images: `public/uploads/concepts/`

## Database Tables
- `clients` — Multi-tenant client management
- `brand_kits` — Brand colors, typography, logos per client
- `templates` — Ad template metadata
- `assets` — Uploaded file metadata with `asset_role` column
- `generations` — AI generation history and results (columns: `generation_mode`, `concept_plan_id`, `format_id`, `concept_index`, `ad_detail_meta` TEXT JSON)
- `concept_plans` — Saved concept plan JSON with status tracking
- `campaign_tags` — AI-derived marketing tags
- `brand_intelligence` — AI personas, pain points, angles
- `concept_library` — Concept library entries (builtin + custom) with metadata, example images, enabled state per client

## Workflow
- **Start application**: `npm start` → runs `node server.js` on port 5000
