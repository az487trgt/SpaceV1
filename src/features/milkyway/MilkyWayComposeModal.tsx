import React, { useRef, useState } from 'react';
import {
  FileText,
  ImagePlus,
  Music,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { MilkyWayActivity } from '../../types/milkyWay';
import {
  addMilkyWayMedia,
  createMilkyWayActivity,
  milkyWayMediaUrl,
  updateMilkyWayActivity,
} from '../../services/repositories/milkyWayRepository';
import { getSupabaseClient } from '../../services/supabase/client';

type AttachKind = 'image' | 'document' | 'audio' | 'file';

interface PendingFile {
  file: File;
  kind: AttachKind;
}

const KIND_META: Record<AttachKind, { label: string; accept: string; icon: typeof ImagePlus }> = {
  image: { label: 'Image', accept: 'image/*', icon: ImagePlus },
  document: {
    label: 'Document',
    accept: '.pdf,.doc,.docx,.txt,.md,.rtf,.xls,.xlsx,.ppt,.pptx',
    icon: FileText,
  },
  audio: { label: 'Audio', accept: 'audio/*', icon: Music },
  file: { label: 'File', accept: '*/*', icon: Paperclip },
};

function kindOfFile(file: File, requested: AttachKind): AttachKind {
  if (requested === 'image' || file.type.startsWith('image/')) return 'image';
  if (requested === 'document') return 'document';
  if (requested === 'audio' || file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

interface MilkyWayComposeModalProps {
  currentUserId: string;
  editing?: MilkyWayActivity | null;
  onClose: () => void;
  onSaved: (activityId: string) => void;
  onToast: (msg: string) => void;
}

export const MilkyWayComposeModal: React.FC<MilkyWayComposeModalProps> = ({
  currentUserId,
  editing = null,
  onClose,
  onSaved,
  onToast,
}) => {
  const [title, setTitle] = useState(editing?.title ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [coverPath, setCoverPath] = useState<string | null>(editing?.coverStoragePath ?? null);
  const [attachments, setAttachments] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const coverRef = useRef<HTMLInputElement>(null);
  const fileRefs = useRef<Record<AttachKind, HTMLInputElement | null>>({
    image: null,
    document: null,
    audio: null,
    file: null,
  });

  const uploadFile = async (file: File): Promise<string> => {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase client is not configured.');
    const ext = file.name.split('.').pop() || 'bin';
    const path = `mw/${currentUserId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await client.storage.from('milkyway-media').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw new Error(error.message);
    return path;
  };

  const addFiles = (requested: AttachKind, files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files)
      .map((file) => ({ file, kind: kindOfFile(file, requested) }))
      .slice(0, 10 - attachments.length);
    setAttachments((prev) => [...prev, ...next].slice(0, 10));
  };

  const removeAttachment = (idx: number) =>
    setAttachments((prev) => prev.filter((_, i) => i !== idx));

  const handleSubmit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const uploaded = await Promise.all(
        attachments.map(async (a, i) => ({
          storagePath: await uploadFile(a.file),
          name: a.file.name,
          kind: a.kind === 'image' ? ('image' as const) : ('file' as const),
          sortOrder: i,
        }))
      );

      let actId = editing?.id ?? '';
      if (editing) {
        await updateMilkyWayActivity(editing.id, {
          title,
          description,
          coverStoragePath: coverPath,
        });
      } else {
        actId = await createMilkyWayActivity({
          title,
          description,
          coverStoragePath: coverPath,
        });
      }
      if (uploaded.length > 0 && actId) {
        await addMilkyWayMedia(actId, uploaded);
      }
      onSaved(actId);
      onToast(editing ? 'Activity updated' : 'Activity shared');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not save activity');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card mw-compose" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{editing ? 'Edit activity' : 'Share to Milky Way'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>
        <p className="muted tiny">
          Shared anonymously — members see your activity, not your Space or profile link.
        </p>

        <label className="mw-field">
          <span>Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            placeholder="What are you sharing?"
            autoFocus
          />
        </label>

        <label className="mw-field">
          <span>Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
            rows={5}
            placeholder="Tell the galaxy about it…"
          />
        </label>

        <div className="mw-field">
          <span>Cover image</span>
          <div className="mw-cover-picker">
            {coverPath && milkyWayMediaUrl(coverPath) && (
              <img src={milkyWayMediaUrl(coverPath)!} alt="cover" />
            )}
            <input
              ref={coverRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  setCoverPath(await uploadFile(f));
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Upload failed');
                }
              }}
            />
            <button
              type="button"
              className="secondary-btn small"
              onClick={() => coverRef.current?.click()}
            >
              <ImagePlus size={14} strokeWidth={1.8} />
              {coverPath ? 'Change cover' : 'Add cover'}
            </button>
            {coverPath && (
              <button
                type="button"
                className="secondary-btn small"
                onClick={() => setCoverPath(null)}
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="mw-field">
          <span>Attachments</span>
          <div className="mw-attach-bar">
            {(Object.keys(KIND_META) as AttachKind[]).map((k) => {
              const meta = KIND_META[k];
              const Icon = meta.icon;
              return (
                <span key={k} className="mw-attach-wrap">
                  <input
                    ref={(el) => {
                      fileRefs.current[k] = el;
                    }}
                    type="file"
                    accept={meta.accept}
                    multiple={k !== 'document'}
                    hidden
                    onChange={(e) => {
                      addFiles(k, e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="mw-attach-btn"
                    onClick={() => fileRefs.current[k]?.click()}
                    title={`Attach ${meta.label.toLowerCase()}`}
                  >
                    <Icon size={15} strokeWidth={1.8} />
                    <span>{meta.label}</span>
                  </button>
                </span>
              );
            })}
          </div>
          {attachments.length > 0 && (
            <ul className="mw-attach-list">
              {attachments.map((a, i) => {
                const Icon = KIND_META[a.kind].icon;
                const preview = a.kind === 'image' ? URL.createObjectURL(a.file) : null;
                return (
                  <li key={`${a.file.name}-${i}`}>
                    {preview ? (
                      <img src={preview} alt="" />
                    ) : (
                      <Icon size={16} strokeWidth={1.8} />
                    )}
                    <span className="mw-attach-name">{a.file.name}</span>
                    <button
                      type="button"
                      className="icon-btn small-icon"
                      onClick={() => removeAttachment(i)}
                      aria-label="Remove attachment"
                    >
                      <X size={13} strokeWidth={2} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <small className="muted">Up to 10 files — images, documents, audio and more.</small>
        </div>

        <div className="modal-actions">
          <button type="button" className="secondary-btn small" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-btn small"
            disabled={busy || !title.trim()}
            onClick={() => void handleSubmit()}
          >
            <Send size={13} strokeWidth={2} />
            {editing ? 'Save changes' : 'Share'}
          </button>
        </div>
      </div>
    </div>
  );
};
