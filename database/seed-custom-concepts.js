const fs = require('fs');
const path = require('path');

async function seedCustomConcepts(executeQuery) {
  const seedFile = path.join(__dirname, 'custom-concept-seed.json');
  if (!fs.existsSync(seedFile)) return;

  let concepts;
  try {
    concepts = JSON.parse(fs.readFileSync(seedFile, 'utf-8'));
  } catch (_) {
    return;
  }
  if (!concepts.length) return;

  const clientRes = await executeQuery('SELECT id FROM clients LIMIT 1');
  if (!clientRes.rows || !clientRes.rows.length) return;
  const clientId = clientRes.rows[0].id;

  for (const c of concepts) {
    const existing = await executeQuery(
      "SELECT id FROM concept_library WHERE name = $1 AND client_id = $2 AND concept_type = $3",
      [c.name, clientId, 'custom']
    );
    if (existing.rows && existing.rows.length > 0) continue;

    const exampleImages = JSON.stringify(c.example_images || []);
    const metadata = JSON.stringify(c.metadata || {});
    const exampleCount = Array.isArray(c.example_images) ? c.example_images.length : 0;

    await executeQuery(
      `INSERT INTO concept_library (client_id, name, description, metadata, example_images, cover_image, concept_type, source_format_id, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [clientId, c.name, c.description, metadata, exampleImages, c.cover_image || '', 'custom', c.source_format_id || null, true]
    );
    console.log(`[seed] Seeded custom concept: ${c.name}`);
  }
}

module.exports = { seedCustomConcepts };
