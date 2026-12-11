import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const BASE_URL = 'https://prompttrending.online';

export const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Anonymous, random installation ID. It lets the backend personalise the feed
// without asking the user to create an account or sending personal details.
const INSTALLATION_ID_KEY = 'PROMPT_APP_INSTALLATION_ID_V1';
let installationIdPromise: Promise<string> | null = null;

const getInstallationId = (): Promise<string> => {
  if (!installationIdPromise) {
    installationIdPromise = AsyncStorage.getItem(INSTALLATION_ID_KEY).then(async storedId => {
      if (storedId) return storedId;
      const newId = `pp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
      await AsyncStorage.setItem(INSTALLATION_ID_KEY, newId);
      return newId;
    });
  }
  return installationIdPromise;
};

api.interceptors.request.use(async config => {
  const installationId = await getInstallationId();
  config.headers = config.headers || {};
  (config.headers as any)['X-Device-ID'] = installationId;
  return config;
});

export interface ApiPrompt {
  id: number;
  image_url: string;
  prompt_text: string;
  view_count: number;
  copy_count: number;
  favorite_count?: number;
  category_id: number;
  is_trending?: boolean;
  score?: number;
}

export interface ApiCategory {
  id: number;
  name: string;
}

export const fetchCategories = async (): Promise<ApiCategory[]> => {
  try {
    const response = await api.get('/api/categories');
    return response.data;
  } catch (error) {
    console.error('Error fetching categories:', error);
    return [];
  }
};

export const fetchPrompts = async (
  categoryId?: number,
  search?: string,
  isTrending?: boolean,
  page: number = 1,
  limit: number = 21,
  order: string = 'popular'
): Promise<ApiPrompt[]> => {
  try {
    const params: any = {
      page,
      limit,
      order,
    };
    if (categoryId) {
      params.category_id = categoryId;
    }
    if (search) {
      params.search = search;
    }
    if (typeof isTrending === 'boolean') {
      params.is_trending = isTrending;
    }
    const response = await api.get('/api/prompts', { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching prompts:', error);
    return [];
  }
};

export const fetchTrendingPrompts = async (
  categoryId?: number,
  page: number = 1,
  limit: number = 20,
  order: string = 'popular'
): Promise<ApiPrompt[]> => {
  try {
    const params: any = { page, limit, order };
    if (categoryId) {
      params.category_id = categoryId;
    }
    const response = await api.get('/api/prompts/trending', { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching trending prompts:', error);
    return [];
  }
};

export const incrementViewCount = async (id: number): Promise<void> => {
  try {
    await api.post(`/api/prompts/${id}/view`);
  } catch (error) {
    console.error('Error incrementing view count:', error);
  }
};

export const incrementCopyCount = async (id: number): Promise<void> => {
  try {
    await api.post(`/api/prompts/${id}/copy`);
  } catch (error) {
    console.error('Error incrementing copy count:', error);
  }
};

export const incrementFavoriteCount = async (id: number): Promise<void> => {
  try {
    await api.post(`/api/prompts/${id}/favorite`);
  } catch (error) {
    console.error('Error incrementing favorite count:', error);
  }
};
