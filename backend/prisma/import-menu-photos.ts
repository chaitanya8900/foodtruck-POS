import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import prisma from '../src/prisma';
import { supabase } from '../src/lib/supabase';
import { bucketOptions, inspectPhoto, photoBucket, photoFilename, photoStorage, publicPhotoUrl } from '../src/services/menuPhoto';

async function main() {
  const storage = photoStorage();
  const buckets = await supabase!.storage.listBuckets();
  if (buckets.error) throw buckets.error;
  const bucket = buckets.data.find(b => b.id === photoBucket);
  if (!bucket) {
    const created = await supabase!.storage.createBucket(photoBucket, bucketOptions);
    if (created.error) throw created.error;
  } else if (!bucket.public) {
    throw new Error('The menu-photos bucket already exists and is private. Check its contents before making it public.');
  }

  const directory = path.resolve(process.argv[2] || 'uploads');
  const items = await prisma.menuItem.findMany({
    where: { image_url: { startsWith: '/uploads/' } }, select: { business_id: true, image_url: true }
  });
  const photos = new Map<string, string | null>(items.map(item => [item.image_url!.slice('/uploads/'.length), item.business_id]));
  const rows = await prisma.menuPhoto.findMany({select:{filename:true,business_id:true}});
  for (const row of rows) photos.set(row.filename, row.business_id);
  let migrated = 0;
  for (const [filename, business_id] of photos) {
    try {
      if (!photoFilename.test(filename)) throw new Error('Unrecognized legacy filename');
      const row = await prisma.menuPhoto.findUnique({where:{filename}});
      const objectPath = row?.storage_path || `${business_id || 'legacy'}/${filename}`;
      if (!row?.storage_path || row.image_data) {
        const bytes = row?.image_data ?? await readFile(path.join(directory, filename));
        const {mime} = inspectPhoto(bytes);
        const uploaded = await storage.upload(objectPath, bytes, {contentType:mime,cacheControl:'604800',upsert:false});
        // A retry can find an object written before the earlier database transaction committed.
        if (uploaded.error && !['409','400'].includes(String(uploaded.error.statusCode))) throw uploaded.error;
        const response = await fetch(publicPhotoUrl(objectPath));
        if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(bytes)) {
          throw new Error('Public Storage object did not match the source file');
        }
        await prisma.$transaction([
          prisma.menuPhoto.upsert({where:{filename},create:{filename,business_id,mime_type:mime,storage_path:objectPath},
            update:{storage_path:objectPath,image_data:null}}),
          prisma.menuItem.updateMany({where:{image_url:'/uploads/'+filename},data:{image_url:publicPhotoUrl(objectPath)}})
        ]);
        migrated++;
      } else {
        await prisma.menuItem.updateMany({where:{image_url:'/uploads/'+filename},data:{image_url:publicPhotoUrl(objectPath)}});
      }
    } catch (error) {
      console.error(filename, error instanceof Error ? error.message : 'Migration failed');
      process.exitCode = 1;
    }
  }
  console.log(`Migrated and verified ${migrated} photos. Checked ${photos.size} legacy filenames.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
