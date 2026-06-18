import { del, list, put } from '@vercel/blob';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type SaveIcsOptions = {
  folder: string;
  slug: string;
  ics: string;
  origin?: string;
};

export type SaveIcsResult = {
  url: string;
  pathname: string;
  filename: string;
  size: number;
};

function normalizeFolder(folder: string) {
  return folder
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/');
}

export function normalizeSlug(value?: string | null) {
  const base = value?.trim() || `calendar-${Date.now()}`;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || `calendar-${Date.now()}`;
}

async function removeExistingIcsBlobs(folder: string, nextPathname: string, token: string) {
  let cursor: string | undefined;
  const targets: string[] = [];

  do {
    const page = await list({
      prefix: `${folder}/`,
      cursor,
      token
    });

    targets.push(
      ...page.blobs
        .map((blob) => blob.pathname)
        .filter((pathname) => pathname.endsWith('.ics') && pathname !== nextPathname)
    );
    cursor = page.cursor;
  } while (cursor);

  if (targets.length) {
    await del(targets, { token });
  }
}

async function removeExistingLocalIcs(publicFolder: string, filename: string) {
  try {
    const files = await readdir(publicFolder);
    await Promise.all(
      files
        .filter((file) => file.endsWith('.ics') && file !== filename)
        .map((file) => rm(join(publicFolder, file), { force: true }))
    );
  } catch {
    // The directory may not exist yet during first local save.
  }
}

export async function saveIcs({ folder, slug, ics, origin }: SaveIcsOptions): Promise<SaveIcsResult> {
  const safeFolder = normalizeFolder(folder || 'calendar-subscriptions');
  const safeSlug = normalizeSlug(slug);
  const filename = `${safeSlug}.ics`;
  const pathname = `${safeFolder}/${filename}`;
  const token = process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_BLOB_READ_WRITE_TOKEN;

  if (token) {
    await removeExistingIcsBlobs(safeFolder, pathname, token);
    const blob = await put(pathname, ics, {
      access: 'public',
      contentType: 'text/calendar; charset=utf-8',
      allowOverwrite: true,
      token
    });

    return {
      url: blob.url,
      pathname: blob.pathname,
      filename,
      size: ics.length
    };
  }

  if (process.env.LOCAL_BLOB_FALLBACK === '1' && !process.env.VERCEL) {
    const publicFolder = join(process.cwd(), 'public', 'generated-ics');
    await mkdir(publicFolder, { recursive: true });
    await removeExistingLocalIcs(publicFolder, filename);
    await writeFile(join(publicFolder, filename), ics, 'utf8');

    return {
      url: `${origin || ''}/generated-ics/${filename}`,
      pathname: `generated-ics/${filename}`,
      filename,
      size: ics.length
    };
  }

  throw new Error('Missing BLOB_READ_WRITE_TOKEN. Bind the one-blog-backend-blob store to this Vercel project.');
}
