"use client";
import imageCompression from 'browser-image-compression';

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export function isCompressibleImage(file: File): boolean {
  const ext = getExtension(file.name);
  if (IMAGE_EXTENSIONS.includes(ext)) return true;
  if (file.type && /^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) return true;
  return false;
}

/**
 * Automatically compresses attached machinery/nameplate photos or image drawings
 * (JPG/PNG/WEBP) client-side before saving to IndexedDB or uploading.
 *
 * Target size: ~300–500 KB (maxSizeMB: 0.45, maxWidthOrHeight: 1600, useWebWorker: true).
 * Preserves legibility for technical nameplates/drawings and leaves non-image files (.pdf, .docx, etc.) untouched.
 */
export async function compressAttachmentFile(file: File): Promise<File> {
  if (!isCompressibleImage(file)) {
    return file;
  }

  try {
    const compressedBlob = await imageCompression(file, {
      maxSizeMB: 0.45,
      maxWidthOrHeight: 1600,
      useWebWorker: true,
      initialQuality: 0.88,
      preserveExif: false,
    });

    const compressedFile = new File([compressedBlob], file.name, {
      type: compressedBlob.type || file.type || 'image/jpeg',
      lastModified: Date.now(),
    });

    return compressedFile.size < file.size || file.size > 450 * 1024 ? compressedFile : file;
  } catch {
    return file;
  }
}

export async function compressAttachmentFiles(files: File[] | FileList): Promise<File[]> {
  const list = Array.from(files);
  return Promise.all(list.map((f) => compressAttachmentFile(f)));
}
