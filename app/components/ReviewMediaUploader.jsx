'use client';

import React, { useRef, useState } from 'react';
import { ImagePlus, Film, X, Loader2 } from 'lucide-react';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const SERVER_FALLBACK_LIMIT = 4 * 1024 * 1024;

/**
 * Reusable photo & video uploader for verified product reviews.
 * Uploads directly to Cloudinary via signed upload params (falling back to `/api/upload/review-media`
 * for smaller files if direct upload is blocked) so images and videos are stored on Cloudinary and
 * only their metadata (`url`, `publicId`, `type`, `thumbnail`) is persisted in MongoDB.
 */
export default function ReviewMediaUploader({
  media = [],
  onChange,
  disabled = false,
  maxItems = 6,
}) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const uploadSingleFile = async (file) => {
    const isVideo = file.type?.startsWith('video/');
    const isImage = file.type?.startsWith('image/');
    if (!isImage && !isVideo) {
      throw new Error(`Unsupported file format: ${file.name}`);
    }
    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      throw new Error(`${file.name} exceeds max size (${isVideo ? '50MB' : '10MB'}).`);
    }

    // 1. Try direct signed Cloudinary upload (handles large videos cleanly without serverless size limits)
    try {
      const signRes = await fetch('/api/upload/review-media', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (signRes.ok) {
        const sign = await signRes.json();
        if (sign.cloudName && sign.signature && sign.apiKey) {
          const cloudForm = new FormData();
          cloudForm.append('file', file);
          cloudForm.append('api_key', sign.apiKey);
          cloudForm.append('timestamp', String(sign.timestamp));
          cloudForm.append('signature', sign.signature);
          cloudForm.append('folder', sign.folder);

          const cloudRes = await fetch(
            `https://api.cloudinary.com/v1_1/${sign.cloudName}/auto/upload`,
            { method: 'POST', body: cloudForm }
          );
          if (cloudRes.ok) {
            const uploaded = await cloudRes.json();
            const type = uploaded.resource_type === 'video' ? 'video' : 'image';
            return {
              url: uploaded.secure_url,
              publicId: uploaded.public_id,
              type,
              thumbnail:
                type === 'video'
                  ? uploaded.secure_url.replace(/\.[^/.]+$/, '.jpg')
                  : undefined,
            };
          }
        }
      }
    } catch {
      // Fall through to server fallback below when file size permits
    }

    if (file.size > SERVER_FALLBACK_LIMIT) {
      throw new Error(`Could not upload "${file.name}". Please ensure it is under 50MB or try again.`);
    }

    // 2. Fallback server upload endpoint
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/upload/review-media', {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Media upload failed');
    }
    return {
      url: data.url,
      publicId: data.publicId,
      type: data.type === 'video' ? 'video' : 'image',
      ...(data.thumbnail ? { thumbnail: data.thumbnail } : {}),
    };
  };

  const handleFilesSelected = async (e) => {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    e.target.value = '';

    const remainingSlots = Math.max(0, maxItems - media.length);
    if (remainingSlots === 0) {
      setUploadError(`Maximum ${maxItems} photos/videos allowed per review.`);
      return;
    }

    const queue = selected.slice(0, remainingSlots);
    setUploadError('');
    setUploading(true);
    const uploadedItems = [];

    try {
      for (const file of queue) {
        const item = await uploadSingleFile(file);
        uploadedItems.push(item);
      }
      if (uploadedItems.length > 0) {
        onChange([...media, ...uploadedItems]);
      }
    } catch (err) {
      setUploadError(err.message || 'Could not upload file');
      if (uploadedItems.length > 0) {
        onChange([...media, ...uploadedItems]);
      }
    } finally {
      setUploading(false);
    }
  };

  const removeItem = (idx) => {
    onChange(media.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block font-bold text-gray-700 text-[11px] uppercase tracking-wider">
          Photos / Videos (Optional · Max {maxItems})
        </label>
        <span className="text-[10px] text-gray-400">
          {media.length}/{maxItems} attached
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
        onChange={handleFilesSelected}
        disabled={disabled || uploading || media.length >= maxItems}
        className="hidden"
      />

      {media.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {media.map((item, idx) => (
            <div
              key={`${item.url}-${idx}`}
              className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 bg-gray-100 group"
            >
              {item.type === 'video' ? (
                <>
                  <video
                    src={item.url}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 px-1 py-0.5 bg-black/75 text-white rounded text-[9px] font-bold flex items-center gap-0.5">
                    <Film className="w-2.5 h-2.5" /> Video
                  </span>
                </>
              ) : (
                <img
                  src={item.url}
                  alt={`Review upload ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => removeItem(idx)}
                aria-label="Remove media"
                className="absolute top-0.5 right-0.5 w-5 h-5 bg-black/75 text-white rounded-full flex items-center justify-center hover:bg-red-600 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {media.length < maxItems && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
          className="w-full py-2.5 px-3 border border-dashed border-gray-300 hover:border-black rounded-lg bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-700 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-black" />
              <span>Uploading to Cloudinary...</span>
            </>
          ) : (
            <>
              <ImagePlus className="w-4 h-4 text-gray-600" />
              <span>Add Photo or Video (JPG, PNG, MP4, WebM)</span>
            </>
          )}
        </button>
      )}

      {uploadError && (
        <p className="text-[11px] font-medium text-red-600">{uploadError}</p>
      )}
    </div>
  );
}
