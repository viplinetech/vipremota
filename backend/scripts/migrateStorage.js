// One-off migration: copies every Storage bucket and every file inside it
// from the old Supabase cloud project to the new self-hosted one. Read-only
// on the OLD project - nothing there is modified or deleted.
//
// Usage (run on the VPS, from the backend/ directory so node_modules resolves):
//   OLD_SUPABASE_URL=https://xxxx.supabase.co \
//   OLD_SERVICE_ROLE_KEY=old_key_here \
//   NEW_SUPABASE_URL=http://169.58.144.23:8000 \
//   NEW_SERVICE_ROLE_KEY=new_key_here \
//   node scripts/migrateStorage.js
'use strict';

const { createClient } = require('@supabase/supabase-js');

const OLD_URL = process.env.OLD_SUPABASE_URL;
const OLD_KEY = process.env.OLD_SERVICE_ROLE_KEY;
const NEW_URL = process.env.NEW_SUPABASE_URL;
const NEW_KEY = process.env.NEW_SERVICE_ROLE_KEY;

if (!OLD_URL || !OLD_KEY || !NEW_URL || !NEW_KEY) {
  console.error('Missing one of OLD_SUPABASE_URL / OLD_SERVICE_ROLE_KEY / NEW_SUPABASE_URL / NEW_SERVICE_ROLE_KEY env vars.');
  process.exit(1);
}

const oldClient = createClient(OLD_URL, OLD_KEY);
const newClient = createClient(NEW_URL, NEW_KEY);

// Recursively lists every file path in a bucket (Supabase Storage's list()
// only returns one folder level at a time, with folders coming back as
// entries that have no `id` - so we walk into each of those).
async function listAllFiles(client, bucket, prefix = '') {
  const { data, error } = await client.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw new Error(`list(${bucket}/${prefix}) failed: ${error.message}`);

  let files = [];
  for (const entry of data || []) {
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id === null) {
      // No id = this entry is a folder placeholder, not a real file - descend into it.
      files = files.concat(await listAllFiles(client, bucket, fullPath));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

(async () => {
  console.log(`Old project: ${OLD_URL}`);
  console.log(`New project: ${NEW_URL}\n`);

  const { data: buckets, error: bucketsErr } = await oldClient.storage.listBuckets();
  if (bucketsErr) {
    console.error('Could not list buckets on old project:', bucketsErr.message);
    process.exit(1);
  }

  console.log(`Found ${buckets.length} bucket(s): ${buckets.map(b => b.name).join(', ')}\n`);

  let totalFiles = 0, totalCopied = 0, totalFailed = 0;

  for (const bucket of buckets) {
    console.log(`── Bucket: ${bucket.name} (${bucket.public ? 'public' : 'private'}) ──`);

    // Create the same bucket on the new project if it doesn't already exist.
    const { error: createErr } = await newClient.storage.createBucket(bucket.name, {
      public: bucket.public,
      fileSizeLimit: bucket.file_size_limit || undefined,
      allowedMimeTypes: bucket.allowed_mime_types || undefined,
    });
    if (createErr && !createErr.message.includes('already exists')) {
      console.error(`  ❌ Could not create bucket ${bucket.name}:`, createErr.message);
      continue;
    }

    const files = await listAllFiles(oldClient, bucket.name);
    console.log(`  ${files.length} file(s) to copy`);
    totalFiles += files.length;

    for (const path of files) {
      try {
        const { data: blob, error: downloadErr } = await oldClient.storage.from(bucket.name).download(path);
        if (downloadErr) throw new Error(`download failed: ${downloadErr.message}`);

        const arrayBuffer = await blob.arrayBuffer();
        const { error: uploadErr } = await newClient.storage.from(bucket.name).upload(path, Buffer.from(arrayBuffer), {
          contentType: blob.type || 'application/octet-stream',
          upsert: true,
        });
        if (uploadErr) throw new Error(`upload failed: ${uploadErr.message}`);

        totalCopied++;
        console.log(`  ✅ ${path}`);
      } catch (e) {
        totalFailed++;
        console.error(`  ❌ ${path}:`, e.message);
      }
    }
  }

  console.log(`\n── Summary ──`);
  console.log(`Total files found:  ${totalFiles}`);
  console.log(`Copied successfully: ${totalCopied}`);
  console.log(`Failed:              ${totalFailed}`);
  process.exit(totalFailed > 0 ? 1 : 0);
})().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
