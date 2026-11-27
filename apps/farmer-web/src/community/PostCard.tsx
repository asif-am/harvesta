import { useState, type ReactNode } from 'react';
import {
  Bug,
  Coins,
  Droplets,
  Sprout,
  RefreshCw,
  User,
  ShieldCheck,
  CheckCircle,
  Trash2,
  ThumbsUp,
  MessageSquare,
  Sparkles,
  Volume2,
  Square,
  Send,
} from 'lucide-react';
import type { CommunityPost } from './types';
import { formatRelativeTime } from './timeAgo';
import type { Translation } from '../i18n/types';

export interface PostCardProps {
  post: CommunityPost;
  currentFarmer: { id: string; name: string };
  language: string;
  t: Translation;
  isCommentsOpen: boolean;
  isSpeaking: boolean;
  isDeleting: boolean;
  isRequestingAdvisory: boolean;
  isSubmittingComment: boolean;
  deletingCommentId: string | null;
  onToggleComments: () => void;
  onLike: () => void;
  onDeletePost: () => void;
  onRequestAdvisory: () => void;
  onListen: () => void;
  onAddComment: (text: string) => Promise<boolean>;
  onDeleteComment: (commentId: string) => void;
}

const CATEGORY_BADGES: Record<
  CommunityPost['category'],
  { icon: ReactNode; fallbackLabel: string; translationKey: keyof Translation }
> = {
  pest: { icon: <Bug size={13} />, fallbackLabel: 'Pests', translationKey: 'postCategoryPests' },
  mandi: { icon: <Coins size={13} />, fallbackLabel: 'Mandi', translationKey: 'postCategoryMandi' },
  irrigation: { icon: <Droplets size={13} />, fallbackLabel: 'Irrigation', translationKey: 'postCategoryIrrigation' },
  general: { icon: <Sprout size={13} />, fallbackLabel: 'General', translationKey: 'postCategoryGeneral' },
};

const ICON_BTN_RESET = {
  background: 'none',
  border: 'none',
  color: '#94a3b8',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
} as const;

/**
 * Single discussion card in Kisan Choupal with actions and collapsible replies drawer.
 */
export default function PostCard({
  post,
  currentFarmer,
  language,
  t,
  isCommentsOpen,
  isSpeaking,
  isDeleting,
  isRequestingAdvisory,
  isSubmittingComment,
  deletingCommentId,
  onToggleComments,
  onLike,
  onDeletePost,
  onRequestAdvisory,
  onListen,
  onAddComment,
  onDeleteComment,
}: PostCardProps) {
  const [commentDraft, setCommentDraft] = useState('');

  const isHindi = language === 'hi';
  const bi = (hi: string, en: string) => (isHindi ? hi : en);
  const isAuthor = post.authorId === currentFarmer.id || post.authorName === currentFarmer.name;
  const commentsList = Array.isArray(post.comments) ? post.comments : [];
  const catBadge = CATEGORY_BADGES[post.category];

  const handleSendComment = async () => {
    const trimmed = commentDraft.trim();
    if (!trimmed || trimmed.length < 2) return;
    const saved = await onAddComment(trimmed);
    if (saved) setCommentDraft('');
  };

  return (
    <article className="post-card">
      <div className="post-card-header">
        <div className="post-author-group">
          <span className="post-author-avatar">
            <User size={18} />
          </span>
          <div>
            <div className="author-name-row">
              <strong>{post.authorName}</strong>
              {post.isVerified && (
                <span className="verified-tag" title={t.verifiedAgronomist}>
                  <CheckCircle size={11} style={{ display: 'inline', marginRight: '3px' }} />
                  {t.verifiedAgronomist}
                </span>
              )}
              {isAuthor && (
                <span style={{ fontSize: '10px', background: '#e2e8f0', color: '#475569', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>
                  {bi('आपकी पोस्ट', 'You')}
                </span>
              )}
            </div>
            <small>
              {post.authorVillage ? `${post.authorVillage} · ` : ''}
              {formatRelativeTime(post.createdAt, language)}
            </small>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className={`post-category-tag ${post.category}`}>
            {catBadge && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {catBadge.icon} {t[catBadge.translationKey] || catBadge.fallbackLabel}
              </span>
            )}
          </span>

          {isAuthor && (
            <button
              type="button"
              onClick={onDeletePost}
              disabled={isDeleting}
              title={bi('पोस्ट हटाएं', 'Delete Post')}
              style={{ ...ICON_BTN_RESET, padding: '4px', borderRadius: '4px' }}
            >
              {isDeleting ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>
          )}
        </div>
      </div>

      <h3 className="post-title">{post.title}</h3>
      <p className="post-body-text">{post.content}</p>

      {post.imageUrl && (
        <div className="post-image-frame">
          <img src={post.imageUrl} alt="Crop sample" />
        </div>
      )}

      <div className="post-footer-bar">
        <button
          type="button"
          className={`post-action-btn like-btn ${post.isLiked ? 'liked' : ''}`}
          onClick={onLike}
        >
          <ThumbsUp size={14} className={post.isLiked ? 'fill-emerald-600' : ''} />
          <span>{post.likes} {t.helpful}</span>
        </button>

        <button
          type="button"
          className="post-action-btn comment-btn"
          onClick={onToggleComments}
        >
          <MessageSquare size={14} />
          <span>{commentsList.length} {t.comments}</span>
        </button>

        <button
          type="button"
          className="post-action-btn agronomist-btn"
          onClick={onRequestAdvisory}
          disabled={isRequestingAdvisory}
          title={bi('ICAR कृषि वैज्ञानिक से सलाह लें', 'Request ICAR Expert Advice')}
          style={{
            background: isRequestingAdvisory ? '#ecfdf5' : '#f0fdf4',
            borderColor: '#a7f3d0',
            color: '#065f46',
          }}
        >
          {isRequestingAdvisory ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
          <span>
            {isRequestingAdvisory
              ? bi('परामर्श तैयार हो रहा है...', 'Consulting ICAR...')
              : bi('ICAR वैज्ञानिक सलाह', 'Ask Agronomist')}
          </span>
        </button>

        <button
          type="button"
          className={`post-action-btn audio-listen-btn ${isSpeaking ? 'active' : ''}`}
          onClick={onListen}
          title={bi('बोलकर सुनें', 'Read Aloud')}
        >
          {isSpeaking ? <Square size={14} /> : <Volume2 size={14} />}
          <span>{isSpeaking ? bi('रोकें', 'Stop') : bi('सुनें', 'Listen')}</span>
        </button>
      </div>

      {isCommentsOpen && (
        <div className="comments-drawer">
          <div className="comments-list">
            {commentsList.length === 0 && (
              <p className="no-comments-text">
                {bi('अभी कोई जवाब नहीं है। आप पहली सलाह दें!', 'No replies yet. Be the first to advise!')}
              </p>
            )}

            {commentsList.map((comment) => {
              const isCommentAuthor =
                comment.authorId === currentFarmer.id || comment.authorName === currentFarmer.name;
              const isDeletingThisComment = deletingCommentId === comment.id;

              return (
                <div
                  key={comment.id}
                  className={`comment-item ${comment.isAgronomist ? 'agronomist-comment' : ''}`}
                >
                  <span className="comment-avatar">
                    {comment.isAgronomist ? <ShieldCheck size={18} /> : <User size={18} />}
                  </span>
                  <div className="comment-bubble">
                    <div className="comment-author-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong>{comment.authorName}</strong>
                        {comment.isAgronomist && (
                          <span
                            style={{
                              fontSize: '9.5px',
                              fontWeight: 800,
                              background: '#059669',
                              color: '#ffffff',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              letterSpacing: '0.5px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <CheckCircle size={10} /> ICAR / KVK
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <small>{formatRelativeTime(comment.createdAt, language)}</small>
                        {isCommentAuthor && !comment.isAgronomist && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(comment.id)}
                            disabled={isDeletingThisComment}
                            title={bi('जवाब हटाएं', 'Delete reply')}
                            style={{ ...ICON_BTN_RESET, padding: '0 2px' }}
                          >
                            {isDeletingThisComment ? <RefreshCw size={11} className="animate-spin" /> : <Trash2 size={11} />}
                          </button>
                        )}
                      </div>
                    </div>
                    <p>{comment.content}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="comment-composer-row">
            <input
              type="text"
              placeholder={bi('अपनी सलाह / जवाब लिखें (Write your advice)...', 'Write your advice or answer...')}
              value={commentDraft}
              maxLength={500}
              onChange={(e) => setCommentDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleSendComment();
                }
              }}
              disabled={isSubmittingComment}
            />
            <button
              type="button"
              className="primary-button send-comment-btn"
              onClick={() => void handleSendComment()}
              disabled={isSubmittingComment || !commentDraft.trim()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Send size={13} />
              <span>
                {isSubmittingComment ? bi('भेजा जा रहा है...', 'Sending...') : bi('भेजें', 'Send')}
              </span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
