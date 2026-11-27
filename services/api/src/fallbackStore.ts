import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import type {
  Farm as LocalFarm,
  Field as LocalField,
  Crop as LocalCrop,
  SoilTest as LocalSoilTest,
  CommunityPost as LocalCommunityPost,
  CommunityComment as LocalCommunityComment,
  UserProfile,
} from '@farm-ai/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.resolve(__dirname, '../../../data/local_farm_db.json');

export type {
  LocalFarm,
  LocalField,
  LocalCrop,
  LocalSoilTest,
  LocalCommunityPost,
  LocalCommunityComment,
};

export interface LocalUser extends UserProfile {
  pinHash: string;
}

interface LocalDatabase {
  users: LocalUser[];
  farms: LocalFarm[];
  fields: LocalField[];
  crops: LocalCrop[];
  soil: LocalSoilTest[];
  communityPosts: LocalCommunityPost[];
}

function getInitialCommunityPosts(): LocalCommunityPost[] {
  const now = Date.now();
  return [
    {
      id: 'post-seed-1',
      authorId: 'farmer-ramesh-up',
      authorName: 'रामेश सिंह (Ramesh Singh)',
      authorVillage: 'कल्याणपुर (Kalyanpur)',
      authorState: 'उत्तर प्रदेश (UP)',
      authorAvatar: '👨‍🌾',
      category: 'pest',
      crop: 'Wheat',
      title: 'गेहूं में पीला रतुआ (Yellow Rust) के शुरुआती लक्षण दिखे हैं, क्या करें?',
      content: 'खेत के निचले हिस्से में पत्तियों पर पीले पाउडर जैसी धारियां दिख रही हैं। तापमान 18-20°C है। क्या प्रोपिकोनाज़ोल 25% EC (टिल्ट) का 1 मिली/लीटर की दर से छिड़काव अभी करना चाहिए?',
      createdAt: new Date(now - 3 * 3600 * 1000).toISOString(),
      likes: 8,
      likedBy: ['farmer-mw13mnjx', 'farmer-mw1yw1t1'],
      comments: [],
      isVerified: false,
      language: 'hi',
    },
    {
      id: 'post-seed-2',
      authorId: 'farmer-sunil-hr',
      authorName: 'सुनील कुमार (Sunil Kumar)',
      authorVillage: 'हसनपुर (Hasanpur)',
      authorState: 'हरियाणा (Haryana)',
      authorAvatar: '🚜',
      category: 'irrigation',
      crop: 'Wheat',
      title: 'गेहूं की पहली सिंचाई (CRI Stage) पर यूरिया की सही मात्रा क्या रखें?',
      content: 'बुवाई के 22 दिन पूरे हो चुके हैं और ताज जड़ निकलने (Crown Root Initiation) की अवस्था है। पहली सिंचाई के बाद प्रति एकड़ कितना यूरिया और 21% जिंक सल्फेट देना सबसे उपयुक्त रहेगा?',
      createdAt: new Date(now - 7 * 3600 * 1000).toISOString(),
      likes: 12,
      likedBy: ['farmer-mw1yvn3b'],
      comments: [],
      isVerified: false,
      language: 'hi',
    },
    {
      id: 'post-seed-3',
      authorId: 'farmer-balwant-mp',
      authorName: 'बलवंत पटेल (Balwant Patel)',
      authorVillage: 'सीहोर (Sehore)',
      authorState: 'मध्य प्रदेश (MP)',
      authorAvatar: '🌾',
      category: 'mandi',
      crop: 'Mustard',
      title: 'सरसों के नए न्यूनतम समर्थन मूल्य (MSP ₹5,950/क्विंटल) पर सरकारी खरीद कब से?',
      content: 'स्थानीय मंडी में व्यापारी ₹5,300-₹5,400 का भाव लगा रहे हैं जबकि केंद्र सरकार का घोषित MSP ₹5,950 प्रति क्विंटल है। क्या नैफेड (NAFED) या ई-उपार्जन पोर्टल पर स्लॉट बुकिंग शुरू हो गई है?',
      createdAt: new Date(now - 22 * 3600 * 1000).toISOString(),
      likes: 15,
      likedBy: [],
      comments: [],
      isVerified: false,
      language: 'hi',
    },
    {
      id: 'post-seed-4',
      authorId: 'expert-kvk-meerut',
      authorName: 'डॉ. वी. के. त्यागी (KVK Agronomist)',
      authorVillage: 'कृषि विज्ञान केंद्र (KVK)',
      authorState: 'उत्तर प्रदेश (UP)',
      authorAvatar: '👨‍🔬',
      category: 'general',
      crop: 'Potato',
      title: 'आलू में पछेती झुलसा (Late Blight) से बचाव: ICAR-CPRI वैज्ञानिक परामर्श',
      content: 'वर्तमान में सुबह कोहरा और आर्द्रता 85% से अधिक होने के कारण फफूंद संक्रमण का खतरा अधिक है। किसान भाई रोग के लक्षण दिखने से पहले ही मैन्कोजेब 75% WP (2.5 ग्राम/लीटर पानी) का सुरक्षात्मक छिड़काव करें। तेज हवा में स्प्रे न करें।',
      createdAt: new Date(now - 36 * 3600 * 1000).toISOString(),
      likes: 24,
      likedBy: ['farmer-mw13mnjx', 'farmer-mw1yw1t1', 'farmer-sunil-hr'],
      comments: [],
      isVerified: true,
      language: 'hi',
    },
  ];
}

function loadDatabase(): LocalDatabase {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const data = JSON.parse(raw);
      const communityPosts: LocalCommunityPost[] =
        Array.isArray(data.communityPosts) && data.communityPosts.length > 0
          ? data.communityPosts.map((p: any) => ({
              ...p,
              likedBy: Array.isArray(p.likedBy) ? p.likedBy : [],
              // Reset all comments to empty array on load to purge legacy demo comments
              comments: [],
            }))
          : getInitialCommunityPosts();

      return {
        users: Array.isArray(data.users) ? data.users : [],
        farms: Array.isArray(data.farms) ? data.farms : [],
        fields: Array.isArray(data.fields) ? data.fields : [],
        crops: Array.isArray(data.crops) ? data.crops : [],
        soil: Array.isArray(data.soil) ? data.soil : [],
        communityPosts,
      };
    }
  } catch (err) {
    console.warn('[FallbackStore] Failed to read local_farm_db.json, reinitializing:', err);
  }

  const initialDb: LocalDatabase = {
    users: [],
    farms: [],
    fields: [],
    crops: [],
    soil: [],
    communityPosts: getInitialCommunityPosts(),
  };

  try {
    atomicWriteJsonFile(DB_PATH, initialDb);
  } catch (err) {
    console.warn('[FallbackStore] Failed to write initial local_farm_db.json:', err);
  }

  return initialDb;
}

function atomicWriteJsonFile(targetPath: string, data: unknown): void {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const payload = JSON.stringify(data, null, 2);
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, 'utf-8');
    fs.renameSync(tmpPath, targetPath);
  } finally {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore temp file cleanup error
      }
    }
  }
}

let dbCache: LocalDatabase = loadDatabase();
let isSavingDatabase = false;
let hasPendingDatabaseSave = false;
let databaseSaveGeneration = 0;

function saveDatabase(): void {
  databaseSaveGeneration += 1;
  if (isSavingDatabase) {
    hasPendingDatabaseSave = true;
    return;
  }

  isSavingDatabase = true;
  try {
    do {
      hasPendingDatabaseSave = false;
      const targetGen = databaseSaveGeneration;
      atomicWriteJsonFile(DB_PATH, dbCache);
      if (databaseSaveGeneration !== targetGen) {
        hasPendingDatabaseSave = true;
      }
    } while (hasPendingDatabaseSave);
  } catch (err) {
    console.error('[FallbackStore] Save failed:', err);
  } finally {
    isSavingDatabase = false;
  }
}

export const fallbackStore = {
  users: {
    findByPhone(phone: string): LocalUser | undefined {
      const clean = phone.replace(/\D/g, '');
      if (!clean) return undefined;
      return dbCache.users.find((u) => u.phone === clean);
    },

    findById(id: string): LocalUser | undefined {
      return dbCache.users.find((u) => u.id === id);
    },

    create(data: { phone: string; pinHash: string; [key: string]: any }): LocalUser {
      const now = new Date().toISOString();
      const cleanPhone = data.phone.replace(/\D/g, '');
      const user: LocalUser = {
        id: data.id || ('farmer-' + crypto.randomUUID()),
        phone: cleanPhone,
        pinHash: data.pinHash,
        name: data.name || '',
        village: data.village || '',
        district: data.district || '',
        state: data.state || '',
        landAreaAcres: data.landAreaAcres ? Number(data.landAreaAcres) : 0,
        primaryCrop: data.primaryCrop || '',
        soilType: data.soilType || 'Alluvial Soil',
        irrigationSource: data.irrigationSource || 'Tube Well / Borewell',
        preferredLanguage: data.preferredLanguage || 'en',
        avatarIcon: data.avatarIcon || 'farmer',
        createdAt: now,
        updatedAt: now,
      };
      const existingIdx = dbCache.users.findIndex(
        (u) => (data.id && u.id === data.id) || (cleanPhone.length > 0 && u.phone === cleanPhone),
      );
      if (existingIdx >= 0) {
        dbCache.users[existingIdx] = user;
      } else {
        dbCache.users.push(user);
      }
      saveDatabase();
      return user;
    },

    update(id: string, updates: Partial<LocalUser>): LocalUser | undefined {
      const user = dbCache.users.find((u) => u.id === id || u.phone === id);
      if (!user) return undefined;
      // Strip immutable/sensitive security fields to prevent account takeover and privilege escalation
      const { id: _ignoreId, phone: _ignorePhone, pinHash: _ignorePin, ...safeUpdates } = updates as any;
      Object.assign(user, safeUpdates, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return user;
    },
  },

  farms: {
    list(ownerId?: string): LocalFarm[] {
      if (ownerId && ownerId !== 'all') {
        return dbCache.farms.filter((f) => f.ownerId === ownerId);
      }
      return [...dbCache.farms];
    },

    get(id: string, ownerId?: string): LocalFarm | undefined {
      const farm = dbCache.farms.find((f) => f.id === id);
      if (!farm) return undefined;
      if (ownerId && farm.ownerId !== ownerId) return undefined;
      return farm;
    },

    create(data: Omit<LocalFarm, 'id' | 'createdAt' | 'updatedAt'>): LocalFarm {
      const now = new Date().toISOString();
      const newFarm: LocalFarm = {
        ...data,
        id: crypto.randomUUID(),
        country: data.country || 'India',
        createdAt: now,
        updatedAt: now,
      };
      dbCache.farms.unshift(newFarm);
      saveDatabase();
      return newFarm;
    },

    saveLocal(farm: LocalFarm): void {
      const idx = dbCache.farms.findIndex((f) => f.id === farm.id);
      if (idx >= 0) {
        dbCache.farms[idx] = farm;
      } else {
        dbCache.farms.unshift(farm);
      }
      saveDatabase();
    },

    remove(id: string, ownerId?: string): boolean {
      const farm = dbCache.farms.find((f) => f.id === id);
      if (!farm) return false;
      if (ownerId && farm.ownerId !== ownerId) return false;
      const prevLen = dbCache.farms.length;
      dbCache.farms = dbCache.farms.filter((f) => f.id !== id);
      // Cascade delete fields, crops
      const removedFieldIds = new Set(
        dbCache.fields.filter((fld) => fld.farmId === id).map((fld) => fld.id)
      );
      dbCache.fields = dbCache.fields.filter((fld) => fld.farmId !== id);
      dbCache.crops = dbCache.crops.filter(
        (c) => c.farmId !== id && (!c.fieldId || !removedFieldIds.has(c.fieldId))
      );
      dbCache.soil = dbCache.soil.filter(
        (s) => s.farmId !== id && (!s.fieldId || !removedFieldIds.has(s.fieldId))
      );
      saveDatabase();
      return dbCache.farms.length < prevLen;
    },
  },

  fields: {
    list(farmId?: string, ownerId?: string): LocalField[] {
      let fields = dbCache.fields;
      if (farmId) {
        fields = fields.filter((f) => f.farmId === farmId);
      }
      if (ownerId) {
        const ownedFarmIds = new Set(dbCache.farms.filter((farm) => farm.ownerId === ownerId).map((farm) => farm.id));
        fields = fields.filter((f) => ownedFarmIds.has(f.farmId));
      }
      return [...fields];
    },

    get(id: string, ownerId?: string): LocalField | undefined {
      const field = dbCache.fields.find((f) => f.id === id);
      if (!field) return undefined;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === field.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return undefined;
      }
      return field;
    },

    create(data: Omit<LocalField, 'id' | 'createdAt' | 'updatedAt'>): LocalField {
      const now = new Date().toISOString();
      const newField: LocalField = {
        ...data,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      dbCache.fields.push(newField);
      saveDatabase();
      return newField;
    },

    saveLocal(field: LocalField): void {
      const idx = dbCache.fields.findIndex((f) => f.id === field.id);
      if (idx >= 0) {
        dbCache.fields[idx] = field;
      } else {
        dbCache.fields.push(field);
      }
      saveDatabase();
    },

    update(id: string, patch: Partial<LocalField>, ownerId?: string): LocalField | undefined {
      const field = dbCache.fields.find((f) => f.id === id);
      if (!field) return undefined;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === field.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return undefined;
      }
      Object.assign(field, patch, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return field;
    },

    remove(id: string, ownerId?: string): boolean {
      const field = dbCache.fields.find((f) => f.id === id);
      if (!field) return false;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === field.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return false;
      }
      const prevLen = dbCache.fields.length;
      dbCache.fields = dbCache.fields.filter((f) => f.id !== id);
      dbCache.crops = dbCache.crops.filter((c) => c.fieldId !== id);
      dbCache.soil = dbCache.soil.filter((s) => s.fieldId !== id);
      saveDatabase();
      return dbCache.fields.length < prevLen;
    },
  },

  crops: {
    list(fieldId?: string, farmId?: string, ownerId?: string): LocalCrop[] {
      let result = dbCache.crops;
      if (fieldId) {
        result = result.filter((c) => c.fieldId === fieldId);
      }
      if (farmId) {
        result = result.filter((c) => c.farmId === farmId);
      }
      if (ownerId) {
        const ownedFarmIds = new Set(dbCache.farms.filter((farm) => farm.ownerId === ownerId).map((farm) => farm.id));
        result = result.filter((c) => c.farmId && ownedFarmIds.has(c.farmId));
      }
      return [...result];
    },

    get(id: string, ownerId?: string): LocalCrop | undefined {
      const crop = dbCache.crops.find((c) => c.id === id);
      if (!crop) return undefined;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === crop.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return undefined;
      }
      return crop;
    },

    create(data: Omit<LocalCrop, 'id' | 'createdAt' | 'updatedAt'>): LocalCrop {
      const now = new Date().toISOString();
      // Derive fieldName and farmId if missing
      const field = dbCache.fields.find((f) => f.id === data.fieldId);
      const newCrop: LocalCrop = {
        ...data,
        farmId: data.farmId || field?.farmId,
        fieldName: data.fieldName || field?.name || 'Main Field',
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      dbCache.crops.unshift(newCrop);
      saveDatabase();
      return newCrop;
    },

    saveLocal(crop: LocalCrop): void {
      const idx = dbCache.crops.findIndex((c) => c.id === crop.id);
      if (idx >= 0) {
        dbCache.crops[idx] = crop;
      } else {
        dbCache.crops.unshift(crop);
      }
      saveDatabase();
    },

    update(id: string, updates: Partial<LocalCrop>, ownerId?: string): LocalCrop | undefined {
      const crop = dbCache.crops.find((c) => c.id === id);
      if (!crop) return undefined;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === crop.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return undefined;
      }
      Object.assign(crop, updates, { updatedAt: new Date().toISOString() });
      saveDatabase();
      return crop;
    },

    remove(id: string, ownerId?: string): boolean {
      const crop = dbCache.crops.find((c) => c.id === id);
      if (!crop) return false;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === crop.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return false;
      }
      const prevLen = dbCache.crops.length;
      dbCache.crops = dbCache.crops.filter((c) => c.id !== id);
      saveDatabase();
      return dbCache.crops.length < prevLen;
    },
  },

  soil: {
    list(fieldId?: string, farmId?: string, ownerId?: string): LocalSoilTest[] {
      let result = dbCache.soil;
      if (fieldId) {
        result = result.filter((s) => s.fieldId === fieldId);
      }
      if (farmId) {
        result = result.filter((s) => s.farmId === farmId);
      }
      if (ownerId) {
        const ownedFarmIds = new Set(dbCache.farms.filter((farm) => farm.ownerId === ownerId).map((farm) => farm.id));
        result = result.filter((s) => s.farmId && ownedFarmIds.has(s.farmId));
      }
      return [...result];
    },

    get(id: string, ownerId?: string): LocalSoilTest | undefined {
      const soil = dbCache.soil.find((s) => s.id === id);
      if (!soil) return undefined;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === soil.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return undefined;
      }
      return soil;
    },

    create(data: Omit<LocalSoilTest, 'id' | 'createdAt'>): LocalSoilTest {
      const now = new Date().toISOString();
      const newTest: LocalSoilTest = {
        ...data,
        id: crypto.randomUUID(),
        createdAt: now,
      };
      dbCache.soil.unshift(newTest);
      saveDatabase();
      return newTest;
    },

    remove(id: string, ownerId?: string): boolean {
      const soil = dbCache.soil.find((s) => s.id === id);
      if (!soil) return false;
      if (ownerId) {
        const parentFarm = dbCache.farms.find((farm) => farm.id === soil.farmId);
        if (!parentFarm || parentFarm.ownerId !== ownerId) return false;
      }
      const prevLen = dbCache.soil.length;
      dbCache.soil = dbCache.soil.filter((s) => s.id !== id);
      saveDatabase();
      return dbCache.soil.length < prevLen;
    },
  },

  community: {
    list(category?: string, search?: string, tab?: string): LocalCommunityPost[] {
      let posts = [...dbCache.communityPosts];

      if (category && category !== 'all') {
        posts = posts.filter((p) => p.category === category);
      }

      if (tab === 'experts') {
        posts = posts.filter((p) => p.isVerified || p.comments.some((c) => c.isAgronomist));
      }

      if (search && search.trim()) {
        const query = search.trim().toLowerCase();
        posts = posts.filter(
          (p) =>
            p.title.toLowerCase().includes(query) ||
            p.content.toLowerCase().includes(query) ||
            p.authorName.toLowerCase().includes(query) ||
            (p.crop && p.crop.toLowerCase().includes(query)) ||
            (p.authorVillage && p.authorVillage.toLowerCase().includes(query))
        );
      }

      return posts.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    },

    get(id: string): LocalCommunityPost | undefined {
      return dbCache.communityPosts.find((p) => p.id === id);
    },

    create(data: {
      authorId: string;
      authorName: string;
      authorVillage?: string;
      authorState?: string;
      authorAvatar?: string;
      category: 'pest' | 'mandi' | 'irrigation' | 'general';
      title: string;
      content: string;
      crop?: string;
      imageUrl?: string;
      language?: string;
    }): LocalCommunityPost {
      const now = new Date().toISOString();
      const newPost: LocalCommunityPost = {
        id: 'post-' + crypto.randomUUID(),
        authorId: data.authorId,
        authorName: data.authorName,
        authorVillage: data.authorVillage || '',
        authorState: data.authorState || '',
        authorAvatar: data.authorAvatar || '👨‍🌾',
        category: data.category,
        title: data.title.trim(),
        content: data.content.trim(),
        crop: data.crop || '',
        imageUrl: data.imageUrl,
        createdAt: now,
        likes: 1,
        likedBy: [data.authorId],
        comments: [],
        isVerified: false,
        language: data.language || 'hi',
      };
      dbCache.communityPosts.unshift(newPost);
      saveDatabase();
      return newPost;
    },

    delete(id: string, authorId?: string): boolean {
      const idx = dbCache.communityPosts.findIndex((p) => p.id === id);
      if (idx === -1) return false;
      const post = dbCache.communityPosts[idx];
      // Strictly enforce author authorization (eliminate unauthenticated admin spoofing)
      if (!authorId || post.authorId !== authorId) {
        return false;
      }
      dbCache.communityPosts.splice(idx, 1);
      saveDatabase();
      return true;
    },

    addComment(
      postId: string,
      data: {
        authorId: string;
        authorName: string;
        authorAvatar?: string;
        content: string;
        isAgronomist?: boolean;
      }
    ): LocalCommunityComment | null {
      const post = dbCache.communityPosts.find((p) => p.id === postId);
      if (!post) return null;
      const now = new Date().toISOString();
      const comment: LocalCommunityComment = {
        id: 'cmt-' + crypto.randomUUID(),
        postId,
        authorId: data.authorId,
        authorName: data.authorName,
        authorAvatar: data.authorAvatar || (data.isAgronomist ? '👨‍🔬' : '👨‍🌾'),
        content: data.content.trim(),
        createdAt: now,
        isAgronomist: data.isAgronomist || false,
      };
      post.comments.push(comment);
      saveDatabase();
      return comment;
    },

    deleteComment(postId: string, commentId: string, authorId?: string): boolean {
      const post = dbCache.communityPosts.find((p) => p.id === postId);
      if (!post) return false;
      const idx = post.comments.findIndex((c) => c.id === commentId);
      if (idx === -1) return false;
      const comment = post.comments[idx];
      // Strictly enforce comment author or post author authorization
      if (!authorId || (comment.authorId !== authorId && post.authorId !== authorId)) {
        return false;
      }
      post.comments.splice(idx, 1);
      saveDatabase();
      return true;
    },

    toggleLike(postId: string, farmerId: string): { likes: number; isLiked: boolean } | null {
      const post = dbCache.communityPosts.find((p) => p.id === postId);
      if (!post) return null;
      if (!Array.isArray(post.likedBy)) {
        post.likedBy = [];
      }
      const existingIdx = post.likedBy.indexOf(farmerId);
      let isLiked = false;
      if (existingIdx >= 0) {
        post.likedBy.splice(existingIdx, 1);
        isLiked = false;
      } else {
        post.likedBy.push(farmerId);
        isLiked = true;
      }
      post.likes = post.likedBy.length;
      saveDatabase();
      return { likes: post.likes, isLiked };
    },

    clearAllComments(): void {
      dbCache.communityPosts.forEach((post) => {
        post.comments = [];
      });
      saveDatabase();
    },
  },
};
