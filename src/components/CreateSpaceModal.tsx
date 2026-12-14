import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { CreateSpaceInput, MemberTone, SpaceVisibility } from '../types/domain';
import { uploadSpaceImage } from '../services/storageService';
import { SpaceThumbnail } from './SpaceThumbnail';

interface CreateSpaceModalProps {
  mode: 'parent' | 'activity';
  scopeId: string;
  onClose: () => void;
  onCreate: (input: CreateSpaceInput) => Promise<void> | void;
}

const TONES: Array<{ id: MemberTone; label: string }> = [
  { id: 'slate',  label: 'Steel'   },
  { id: 'blue',   label: 'Blue'    },
  { id: 'teal',   label: 'Teal'    },
  { id: 'amber',  label: 'Amber'   },
  { id: 'rose',   label: 'Rose'    },
  { id: 'indigo', label: 'Indigo'  },
];

export const CreateSpaceModal: React.FC<CreateSpaceModalProps> = ({
  mode,
  scopeId,
  onClose,
  onCreate,
}) => {
  const [name,          setName]         = useState('');
  const [description,   setDescription]  = useState('');
  const [tone,          setTone]         = useState<MemberTone>('slate');
  const [visibility,    setVisibility]   = useState<SpaceVisibility>('private');
  const [thumbnailUrl,  setThumbnailUrl] = useState<string | null>(null);
  const [coverUrl,      setCoverUrl]     = useState<string | null>(null);
  const [uploading,     setUploading]    = useState<'thumb' | 'cover' | null>(null);
  const [submitting,    setSubmitting]   = useState(false);
  const [error,         setError]        = useState('');

  const thumbInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
    kind: 'thumb' | 'cover'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(kind);
    try {
      const folder = mode === 'parent' ? 'space-thumbnails' : 'activity-thumbnails';
      const result = await uploadSpaceImage(file, folder, scopeId);
      if (kind === 'thumb') setThumbnailUrl(result.url);
      else                  setCoverUrl(result.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(null);
      event.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim(),
        thumbnailUrl,
        coverUrl,
        tone,
        ...(mode === 'parent' ? { visibility } : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create space.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewName = name.trim() || (mode === 'parent' ? 'Space' : 'Activity');

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-space-title"
        style={{ maxHeight: '90dvh', overflowY: 'auto' }}
      >
        <div className="modal-head">
          <h3 id="create-space-title">
            {mode === 'parent' ? 'New Space' : 'New Activity Space'}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          {/* Thumbnail preview row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <SpaceThumbnail name={previewName} imageUrl={thumbnailUrl} tone={tone} size="lg" />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {thumbnailUrl ? 'Custom thumbnail' : 'Auto monogram'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => thumbInputRef.current?.click()}
                  disabled={uploading !== null}
                >
                  {uploading === 'thumb'
                    ? <Loader2 size={12} strokeWidth={2} className="spin" />
                    : <Upload size={12} strokeWidth={1.8} />}
                  <span>{uploading === 'thumb' ? 'Uploading…' : 'Thumbnail'}</span>
                </button>
                {thumbnailUrl && (
                  <button type="button" className="icon-btn small-icon" onClick={() => setThumbnailUrl(null)} aria-label="Remove thumbnail">
                    <Trash2 size={13} strokeWidth={1.8} />
                  </button>
                )}
                <input ref={thumbInputRef} type="file" accept="image/*" hidden onChange={(e) => handleImageSelect(e, 'thumb')} />
              </div>
            </div>
          </div>

          {/* Name */}
          <label className="modal-label">
            {mode === 'parent' ? 'Space name' : 'Activity Space name'}
            <input
              className="modal-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={mode === 'parent' ? 'e.g. AZ & Hazel' : 'e.g. Seerah Reading'}
            />
          </label>

          {/* Description */}
          <label className="modal-label">
            Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
            <input
              className="modal-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={mode === 'parent' ? 'What brings members together?' : 'What lives here?'}
            />
          </label>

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
                disabled={uploading !== null}
              >
                {uploading === 'cover'
                  ? <Loader2 size={12} strokeWidth={2} className="spin" />
                  : <ImagePlus size={12} strokeWidth={1.8} />}
                <span>{uploading === 'cover' ? 'Uploading…' : coverUrl ? 'Change' : 'Upload'}</span>
              </button>
              {coverUrl && (
                <button type="button" className="icon-btn small-icon" onClick={() => setCoverUrl(null)} aria-label="Remove cover">
                  <Trash2 size={13} strokeWidth={1.8} />
                </button>
              )}
              <input ref={coverInputRef} type="file" accept="image/*" hidden onChange={(e) => handleImageSelect(e, 'cover')} />
            </div>
          </div>

          {/* Visibility — Parent Spaces only */}
          {mode === 'parent' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase' }}>
                Visibility
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {([
                  { id: 'private' as const, label: 'Private', hint: 'Invite-only via link or code' },
                  { id: 'public' as const, label: 'Public', hint: 'Discoverable; join needs approval' },
                ]).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVisibility(v.id)}
                    title={v.hint}
                    style={{
                      flex: 1,
                      border: `1px solid ${visibility === v.id ? 'var(--steel-border)' : 'var(--line-default)'}`,
                      background: visibility === v.id ? 'var(--steel-bg)' : 'var(--bg-elevated)',
                      color: visibility === v.id ? 'var(--text-primary)' : 'var(--text-muted)',
                      borderRadius: 9,
                      padding: '9px 10px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 140ms',
                    }}
                  >
                    {v.label}
                    <span style={{ display: 'block', fontSize: 10, fontWeight: 500, opacity: 0.7, marginTop: 2 }}>
                      {v.hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tone */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase' }}>Tone</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTone(t.id)}
                  style={{
                    border: `1px solid ${tone === t.id ? 'var(--steel-border)' : 'var(--line-default)'}`,
                    background: tone === t.id ? 'var(--steel-bg)' : 'var(--bg-elevated)',
                    color: tone === t.id ? 'var(--text-primary)' : 'var(--text-muted)',
                    borderRadius: 7,
                    padding: '5px 10px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 140ms',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="auth-banner error">
              <span>{error}</span>
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="secondary-btn" onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="primary-btn"
              disabled={!name.trim() || submitting || uploading !== null}
            >
              {submitting
                ? <Loader2 size={14} strokeWidth={2} className="spin" />
                : <Plus size={15} strokeWidth={2} />}
              <span>
                {submitting ? 'Creating…' : mode === 'parent' ? 'Create Space' : 'Create Activity Space'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
