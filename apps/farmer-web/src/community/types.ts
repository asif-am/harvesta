import type { LanguageCode } from '../i18n';

export type PostCategory = 'all' | 'pest' | 'mandi' | 'irrigation' | 'general';

export interface CommunityComment {
  id: string;
  postId?: string;
  authorId?: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
  timestamp?: string;
  isAgronomist?: boolean;
}

export interface CommunityPost {
  id: string;
  authorId?: string;
  authorName: string;
  authorVillage?: string;
  authorState?: string;
  authorAvatar?: string;
  category: 'pest' | 'mandi' | 'irrigation' | 'general';
  title: string;
  content: string;
  crop?: string;
  imageUrl?: string;
  createdAt: string;
  timestamp?: string;
  likes: number;
  likedBy?: string[];
  isLiked?: boolean;
  comments: CommunityComment[];
  isVerified?: boolean;
  language?: LanguageCode | string;
}
