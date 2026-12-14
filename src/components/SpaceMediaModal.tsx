import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, Upload, X } from 'lucide-react';
import { uploadSpaceImage } from '../services/storageService';
import { SpaceThumbnail } from './SpaceThumbnail';
import { MemberTone } from '../types/domain';

export interface SpaceMediaPatch {
  thumbnailUrl?: string | null;
  coverUrl?: string | null;
}

interface SpaceMediaModalProps {
  title: string;
  tone: MemberTone;
  initialThumbnailUrl?: string | null;
  initialCoverUrl?: string | null;
  scopeId: string; // parent space id — storage policies key off this
  variant?: 'activity' | 'parent'; // selects branding folder (storage policy enforced)
  onSave: (patch: SpaceMediaPatch) => Promise<void> | void;
  onClose: () => void;
}

/**
 * Editor for an Activity Space's thumbnail and cover image.
 * Stores the durable storage path (re-signed on read), falling back to a
 * data URL in local demo mode.  `initialXUrl` values are already-resolved
 * display URLs used only for previews.
 */
export const SpaceMediaModal: React.FC<SpaceMediaModalProps> = ({
  title,
  tone,
  initialThumbnailUrl,
  initialCoverUrl,
  scopeId,
  variant = 'activity',
  onSave,
  onClose,
}) => {
  const [thumbStored, setThumbStored] = useState<string | null | undefined>(undefined);
  const [coverStored, setCoverStored] = useState<string | null | undefined>(undefined);
  const [thumbPreview, setThumbPreview] = useState<string | null>(initialThumbnailUrl ?? null);
  const [coverPreview, setCoverPreview] = useState<string | null>(initialCoverUrl ?? null);
  const [uploading, setUploading] = useState<'thumb' | 'cover' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const thumbInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
    kind: 'thumb' | 'cover'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(kind);
    try {
      const folder =
        variant === 'parent' ? 'space-thumbnails' : 'activity-thumbnails';
      const result = await uploadSpaceImage(file, folder, scopeId);
      const stored = result.storagePath ?? result.url;
      if (kind === 'thumb') {
        setThumbStored(stored);
        setThumbPreview(result.url);
      } else {
        setCoverStored(stored);
        setCoverPreview(result.url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(null);
      event.target.value = '';
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const patch: SpaceMediaPatch = {};
      if (thumbStored !== undefined) patch.thumbnailUrl = thumbStored;
      if (coverStored !== undefined) patch.coverUrl = coverStored;
      await onSave(patch);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save media.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="space-media-title"
        style={{ maxHeight: '90dvh', overflowY: 'auto' }}
      >
        <div className="modal-head">
          <h3 id="space-media-title">{title} — Media</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <div className="modal-form">
          {/* Thumbnail */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <SpaceThumbnail name={title} imageUrl={thumbPreview} tone={tone} size="lg" />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {thumbPreview ? 'Custom thumbnail' : 'Auto monogram'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => thumbInputRef.current?.click()}
                  disabled={uploading !== null || saving}
                >
                  {uploading === 'thumb'
                    ? <Loader2 size={12} strokeWidth={2} className="spin" />
                    : <Upload size={12} strokeWidth={1.8} />}
                  <span>{uploading === 'thumb' ? 'Uploading…' : thumbPreview ? 'Change' : 'Thumbnail'}</span>
                </button>
                {thumbPreview && (
                  <button
                    type="button"
                    className="icon-btn small-icon"
                    onClick={() => { setThumbStored(null); setThumbPreview(null); }}
                    aria-label="Remove thumbnail"
                  >
                    <Trash2 size={13} strokeWidth={1.8} />
                  </button>
                )}
                <input ref={thumbInputRef} type="file" accept="image/*" hidden onChange={(e) => handleSelect(e, 'thumb')} />
              </div>
            </div>
          </div>

          {/* Cover */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Cover image <span style={{ opacity: 0.6 }}>(optional)</span>
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="secondary-btn small"
                onClick={() => coverInputRef.current?.click()}
                disabled={uploading !== null || saving}
              >
                {uploading === 'cover'
                  ? <Loader2 size={12} strokeWidth={2} className="spin" />
                  : <ImagePlus size={12} strokeWidth={1.8} />}
                <span>{uploading === 'cover' ? 'Uploading…' : coverPreview ? 'Change' : 'Upload'}</span>
              </button>
              {coverPreview && (
                <button
                  type="button"
                  className="icon-btn small-icon"
                  onClick={() => { setCoverStored(null); setCoverPreview(null); }}
                  aria-label="Remove cover"
                >
                  <Trash2 size={13} strokeWidth={1.8} />
                </button>
              )}
              <input ref={coverInputRef} type="file" accept="image/*" hidden onChange={(e) => handleSelect(e, 'cover')} />
            </div>
          </div>
          {coverPreview && (
            <img
              src={coverPreview}
              alt="Cover preview"
              style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line-subtle)' }}
            />
          )}

          {error && (
            <div className="auth-banner error">
              <span>{error}</span>
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="primary-btn" onClick={handleSave} disabled={saving || uploading !== null}>
              {saving
                ? <Loader2 size={14} strokeWidth={2} className="spin" />
                : <Upload size={15} strokeWidth={2} />}
              <span>{saving ? 'Saving…' : 'Save media'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SpaceMediaModal;
