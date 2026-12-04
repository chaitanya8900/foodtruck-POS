import { supabase } from '../lib/supabase';
import { AppError, ValidationError } from '../middleware/errorHandler';

export const photoFilename = /^item_[a-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i;

export function inspectPhoto(bytes: Buffer) {
  if (bytes.length > 5 * 1024 * 1024) throw new ValidationError('Image size exceeds the 5 MB limit.');
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return { extension: 'png', mime: 'image/png' };
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return { extension: 'jpg', mime: 'image/jpeg' };
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    return { extension: 'webp', mime: 'image/webp' };
  }
  throw new ValidationError('Only JPEG, PNG and WebP photos are supported.');
}

export const photoBucket = 'menu-photos';
export const bucketOptions = {
  public: true,
  fileSizeLimit: 5 * 1024 * 1024,
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp']
};

export function photoStorage() {
  if (!supabase || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError('Menu photo storage is not configured.', 503);
  }
  return supabase.storage.from(photoBucket);
}

export function publicPhotoUrl(objectPath: string) {
  return photoStorage().getPublicUrl(objectPath).data.publicUrl;
}

export async function uploadPhoto(objectPath: string, bytes: Buffer, mime: string) {
  const {error} = await photoStorage().upload(objectPath, bytes, {
    contentType: mime, cacheControl: '604800', upsert: false
  });
  if (error) throw new AppError('Could not save the menu photo to Supabase Storage.', 503);
  return publicPhotoUrl(objectPath);
}
