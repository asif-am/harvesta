import { useState, useEffect, useRef, type ReactNode } from 'react';
import {
  Users,
  GraduationCap,
  Zap,
  PenSquare,
  Flame,
  PhoneCall,
  Globe,
  Bug,
  Coins,
  Droplets,
  Sprout,
  Plus,
  X,
  MapPin,
  CheckCircle,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import type { CommunityPost, PostCategory } from './types';
import { loadCachedCommunityPosts, saveCachedCommunityPosts, clearCachedComments } from './communityStore';
import CreatePostModal from './CreatePostModal';
import PostCard from './PostCard';
import { api } from '../api';
import { useFarmerAuth } from '../auth/authContext';
import { useLanguage } from '../i18n';
import { speakNatural } from '../voice/speechSynthesizer';
import { PageHeader, SegmentedControl, Button, EmptyState, MetricCard } from '../components/CommonUI';

const BANNER_CHIP_STYLE = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  background: 'rgba(255,255,255,0.15)',
  padding: '4px 10px',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#ffffff',
} as const;

export default function CommunityPage() {
  const { farmer } = useFarmerAuth();
  const { t, language } = useLanguage();
  const isHindi = language === 'hi';
  const bi = (hi: string, en: string) => (isHindi ? hi : en);

  const hasFetchedRef = useRef(false);
  const [posts, setPosts] = useState<CommunityPost[]>(() => loadCachedCommunityPosts());
  const [selectedCategory, setSelectedCategory] = useState<PostCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showComposer, setShowComposer] = useState(false);
  const [activeTab, setActiveTab] = useState<'community' | 'experts'>('community');

  // Post interaction state
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>(null);
  const [submittingCommentPostId, setSubmittingCommentPostId] = useState<string | null>(null);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);
  const [speakingPostId, setSpeakingPostId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [requestingAdvisoryPostId, setRequestingAdvisoryPostId] = useState<string | null>(null);

  const commitPosts = (updater: CommunityPost[] | ((prev: CommunityPost[]) => CommunityPost[])) => {
    setPosts((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveCachedCommunityPosts(next);
      return next;
    });
  };

  useEffect(() => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    clearCachedComments();

    api.community
      .list({ farmerId: farmer.id })
      .then((res) => {
        if (res?.ok && Array.isArray(res.posts)) {
          commitPosts(res.posts);
        }
      })
      .catch((err) => {
        console.warn('[Kisan Choupal] API list failed, using cached posts:', err);
      });
  }, [farmer.id]);

  const categories: { id: PostCategory; label: string; icon: ReactNode }[] = [
    { id: 'all', label: t.postCategoryAll, icon: <Globe size={15} /> },
    { id: 'pest', label: t.postCategoryPests, icon: <Bug size={15} /> },
    { id: 'mandi', label: t.postCategoryMandi, icon: <Coins size={15} /> },
    { id: 'irrigation', label: t.postCategoryIrrigation, icon: <Droplets size={15} /> },
    { id: 'general', label: t.postCategoryGeneral, icon: <Sprout size={15} /> },
  ];

  const expertPosts = posts.filter(
    (p) => p.isVerified || (Array.isArray(p.comments) && p.comments.some((c) => c.isAgronomist))
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const displayPosts = (activeTab === 'experts' ? expertPosts : posts).filter((p) => {
    if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
    if (!normalizedQuery) return true;

    return [p.title, p.content, p.authorName, p.crop, p.authorVillage].some(
      (field) => field && field.toLowerCase().includes(normalizedQuery)
    );
  });

  // Handle Like with in-flight debounce and bidirectional localStorage rollback
  const handleLike = async (postId: string) => {
    if (likingPostId === postId) return;
    setLikingPostId(postId);

    const previousPosts = [...posts];
    commitPosts(
      posts.map((p) => {
        if (p.id !== postId) return p;
        const nextLiked = !p.isLiked;
        return {
          ...p,
          isLiked: nextLiked,
          likes: nextLiked ? p.likes + 1 : Math.max(0, p.likes - 1),
        };
      })
    );

    try {
      const res = await api.community.toggleLike(postId, farmer.id);
      if (res?.ok) {
        commitPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, likes: res.likes, isLiked: res.isLiked } : p))
        );
      }
    } catch (err) {
      console.error('[Kisan Choupal] Failed to toggle like:', err);
      commitPosts(previousPosts);
    } finally {
      setLikingPostId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm(bi('क्या आप इस संवाद को हटाना चाहते हैं?', 'Are you sure you want to delete this discussion post?'))) {
      return;
    }

    setDeletingPostId(postId);
    try {
      const res = await api.community.deletePost(postId, farmer.id);
      if (res?.ok) {
        commitPosts((prev) => prev.filter((p) => p.id !== postId));
      } else {
        alert(res?.message || bi('हटाने में असमर्थ।', 'Could not delete post.'));
      }
    } catch (err) {
      console.error('[Kisan Choupal] Error deleting post:', err);
      alert(bi('हटाने में त्रुटि हुई।', 'Error deleting post.'));
    } finally {
      setDeletingPostId(null);
    }
  };

  const handleAddComment = async (postId: string, text: string): Promise<boolean> => {
    setSubmittingCommentPostId(postId);
    try {
      const res = await api.community.addComment(postId, {
        content: text,
        authorId: farmer.id,
        authorName: farmer.name,
        authorAvatar: '',
      });

      if (res?.ok && res.comment) {
        commitPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, res.comment] } : p))
        );
        return true;
      }
      return false;
    } catch (err) {
      console.error('[Kisan Choupal] Error adding comment:', err);
      alert(bi('जवाब जोड़ने में त्रुटि हुई।', 'Failed to post reply.'));
      return false;
    } finally {
      setSubmittingCommentPostId(null);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    if (!window.confirm(bi('क्या आप इस जवाब को हटाना चाहते हैं?', 'Delete this reply?'))) return;

    setDeletingCommentId(commentId);
    try {
      const res = await api.community.deleteComment(postId, commentId, farmer.id);
      if (res?.ok) {
        commitPosts((prev) =>
          prev.map((p) =>
            p.id === postId ? { ...p, comments: p.comments.filter((c) => c.id !== commentId) } : p
          )
        );
      }
    } catch (err) {
      console.error('[Kisan Choupal] Error deleting comment:', err);
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleRequestAiAdvisory = async (postId: string) => {
    setRequestingAdvisoryPostId(postId);
    try {
      const res = await api.community.requestAiAdvisory(postId);
      if (res?.ok && res.post) {
        commitPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
        setExpandedCommentsPostId(postId);
      }
    } catch (err) {
      console.error('[Kisan Choupal] Error requesting agronomist advisory:', err);
      alert(bi('कृषि वैज्ञानिक परामर्श सेवा अभी अनुपलब्ध है।', 'Agronomist advisory service is temporarily unavailable.'));
    } finally {
      setRequestingAdvisoryPostId(null);
    }
  };

  const handleListenPost = async (post: CommunityPost) => {
    if (speakingPostId === post.id) return;
    setSpeakingPostId(post.id);

    const topAgronomist = post.comments.find((c) => c.isAgronomist);
    const speechText = topAgronomist
      ? `${post.title}. ${post.content}. ICAR वैज्ञानिक परामर्श: ${topAgronomist.content}`
      : `${post.title}. ${post.content}.`;

    try {
      await speakNatural({
        text: speechText,
        language: post.language || language,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      });
    } finally {
      setSpeakingPostId(null);
    }
  };

  const totalComments = posts.reduce(
    (acc, p) => acc + (Array.isArray(p.comments) ? p.comments.length : 0),
    0
  );

  const bannerChips = [
    { icon: <Users size={14} />, text: `${posts.length} ${bi('सक्रिय संवाद', 'Active Discussions')}` },
    { icon: <GraduationCap size={14} />, text: `${expertPosts.length} ${bi('वैज्ञानिक समाधान', 'Expert Answers')}` },
    { icon: <Zap size={14} />, text: bi('खुला किसान मंच', 'Open Farmer Forum') },
  ];

  const guidelines = [
    bi('फसल का नाम व लक्षण स्पष्ट लिखें', 'State crop name, age & symptoms clearly'),
    bi('रासायनिक मात्रा ICAR के नियमों अनुसार रखें', 'Ground all chemical dosages in ICAR PoP'),
    bi('अस्पष्ट दवाओं या अनपेक्षित विज्ञापनों से बचें', 'Zero tolerance for unverified agro-chemicals'),
    bi('साथी किसानों से सम्मानपूर्वक चर्चा करें', 'Respect fellow farmers across all regions'),
  ];

  return (
    <div className="community-page universal-page-layout">
      <PageHeader
        title={t.community}
        subtitle={t.communitySubtitle}
        icon={<Users size={22} />}
        eyebrow="KISAN CHOUPAL"
        action={
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Button
              variant="primary"
              onClick={() => setShowComposer(!showComposer)}
              icon={showComposer ? <X size={15} /> : <Plus size={15} />}
            >
              {showComposer ? bi('बंद करें', 'Close') : t.newPost}
            </Button>
          </div>
        }
      />

      <section className="farm-banner-modern">
        <div className="farm-banner-meta">
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '1px',
              color: '#6ee7b7',
              textTransform: 'uppercase',
            }}
          >
            {bi('किसान चौपाल एवं कृषि वैज्ञानिक मंच', 'KISAN CHOUPAL & EXPERT EXCHANGE')}
          </span>
          <h2>{bi('सामुदायिक संवाद एवं विशेषज्ञ परामर्श', 'Farmer Community & Agro Advisory')}</h2>
          <p style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <MapPin size={14} />
            <span>
              {farmer.village
                ? `${farmer.village}, ${farmer.state}`
                : bi('अखिल भारतीय किसान नेटवर्क', 'Pan-India Farmer Network')}{' '}
              · {bi('ICAR एवं KVK कृषि वैज्ञानिक सक्रिय', 'ICAR & KVK Certified Agronomists Active')}
            </span>
          </p>
          <div style={{ marginTop: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {bannerChips.map((chip, idx) => (
              <span key={idx} style={BANNER_CHIP_STYLE}>
                {chip.icon} {chip.text}
              </span>
            ))}
          </div>
        </div>

        <div className="farm-banner-stat-box">
          <small style={{ color: '#a7f3d0', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' }}>
            {bi('चौपाल सहभागिता', 'Community Pulse')}
          </small>
          <div style={{ fontSize: '28px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
            {posts.length}{' '}
            <span style={{ fontSize: '16px', fontWeight: 600 }}>{bi('पोस्ट्स', 'Posts')}</span>
          </div>
          <div style={{ fontSize: '11.5px', color: '#e2e8f0', marginTop: '2px' }}>
            {expertPosts.length} {bi('विशेषज्ञ उत्तरित', 'ICAR Verified Solutions')}
          </div>
          <button
            type="button"
            className="hero-banner-btn-white btn-sm"
            onClick={() => setShowComposer(!showComposer)}
            style={{ marginTop: '12px', width: '100%' }}
          >
            {showComposer ? <X size={14} /> : <PenSquare size={14} />}
            <span>{showComposer ? bi('बंद करें', 'Close') : bi('नया सवाल पूछें', 'Ask Question')}</span>
          </button>
        </div>
      </section>

      <div className="universal-metric-grid">
        <MetricCard
          variant="emerald"
          icon={<Users size={20} />}
          label={bi('सक्रिय संवाद', 'Community Discussions')}
          value={`${posts.length} ${bi('खुली चर्चाएँ', 'Open Threads')}`}
          subtext={`${totalComments} ${bi('किसानों के अनुभव व जवाब', 'Farmer replies & insights')}`}
        />
        <MetricCard
          variant="mint"
          icon={<GraduationCap size={20} />}
          label={bi('KVK वैज्ञानिक समाधान', 'ICAR/KVK Solutions')}
          value={`${expertPosts.length} ${bi('प्रमाणित उत्तर', 'Verified Advisories')}`}
          subtext={bi('ICAR पैकेज ऑफ प्रैक्टिसेज आधारित', 'Grounded in ICAR agronomy')}
        />
        <MetricCard
          variant="amber"
          icon={<Flame size={20} />}
          label={bi('मौसमी ट्रेंडिंग विषय', 'Seasonal Trending')}
          value={bi('गेहूं CRI व रतुआ', 'Wheat CRI & Yellow Rust')}
          subtext={bi('यूरिया टॉप-ड्रेसिंग व फफूंद सुरक्षा', 'Urea top-dressing & fungal vigilance')}
        />
        <MetricCard
          variant="blue"
          icon={<PhoneCall size={20} />}
          label={bi('किसान कॉल सेंटर (टोल-फ्री)', 'KCC Agronomist Hotline')}
          value="1800-180-1551"
          subtext={bi('प्रातः 6:00 से रात्रि 10:00 तक निशुल्क', 'Toll-Free Govt Agronomist Support')}
        />
      </div>

      <div className="community-layout-grid">
        <div className="community-main-col">
          <div className="mb-3">
            <SegmentedControl
              activeId={activeTab}
              onChange={(tab) => setActiveTab(tab as 'community' | 'experts')}
              options={[
                { id: 'community', label: bi('किसान समुदाय', 'Community Feed'), icon: <Users size={15} />, count: posts.length },
                { id: 'experts', label: bi('कृषि विशेषज्ञ (ICAR/KVK)', 'Expert Answers'), icon: <GraduationCap size={15} />, count: expertPosts.length },
              ]}
            />
          </div>

          <div className="community-search-container mb-3" style={{ position: 'relative' }}>
            <input
              type="text"
              className="community-search-input"
              placeholder={bi(
                'फसलों, कीटों, रोगों या सवालों में खोजें (जैसे: गेहूं, पीला रतुआ, यूरिया)...',
                'Search crops, pests, diseases or discussions (e.g. Wheat, Yellow Rust)...'
              )}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 38px 10px 14px',
                borderRadius: '12px',
                border: '1px solid var(--card-border, #e2e8f0)',
                background: '#ffffff',
                fontSize: '13.5px',
                boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05))',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="community-category-bar mb-3">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`community-cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <CreatePostModal
            isOpen={showComposer}
            farmer={farmer}
            language={language}
            t={t}
            onClose={() => setShowComposer(false)}
            onCreated={(createdPost) => commitPosts((prev) => [createdPost, ...prev])}
          />

          <div className="posts-feed">
            {displayPosts.length === 0 && (
              <EmptyState
                icon={<Sprout size={36} />}
                title={searchQuery ? bi('कोई संवाद नहीं मिला', 'No matching discussions') : (t.noPostsYet || 'No posts yet')}
                message={
                  searchQuery
                    ? bi(
                        `"${searchQuery}" से संबंधित कोई प्रश्न या अनुभव नहीं मिला। नया सवाल पूछें!`,
                        `No discussions matching "${searchQuery}". Start a new topic!`
                      )
                    : bi('समुदाय में पहला सवाल या फसल अनुभव साझा करें।', 'Be the first to share an agronomic question or farm update.')
                }
                action={
                  <Button variant="primary" size="sm" onClick={() => setShowComposer(true)} icon={<Plus size={14} />}>
                    {t.newPost}
                  </Button>
                }
              />
            )}

            {displayPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentFarmer={farmer}
                language={language}
                t={t}
                isCommentsOpen={expandedCommentsPostId === post.id}
                isSpeaking={speakingPostId === post.id}
                isDeleting={deletingPostId === post.id}
                isRequestingAdvisory={requestingAdvisoryPostId === post.id}
                isSubmittingComment={submittingCommentPostId === post.id}
                deletingCommentId={deletingCommentId}
                onToggleComments={() =>
                  setExpandedCommentsPostId(expandedCommentsPostId === post.id ? null : post.id)
                }
                onLike={() => void handleLike(post.id)}
                onDeletePost={() => void handleDeletePost(post.id)}
                onRequestAdvisory={() => void handleRequestAiAdvisory(post.id)}
                onListen={() => void handleListenPost(post)}
                onAddComment={(text) => handleAddComment(post.id, text)}
                onDeleteComment={(commentId) => void handleDeleteComment(post.id, commentId)}
              />
            ))}
          </div>
        </div>

        <aside className="community-side-col">
          <div className="community-sidebar-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <GraduationCap size={16} />
              <span>{bi('कृषि विज्ञान केंद्र (KVK) मार्गदर्शन', 'KVK Agronomist Desk')}</span>
            </h3>
            <p style={{ fontSize: '12.5px', color: '#475569', lineHeight: '1.5', margin: 0 }}>
              {bi(
                'हमारे प्रमाणित वैज्ञानिक और कृषि अधिकारी आपकी फसलों के कीट, रोग व पोषण सम्बन्धी सवालों की जांच करते हैं।',
                'Certified ICAR scientists and district agronomists review crop queries to provide verified, localized solutions.'
              )}
            </p>
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#065f46', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <CheckCircle size={13} />
                <span>{bi('सत्यापित समाधान की पहचान', 'Verified Solution Tag')}</span>
              </div>
              <div style={{ fontSize: '11.5px', color: '#047857', marginTop: '2px' }}>
                {bi(
                  "वैज्ञानिक जवाबों पर हरा 'ICAR / KVK Verified' टैग लगा होता है।",
                  'Look for green verified badges on expert-reviewed responses.'
                )}
              </div>
            </div>
          </div>

          <div
            className="community-sidebar-card"
            style={{ background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)', borderColor: '#a7f3d0' }}
          >
            <h3 style={{ color: '#065f46', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <PhoneCall size={16} />
              <span>{bi('किसान कॉल सेंटर (निःशुल्क)', 'Govt Kisan Call Center')}</span>
            </h3>
            <p style={{ fontSize: '12.5px', color: '#047857', lineHeight: '1.4', margin: 0 }}>
              {bi(
                'सीधे कृषि वैज्ञानिकों से अपनी स्थानीय बोली में निःशुल्क सलाह प्राप्त करें।',
                'Speak directly with government agricultural scientists in your mother tongue.'
              )}
            </p>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#ffffff',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #d1fae5',
              }}
            >
              <div>
                <strong style={{ fontSize: '15px', color: '#065f46' }}>1800-180-1551</strong>
                <small style={{ display: 'block', fontSize: '10.5px', color: '#64748b' }}>
                  {bi('सुबह 6:00 से रात 10:00 तक', '6:00 AM – 10:00 PM (Daily)')}
                </small>
              </div>
              <a
                href="tel:18001801551"
                style={{
                  background: '#059669',
                  color: '#ffffff',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>{bi('कॉल करें', 'Call Now')}</span>
                <ArrowRight size={13} />
              </a>
            </div>
          </div>

          <div className="community-sidebar-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={16} />
              <span>{bi('चौपाल आचार संहिता', 'Choupal Guidelines')}</span>
            </h3>
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#64748b', lineHeight: '1.6' }}>
              {guidelines.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
