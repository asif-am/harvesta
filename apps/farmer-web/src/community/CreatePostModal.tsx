import { useState, type FormEvent } from 'react';
import { User } from 'lucide-react';
import type { CommunityPost } from './types';
import type { Translation } from '../i18n/types';
import { api } from '../api';

type PostComposerCategory = 'pest' | 'mandi' | 'irrigation' | 'general';

export interface CreatePostModalProps {
  isOpen: boolean;
  farmer: {
    id: string;
    name: string;
    village?: string;
    state?: string;
  };
  language: string;
  t: Translation;
  onClose: () => void;
  onCreated: (post: CommunityPost) => void;
}

const INPUT_STYLE = {
  marginTop: '4px',
  padding: '8px 12px',
  borderRadius: '8px',
  border: '1px solid #cbd5e1',
} as const;

const LABEL_TITLE_STYLE = {
  fontSize: '12px',
  fontWeight: 700,
  color: '#334155',
} as const;

/**
 * Inline composer card for publishing a new Kisan Choupal community post.
 */
export default function CreatePostModal({
  isOpen,
  farmer,
  language,
  t,
  onClose,
  onCreated,
}: CreatePostModalProps) {
  const isHindi = language === 'hi';
  const bi = (hi: string, en: string) => (isHindi ? hi : en);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [crop, setCrop] = useState('');
  const [category, setCategory] = useState<PostComposerCategory>('general');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await api.community.createPost({
        title: title.trim(),
        content: content.trim(),
        category,
        crop: crop.trim() || undefined,
        authorId: farmer.id,
        authorName: farmer.name,
        authorVillage: farmer.village,
        authorState: farmer.state,
        authorAvatar: '',
        language,
      });

      if (res?.ok && res.post) {
        onCreated(res.post);
        setTitle('');
        setContent('');
        setCrop('');
        onClose();
      }
    } catch (err) {
      console.error('[Kisan Choupal] Error creating post:', err);
      alert(bi('पोस्ट प्रकाशित करने में त्रुटि हुई। कृपया पुनः प्रयास करें।', 'Failed to publish post. Please check your connection.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="composer-card animate-slide-down mb-4">
      <div className="composer-head">
        <span className="composer-avatar">
          <User size={18} />
        </span>
        <div>
          <strong>{farmer.name}</strong>
          <small>{farmer.village}, {farmer.state}</small>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-grid composer-form">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <label>
            <span style={LABEL_TITLE_STYLE}>
              {bi('विषय चुनें', 'Select Category')}
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as PostComposerCategory)}
              style={INPUT_STYLE}
            >
              <option value="general">{t.postCategoryGeneral}</option>
              <option value="pest">{t.postCategoryPests}</option>
              <option value="mandi">{t.postCategoryMandi}</option>
              <option value="irrigation">{t.postCategoryIrrigation}</option>
            </select>
          </label>

          <label>
            <span style={LABEL_TITLE_STYLE}>
              {bi('फसल का नाम (वैकल्पिक)', 'Crop Name (Optional)')}
            </span>
            <input
              type="text"
              placeholder={bi('उदा. गेहूं, सरसों, धान...', 'e.g. Wheat, Mustard, Rice...')}
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              maxLength={50}
              style={INPUT_STYLE}
            />
          </label>
        </div>

        <label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={LABEL_TITLE_STYLE}>{bi('शीर्षक', 'Title')}</span>
            <small style={{ color: title.length > 100 ? '#ea580c' : '#64748b' }}>
              {title.length}/120
            </small>
          </div>
          <input
            type="text"
            placeholder={bi('अपनी फसल का नाम व मुख्य सवाल लिखें...', 'Enter crop name and your core question...')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
            style={INPUT_STYLE}
          />
        </label>

        <label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={LABEL_TITLE_STYLE}>{t.typePostPlaceholder}</span>
            <small style={{ color: content.length > 900 ? '#ea580c' : '#64748b' }}>
              {content.length}/1000
            </small>
          </div>
          <textarea
            rows={4}
            placeholder={t.shareAdvice}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={1000}
            required
            style={INPUT_STYLE}
          />
        </label>

        <div className="composer-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={isSubmitting}
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={isSubmitting || !title.trim() || !content.trim()}
          >
            {isSubmitting ? bi('पोस्ट किया जा रहा है...', 'Publishing...') : t.postButton}
          </button>
        </div>
      </form>
    </div>
  );
}
