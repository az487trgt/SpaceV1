import { getSupabaseClient, isSupabaseConfigured } from './supabase/client';

export const MEDIA_BUCKET = 'space-media';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB — thumbnails / covers
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB — activity attachments
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type StorageFolder =
  | 'space-thumbnails'
  | 'activity-thumbnails'
  | 'attachments'
  | 'avatars';

export interface UploadMediaResult {
  url: string;
  storagePath?: string;
  mode: 'supabase' | 'local';
}

export interface UploadFileResult extends UploadMediaResult {
  fileName: string;
  mimeType: string;
  sizeLabel: string;
  kind: 'image' | 'file';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file as data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

/**
 * True when a stored media value is a `space-media` storage path rather than
 * an absolute URL or local data URL.  Paths are signed at read time so media
 * survives signed-URL expiry.
 */
export function isStorageMediaPath(value: string | null | undefined): value is string {
  return Boolean(
    value &&
      !/^https?:\/\//i.test(value) &&
      !value.startsWith('data:') &&
      !value.startsWith('blob:')
  );
}

async function uploadToBucket(
  file: File,
  folder: StorageFolder,
  scopeId: string
): Promise<UploadMediaResult> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${scopeId}/${Date.now()}-${safeName}`;
  const { error } = await client.storage.from(MEDIA_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  const { data: signedData, error: signError } = await client.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (signError || !signedData?.signedUrl) {
    throw new Error(`Could not sign media URL: ${signError?.message ?? 'Unknown error'}`);
  }
  return {
    url: signedData.signedUrl,
    storagePath: path,
    mode: 'supabase',
  };
}

async function localFallback(file: File): Promise<UploadMediaResult> {
  const dataUrl = await readFileAsDataUrl(file);
  return { url: dataUrl, mode: 'local' };
}

/**
 * Uploads an image thumbnail/cover.
 * - When Supabase is configured and authenticated, uploads to the `space-media` Storage bucket.
 * - In Local Demo Mode (no credentials), converts locally to a Data URL so previews work without pretending remote sync.
 *
 * Store `result.storagePath ?? result.url` for persistence: the storage path is
 * re-signed on every read, while `result.url` is a signed URL that expires.
 */
export async function uploadSpaceImage(
  file: File,
  folder: 'space-thumbnails' | 'activity-thumbnails' | 'attachments' | 'avatars',
  scopeId: string
): Promise<UploadMediaResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, WebP, SVG).');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image must be smaller than 5 MB.');
  }

  const client = getSupabaseClient();
  if (isSupabaseConfigured() && client) {
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session) {
      return uploadToBucket(file, folder, scopeId);
    }
  }

  return localFallback(file);
}

/**
 * Uploads a general file attachment (image or document) for an Activity.
 * Images are also allowed here so a single picker can accept mixed selections.
 */
export async function uploadSpaceFile(
  file: File,
  scopeId: string
): Promise<UploadFileResult> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty.`);
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" is larger than 25 MB.`);
  }

  const kind: 'image' | 'file' = file.type.startsWith('image/') ? 'image' : 'file';
  const meta = {
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeLabel: formatFileSize(file.size),
    kind,
  };

  const client = getSupabaseClient();
  if (isSupabaseConfigured() && client) {
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session) {
      const result = await uploadToBucket(file, 'attachments', scopeId);
      return { ...result, ...meta };
    }
  }

  // Demo mode: images get a data URL so the gallery still previews;
  // other files keep metadata only (nothing to preview locally).
  const result = kind === 'image' ? await localFallback(file) : { url: '', mode: 'local' as const };
  return { ...result, ...meta };
}

/** Best-effort removal of storage objects; failures are ignored. */
export async function deleteSpaceMediaObjects(paths: string[]): Promise<void> {
  const unique = Array.from(new Set(paths.filter(isStorageMediaPath)));
  if (unique.length === 0) return;
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.storage.from(MEDIA_BUCKET).remove(unique);
  } catch {
    // Storage cleanup is best-effort; orphaned objects do not break the app.
  }
}

/** Creates a fresh signed URL for a stored media path (7-day TTL). */
export async function signSpaceMediaPath(path: string): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client || !isStorageMediaPath(path)) return null;
  const { data, error } = await client.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
