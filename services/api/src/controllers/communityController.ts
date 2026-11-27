import type { Request, Response } from 'express';
import { createPostSchema, createCommentSchema } from '@farm-ai/validation';
import { fallbackStore, type LocalCommunityPost } from '../fallbackStore.js';
import { runAssistantPipeline } from '../ai/index.js';
import { ExpressError } from '../utils/ExpressError.js';

function extractParam(val: string | string[] | undefined): string {
  return Array.isArray(val) ? val[0] || '' : val || '';
}

function enrichPost(p: LocalCommunityPost, currentUserId: string) {
  return {
    ...p,
    isLiked: Boolean(currentUserId && Array.isArray(p.likedBy) && p.likedBy.includes(currentUserId)),
    likes: Array.isArray(p.likedBy) ? p.likedBy.length : p.likes || 0,
  };
}

function buildFallbackAdvisory(post: LocalCommunityPost): string {
  const isEn = post.language === 'en';
  const advisories: Record<string, { en: string; hi: string }> = {
    pest: {
      en: 'ICAR Advisory: Inspect foliar undersides. For fungal rusts or blights, spray Propiconazole 25% EC @ 1ml/L or Mancozeb 75% WP @ 2g/L with statutory PPE. Avoid spraying during high winds.',
      hi: 'ICAR वैज्ञानिक सलाह: पत्तियों की निचली सतह की जांच करें। फफूंद जनित रोगों (रतुआ/झुलसा) के नियंत्रण हेतु प्रोपिकोनाज़ोल 25% EC (1 मिली/लीटर) अथवा मैन्कोजेब 75% WP (2 ग्राम/लीटर पानी) का सुरक्षात्मक छिड़काव करें। तेज हवा में स्प्रे न करें।',
    },
    irrigation: {
      en: 'ICAR Advisory: First irrigation at CRI stage (21-25 days) is critical. Apply 45 kg Urea per acre in split dose followed by light irrigation to ensure optimal tillering.',
      hi: 'ICAR वैज्ञानिक सलाह: गेहूं की पहली सिंचाई ताज जड़ (CRI) अवस्था (बुवाई के 21-25 दिन) पर अति आवश्यक है। सिंचाई के पश्चात प्रति एकड़ 45 किग्रा यूरिया की टॉप-ड्रेसिंग करें।',
    },
    mandi: {
      en: 'Govt Benchmark Advisory: Check official NAFED/FCI procurement portals and register via e-Upārjan. Avoid distress sale below declared MSP.',
      hi: 'सरकारी खरीद सलाह: किसान भाई न्यूनतम समर्थन मूल्य (MSP) से कम भाव पर संकटग्रस्त बिक्री (Distress Sale) से बचें। ई-उपार्जन व नैफेड केंद्रों पर स्लॉट बुक कर सीधे सरकारी दर पर उपज बेचें।',
    },
  };
  const match = advisories[post.category] ?? {
    en: 'KVK Agronomist Advisory: Soil testing and balanced NPK stoichiometry according to ICAR package of practices is recommended for optimal yield.',
    hi: 'KVK वैज्ञानिक परामर्श: संतुलित पोषण प्रबंधन हेतु मृदा स्वास्थ्य कार्ड (Soil Health Card) के अनुसार ही उर्वरकों का प्रयोग करें। स्थानीय कृषि विज्ञान केंद्र से सतत संपर्क में रहें।',
  };
  return isEn ? match.en : match.hi;
}

function resolveActorId(req: Request, fallbackCandidate?: string): string {
  if (req.auth?.userId) return req.auth.userId;
  if (process.env.AUTH_REQUIRED === 'true' || process.env.NODE_ENV === 'production') {
    throw new ExpressError(401, 'Authentication required for community actions', 'UNAUTHORIZED');
  }
  return fallbackCandidate || '';
}

export const communityController = {
  list(req: Request, res: Response) {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
    const currentUserId = req.auth?.userId || (req.query.farmerId as string) || '';

    const posts = fallbackStore.community.list(category, search, tab).map((p) => enrichPost(p, currentUserId));
    res.json({ ok: true, count: posts.length, posts });
  },

  getById(req: Request, res: Response) {
    const post = fallbackStore.community.get(extractParam(req.params.id));
    if (!post) throw new ExpressError(404, 'Post not found', 'NOT_FOUND');

    const currentUserId = req.auth?.userId || (req.query.farmerId as string) || '';
    res.json({ ok: true, post: enrichPost(post, currentUserId) });
  },

  create(req: Request, res: Response) {
    const data = createPostSchema.parse(req.body);
    const authId = resolveActorId(req, (req.body.authorId as string) || `farmer-${Math.random().toString(36).substring(2, 9)}`);
    const authProfile = authId ? fallbackStore.users.findById(authId) : undefined;

    const newPost = fallbackStore.community.create({
      authorId: authId,
      authorName: data.authorName || authProfile?.name || 'Kisan Bhai',
      authorVillage: data.authorVillage || authProfile?.village || '',
      authorState: data.authorState || authProfile?.state || '',
      authorAvatar: data.authorAvatar || authProfile?.avatarIcon || 'farmer',
      category: data.category as any,
      title: data.title,
      content: data.content,
      crop: data.crop,
      imageUrl: data.imageUrl,
      language: data.language || 'hi',
    });

    res.status(201).json({ ok: true, message: 'Post created successfully', post: { ...newPost, isLiked: true } });
  },

  remove(req: Request, res: Response) {
    const id = extractParam(req.params.id);
    const authorId = resolveActorId(req, (req.query.authorId as string) || (req.headers['x-farmer-id'] as string) || '');
    if (!fallbackStore.community.delete(id, authorId)) {
      throw new ExpressError(403, 'Unable to delete post. Either post does not exist or you are not authorized.', 'FORBIDDEN');
    }
    res.json({ ok: true, message: 'Post deleted successfully' });
  },

  addComment(req: Request, res: Response) {
    const id = extractParam(req.params.id);
    const post = fallbackStore.community.get(id);
    if (!post) throw new ExpressError(404, 'Post not found', 'NOT_FOUND');

    const data = createCommentSchema.parse(req.body);
    const authId = resolveActorId(req, (req.body.authorId as string) || `farmer-${Math.random().toString(36).substring(2, 9)}`);
    const authProfile = authId ? fallbackStore.users.findById(authId) : undefined;

    const comment = fallbackStore.community.addComment(id, {
      authorId: authId,
      authorName: data.authorName || authProfile?.name || 'Kisan Mitra',
      authorAvatar: data.authorAvatar || authProfile?.avatarIcon || (data.isAgronomist ? 'expert' : 'farmer'),
      content: data.content,
      isAgronomist: Boolean(data.isAgronomist),
    });
    if (!comment) throw new ExpressError(500, 'Failed to record comment', 'INTERNAL_ERROR');

    res.status(201).json({ ok: true, message: 'Comment added successfully', comment, commentsCount: post.comments.length });
  },

  removeComment(req: Request, res: Response) {
    const postId = extractParam(req.params.postId);
    const commentId = extractParam(req.params.commentId);
    const authorId = resolveActorId(req, (req.query.authorId as string) || (req.headers['x-farmer-id'] as string) || '');
    if (!fallbackStore.community.deleteComment(postId, commentId, authorId)) {
      throw new ExpressError(403, 'Unable to delete comment. Either not found or you are not authorized.', 'FORBIDDEN');
    }
    res.json({ ok: true, message: 'Comment deleted successfully' });
  },

  toggleLike(req: Request, res: Response) {
    const id = extractParam(req.params.id);
    const farmerId = resolveActorId(req, req.body.farmerId || (req.headers['x-farmer-id'] as string) || 'guest-farmer');
    const result = fallbackStore.community.toggleLike(id, farmerId);
    if (!result) throw new ExpressError(404, 'Post not found', 'NOT_FOUND');
    res.json({ ok: true, likes: result.likes, isLiked: result.isLiked });
  },

  async aiAdvisory(req: Request, res: Response) {
    const id = extractParam(req.params.id);
    const post = fallbackStore.community.get(id);
    if (!post) throw new ExpressError(404, 'Post not found', 'NOT_FOUND');

    const promptMessage = `फसल समस्या: ${post.title}. विवरण: ${post.content}. इस विषय पर ICAR/KVK प्रमाणित व्यावहारिक कृषि सलाह, रासायनिक (दवा व सटीक मात्रा) तथा जैविक उपचार 2-3 वाक्यों में प्रदान करें।`;
    let adviceText = '';
    try {
      const pipelineRes = await runAssistantPipeline({
        message: promptMessage,
        language: post.language === 'en' ? 'en' : 'hi',
        preferredModel: 'local',
      });
      adviceText = pipelineRes.answer?.trim() || '';
    } catch (pipelineErr) {
      console.warn('[Community AI Advisory] Pipeline execution failed, generating ICAR fallback:', pipelineErr);
    }

    if (!adviceText) adviceText = buildFallbackAdvisory(post);

    const comment = fallbackStore.community.addComment(id, {
      authorId: 'expert-kvk-ai',
      authorName: 'ICAR-KVK वैज्ञानिक (Agri-AI)',
      authorAvatar: 'expert',
      content: adviceText,
      isAgronomist: true,
    });
    post.isVerified = true;

    res.json({ ok: true, message: 'ICAR Agronomist advisory generated successfully', comment, post });
  },

  purgeComments(_req: Request, res: Response) {
    fallbackStore.community.clearAllComments();
    res.json({ ok: true, message: 'All community comments have been purged successfully.' });
  },
};
