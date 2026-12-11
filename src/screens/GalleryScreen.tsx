import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  Dimensions,
  Animated,
  ActivityIndicator,
  RefreshControl,
  Modal,
  ScrollView,
  Linking,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { mockPrompts, PromptItem } from '../data/mockPrompts';
import { useAppContext } from '../store/AppContext';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { colors } from '../theme/colors';
import { fetchCategories, fetchPrompts, ApiCategory } from '../utils/api';
import { logScreenView, logSelectCategory, logSearchPrompt } from '../utils/analytics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prefetchPromptImages } from '../utils/imagePrefetch';
import FastImage from 'react-native-fast-image';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 40) / 3;
const IMAGE_HEIGHT = CARD_WIDTH * 1.50;

const CATEGORIES = ['All', 'Art', 'Photography', 'Illustration', '3D Render', 'Anime'];

const buildCategoryList = (categories: ApiCategory[]) => [
  'All',
  'For You',
  'Trending',
  ...categories.map(category => category.name),
];

const mapCategory = (itemCat: string) => {
  if (itemCat === 'Cyberpunk') return 'Anime';
  if (itemCat === 'Sci-Fi') return '3D Render';
  if (itemCat === 'Fantasy') return 'Illustration';
  if (itemCat === 'Minimalist') return 'Art';
  if (itemCat === 'Steampunk') return 'Illustration';
  if (itemCat === 'Portrait') return 'Photography';
  return 'Art';
};

const getPromptDisplayMeta = (id: string, category: string) => {
  const metas: Record<string, { title: string; rating: string }> = {
    '1': { title: 'Cyberpunk City', rating: '4.8K' },
    '7': { title: 'Cozy Cabin', rating: '3.2K' },
    '8': { title: 'Astronaut', rating: '5.6K' },
    '2': { title: 'Fantasy Portrait', rating: '4.1K' },
    '9': { title: 'Night Drive', rating: '2.9K' },
    '10': { title: 'Floating Island', rating: '3.7K' },
    '11': { title: 'Cute Robot', rating: '2.3K' },
    '12': { title: 'Mountain Lake', rating: '3.1K' },
    '13': { title: 'Anime Girl', rating: '4.4K' },
    '14': { title: 'Ice Dragon', rating: '3.5K' },
    '15': { title: 'Steam Train', rating: '3.9K' },
    '16': { title: 'Pocket Watch', rating: '3.4K' },
    '6': { title: 'Cyber Geisha', rating: '4.2K' },
    '17': { title: 'Space Station', rating: '5.1K' },
    '18': { title: 'Botanical Leaf', rating: '2.8K' },
  };
  return metas[id] || { title: category + ' Item', rating: '3.0K' };
};

const AnimatedCard = React.memo(({ item, index, navigation, toggleFavorite, isFavorite, promptsList }: {
  item: PromptItem;
  index: number;
  navigation: any;
  toggleFavorite: any;
  isFavorite: any;
  promptsList: PromptItem[];
}) => {
  const scale = useRef(new Animated.Value(0.95)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 250,
        delay: Math.min(index * 20, 200),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 8,
        tension: 50,
        delay: Math.min(index * 20, 200),
        useNativeDriver: true,
      })
    ]).start();
  }, []);

  const meta = getPromptDisplayMeta(item.id, item.category);
  const fav = isFavorite(item.id);

  return (
    <Animated.View style={[styles.cardContainer, { opacity, transform: [{ scale }] }]}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => navigation.navigate('PromptDetail', { item, promptsList })}
        style={styles.cardInner}
      >
        <FastImage
          source={{
            uri: item.imageUrl,
            priority: FastImage.priority.normal,
            cache: FastImage.cacheControl.immutable,
          }}
          style={styles.image}
          resizeMode={FastImage.resizeMode.cover}
        />
        {/* Top-Right Badge: Fire for trending, Image icon for regular */}
        <View style={[styles.imageIconBadge, item.isTrending && { backgroundColor: 'rgba(255, 61, 0, 0.9)' }]}>
          <Icon name={item.isTrending ? 'fire' : 'image'} size={12} color="#FFF" />
        </View>

        {/* Info overlayed on bottom of image */}
        <View style={styles.cardInfoOverlay}>
          <View style={styles.cardFooter}>
            <View style={styles.ratingWrap}>
              <Icon name="content-copy" size={10} color="#A15DFB" />
              <Text style={styles.ratingText}>{item.copyCount || 0}</Text>
            </View>
            <TouchableOpacity
              onPress={() => toggleFavorite(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Icon
                name={fav ? 'bookmark' : 'bookmark-outline'}
                size={14}
                color={fav ? colors.primary : '#FFFFFF'}
              />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
});

export const GalleryScreen = () => {
  const navigation = useNavigation<any>();
  const {
    isFavorite,
    toggleFavorite,
    setDrawerOpen,
    preloadedPrompts,
    preloadedCategories,
    categoryAffinities,
  } = useAppContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Debounce search input by 300ms to avoid hammering API
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const [prompts, setPrompts] = useState<PromptItem[]>(
    preloadedPrompts.length > 0 ? preloadedPrompts : []
  );
  const [categories, setCategories] = useState<string[]>(
    preloadedCategories.length > 0
      ? buildCategoryList(preloadedCategories)
      : ['All', 'For You', 'Trending']
  );
  const [loading, setLoading] = useState(preloadedPrompts.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [dbCategories, setDbCategories] = useState<ApiCategory[]>(
    preloadedCategories.length > 0 ? preloadedCategories : []
  );
  const hasPersonalization = Object.keys(categoryAffinities).length > 0;

  const isInitialMount = useRef(true);

  useEffect(() => {
    logScreenView('GalleryScreen');
  }, []);

  useEffect(() => {
    if (selectedCategory) {
      logSelectCategory(selectedCategory);
    }
  }, [selectedCategory]);

  // If preloadedPrompts become available shortly after mount
  useEffect(() => {
    if (prompts.length === 0 && preloadedPrompts.length > 0 && selectedCategory === 'All' && !debouncedSearchQuery.trim()) {
      setPrompts(preloadedPrompts);
      if (preloadedCategories.length > 0) {
        setDbCategories(preloadedCategories);
        setCategories(buildCategoryList(preloadedCategories));
      }
      setLoading(false);
    }
  }, [preloadedPrompts, preloadedCategories]);

  // ── Pagination State (20 items per page) ──
  const PAGE_LIMIT = 20;
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Scroll to Top ref and state
  const flatListRef = useRef<FlatList>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);

  // Filter Modal & Sorting state
  const [filterVisible, setFilterVisible] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'latest' | 'oldest' | 'random'>('popular');
  const [tempCategory, setTempCategory] = useState(selectedCategory);
  const [tempSortBy, setTempSortBy] = useState<'popular' | 'latest' | 'oldest' | 'random'>('popular');

  const openFilterModal = () => {
    setTempCategory(selectedCategory);
    setTempSortBy(sortBy);
    setFilterVisible(true);
  };

  const applyFilter = () => {
    setSelectedCategory(tempCategory);
    setSortBy(tempSortBy);
    setFilterVisible(false);
  };

  const resetFilter = () => {
    setTempCategory('All');
    setTempSortBy('popular');
  };

  const shufflePrompts = () => {
    setSortBy('random');
    setPrompts((prevPrompts) => {
      const shuffled = [...prevPrompts];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    });
  };

  const loadData = async (pageNum = 1, isRefresh = false, searchStr = debouncedSearchQuery, orderStr = sortBy) => {
    if (pageNum === 1) {
      if (!isRefresh) setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      let catId: number | undefined = undefined;
      let isTrendingFilter: boolean | undefined = undefined;

      if (selectedCategory === 'Trending') {
        isTrendingFilter = true;
      } else if (selectedCategory !== 'All' && selectedCategory !== 'For You') {
        const found = dbCategories.find(c => c.name.toLowerCase() === selectedCategory.toLowerCase());
        if (found) catId = found.id;
      }

      // Personalised home sessions start from the newest server content, then
      // category affinity ranks that fresh set for the user.
      const personalizedHomeRequest = selectedCategory === 'All'
        && !searchStr.trim()
        && hasPersonalization;
      const requestOrder = personalizedHomeRequest ? 'latest' : orderStr;

      const [cats, pts] = await Promise.all([
        dbCategories.length === 0 ? fetchCategories() : Promise.resolve(dbCategories),
        fetchPrompts(catId, searchStr.trim() || undefined, isTrendingFilter, pageNum, PAGE_LIMIT, requestOrder)
      ]);

      if (dbCategories.length === 0 && cats && cats.length > 0) {
        setDbCategories(cats);
        setCategories(buildCategoryList(cats));
      }

      const currentCats = dbCategories.length > 0 ? dbCategories : cats;

      if (pts && pts.length > 0) {
        const mappedPrompts: PromptItem[] = pts.map(p => {
          const catObj = currentCats.find(c => c.id === p.category_id);
          return {
            id: String(p.id),
            imageUrl: p.image_url,
            promptText: p.prompt_text,
            category: catObj ? catObj.name : 'Other',
            viewCount: p.view_count || 0,
            copyCount: p.copy_count || 0,
            favoriteCount: p.favorite_count || 0,
            score: p.score || 0,
            isTrending: Boolean(p.is_trending)
          };
        });

        // Prefetch images for the freshly loaded prompts into native cache
        prefetchPromptImages(mappedPrompts, 12);

        if (pageNum === 1) {
          setPrompts(mappedPrompts);
          if (selectedCategory === 'All' && !searchStr.trim()) {
            AsyncStorage.setItem('CACHE_HOME_PROMPTS_V1', JSON.stringify(mappedPrompts)).catch(() => {});
          }
        } else {
          setPrompts(prev => {
            const existingIds = new Set(prev.map(item => item.id));
            const fresh = mappedPrompts.filter(item => !existingIds.has(item.id));
            return [...prev, ...fresh];
          });
        }

        setHasMore(pts.length === PAGE_LIMIT);
        setPage(pageNum);
      } else {
        if (pageNum === 1) {
          if (selectedCategory === 'All' && !searchStr.trim()) {
            const mappedMock = mockPrompts.map((p, idx) => ({
              ...p,
              viewCount: p.viewCount || 0,
              copyCount: p.copyCount || 0,
              isTrending: idx < 6
            }));
            setPrompts(mappedMock.slice(0, PAGE_LIMIT));
            setHasMore(mappedMock.length > PAGE_LIMIT);
          } else {
            setPrompts([]);
            setHasMore(false);
          }
        } else {
          setHasMore(false);
        }
      }
    } catch (e) {
      console.error('Error fetching dynamic prompts/categories:', e);
      if (pageNum === 1) {
        const mappedMock = mockPrompts.map((p, idx) => ({
          ...p,
          viewCount: p.viewCount || 0,
          copyCount: p.copyCount || 0,
          isTrending: idx < 6
        }));
        setPrompts(mappedMock.slice(0, PAGE_LIMIT));
      }
      setHasMore(false);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    // If it's initial mount and we already have preloaded data for 'All' without search query:
    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (preloadedPrompts.length > 0 && selectedCategory === 'All' && !debouncedSearchQuery.trim()) {
        // Data is already loaded from Onboarding! Do NOT reload again from network!
        return;
      }
    }

    setPage(1);
    setHasMore(true);
    loadData(1, false, debouncedSearchQuery, sortBy);
    // A favourite changes personalisation preferences, not the selected filter.
    // Do not refetch/reset the grid for that local UI action; the current list
    // remains stable and the updated preference is used on the next feed load.
  }, [selectedCategory, debouncedSearchQuery, sortBy]);

  const onRefresh = () => {
    setRefreshing(true);
    setPage(1);
    setHasMore(true);
    loadData(1, true);
  };

  const handleLoadMore = () => {
    if (!loading && !loadingMore && hasMore) {
      loadData(page + 1, false);
    }
  };

  const filteredPrompts = prompts.filter(item => {
    const matchesSearch =
      !debouncedSearchQuery.trim() ||
      item.promptText.toLowerCase().includes(debouncedSearchQuery.toLowerCase()) ||
      item.category.toLowerCase().includes(debouncedSearchQuery.toLowerCase());

    let matchesCategory = false;
    if (selectedCategory === 'All' || selectedCategory === 'For You') {
      matchesCategory = true;
    } else if (selectedCategory === 'Trending') {
      matchesCategory = Boolean(item.isTrending);
    } else {
      matchesCategory = item.category.toLowerCase() === selectedCategory.toLowerCase();
    }

    return matchesSearch && matchesCategory;
  });

  const topPreferredCategory = Object.entries(categoryAffinities)
    .sort(([, firstScore], [, secondScore]) => secondScore - firstScore)[0]?.[0];
  const shouldPersonalizeFeed = Boolean(topPreferredCategory)
    && !debouncedSearchQuery.trim()
    && (selectedCategory === 'All' || selectedCategory === 'For You');

  const sortedPrompts = shouldPersonalizeFeed
    ? [...filteredPrompts].sort((first, second) => {
      const firstAffinity = categoryAffinities[first.category.toLocaleLowerCase()] || 0;
      const secondAffinity = categoryAffinities[second.category.toLocaleLowerCase()] || 0;
      if (secondAffinity !== firstAffinity) return secondAffinity - firstAffinity;
      return (second.score || 0) - (first.score || 0);
    })
    : filteredPrompts;

  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      {/* ── Top Header ── */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => setDrawerOpen(true)}>
          <Icon name="menu" size={24} color="#FFF" />
        </TouchableOpacity>

        <View style={styles.titleWrapper}>
          <Text style={styles.headerTitleMain}>
            Pro Prompt <Text style={styles.headerTitlePurple}>Generator</Text>
          </Text>
        </View>

        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => Linking.openURL('https://wa.me/919407891048?text=Hi%2C%20I%20need%20help%20with%20Pro%20Prompt%20Generator.')}
          accessibilityLabel="WhatsApp support"
        >
          <Icon name="whatsapp" size={25} color="#25D366" />
        </TouchableOpacity>
      </View>

      {/* ── Search Bar & Filter ── */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBox}>
          <Icon name="magnify" size={20} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search prompts or categories..."
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Icon name="close-circle" size={18} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity style={styles.filterBtn} activeOpacity={0.8} onPress={openFilterModal}>
          <LinearGradient
            colors={colors.primaryGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.filterBtnGradient}
          >
            <Icon name="tune" size={20} color="#FFF" />
          </LinearGradient>
          {(selectedCategory !== 'All' || sortBy !== 'popular') && (
            <View style={styles.filterActiveDot} />
          )}
        </TouchableOpacity>
      </View>

      {/* ── Category Pills ── */}
      <View style={styles.pillRowWrapper}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={categories}
          keyExtractor={c => c}
          contentContainerStyle={styles.pillRow}
          renderItem={({ item }) => {
            const active = selectedCategory === item;
            const isTrendingItem = item === 'Trending';
            const label = isTrendingItem ? '🔥 Trending' : item;
            if (active) {
              return (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setSelectedCategory(item)}
                >
                  <LinearGradient
                    colors={isTrendingItem ? ['#FF6B00', '#FF3D00'] : colors.primaryGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.pillActiveGradient}
                  >
                    <Text style={styles.pillTextActive}>{label}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            }
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.pill, isTrendingItem && { borderColor: '#FF6B0055', backgroundColor: '#FF6B0015' }]}
                onPress={() => setSelectedCategory(item)}
              >
                <Text style={[styles.pillText, isTrendingItem && { color: '#FF8A00', fontWeight: '700' }]}>{label}</Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* ── 3-Column Grid ── */}
      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#8A2BE2" />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={sortedPrompts}
          keyExtractor={i => i.id}
          renderItem={({ item, index }) => (
            <AnimatedCard
              item={item}
              index={index}
              navigation={navigation}
              toggleFavorite={toggleFavorite}
              isFavorite={isFavorite}
              promptsList={sortedPrompts}
            />
          )}
          numColumns={3}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.gridContent, { flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={true}
          initialNumToRender={9}
          maxToRenderPerBatch={9}
          windowSize={5}
          onScroll={(event) => {
            const offsetY = event.nativeEvent.contentOffset.y;
            if (offsetY > 300) {
              setShowScrollToTop(true);
            } else {
              setShowScrollToTop(false);
            }
          }}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#8A2BE2"
              colors={['#8A2BE2']}
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={shouldPersonalizeFeed ? (
            <TouchableOpacity
              style={styles.personalizedFeedCard}
              activeOpacity={0.85}
              onPress={() => setSelectedCategory('For You')}
            >
              <View style={styles.personalizedFeedIcon}>
                <Icon name="crown" size={19} color="#FFD166" />
              </View>
              <View style={styles.personalizedFeedCopy}>
                <Text style={styles.personalizedFeedTitle}>Picked for you</Text>
                <Text style={styles.personalizedFeedSubtitle}>
                  Because you liked {topPreferredCategory}
                </Text>
              </View>
              <Icon name="chevron-right" size={22} color="#C8A8FF" />
            </TouchableOpacity>
          ) : null}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 18, alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#8A2BE2" />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Icon name="image-search-outline" size={48} color="#2A2A3F" />
              <Text style={styles.emptyText}>No prompts found</Text>
            </View>
          }
        />
      )}

      <TouchableOpacity
        style={styles.shuffleBtn}
        onPress={shufflePrompts}
        activeOpacity={0.8}
      >
        <LinearGradient
          colors={colors.primaryGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.shuffleGradient}
        >
          <Icon name="shuffle-variant" size={24} color="#FFF" />
        </LinearGradient>
      </TouchableOpacity>

      {showScrollToTop && (
        <TouchableOpacity
          style={styles.scrollToTopBtn}
          onPress={() => {
            flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={colors.primaryGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.scrollToTopGradient}
          >
            <Icon name="arrow-up" size={26} color="#FFF" />
          </LinearGradient>
        </TouchableOpacity>
      )}

      {/* ── Filter / Sort Modal ── */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={filterVisible}
        onRequestClose={() => setFilterVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>🎛️ Filter & Sort</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity onPress={resetFilter} style={styles.resetBtn} activeOpacity={0.7}>
                  <Text style={styles.resetBtnText}>Reset</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setFilterVisible(false)} style={styles.modalCloseBtn} activeOpacity={0.7}>
                  <Icon name="close" size={22} color="#FFF" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalBody}
              style={{ maxHeight: Dimensions.get('window').height * 0.70 }}
            >
              {/* Category Filter Section */}
              <Text style={styles.filterSectionLabel}>SELECT CATEGORY</Text>
              <View style={styles.categoryChipWrap}>
                {categories.map((cat) => {
                  const isSelected = tempCategory === cat;
                  const isTrending = cat === 'Trending';
                  const label = isTrending ? '🔥 Trending' : cat;

                  if (isSelected) {
                    return (
                      <TouchableOpacity
                        key={cat}
                        activeOpacity={0.8}
                        onPress={() => setTempCategory(cat)}
                        style={styles.categoryChipSelected}
                      >
                        <LinearGradient
                          colors={isTrending ? ['#FF6B00', '#FF3D00'] : colors.primaryGradient}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.categoryChipGradient}
                        >
                          <Text style={styles.categoryChipTextActive}>{label}</Text>
                          <Icon name="check" size={14} color="#FFF" style={{ marginLeft: 4 }} />
                        </LinearGradient>
                      </TouchableOpacity>
                    );
                  }

                  return (
                    <TouchableOpacity
                      key={cat}
                      activeOpacity={0.8}
                      style={[
                        styles.categoryChip,
                        isTrending && { borderColor: '#FF6B0055', backgroundColor: '#FF6B0015' },
                      ]}
                      onPress={() => setTempCategory(cat)}
                    >
                      <Text
                        style={[
                          styles.categoryChipText,
                          isTrending && { color: '#FF8A00', fontWeight: '700' },
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Sort Prompts Section */}
              <Text style={[styles.filterSectionLabel, { marginTop: 22 }]}>SORT PROMPTS BY</Text>

              <TouchableOpacity
                style={[styles.filterOption, tempSortBy === 'popular' && styles.filterOptionActive]}
                onPress={() => setTempSortBy('popular')}
              >
                <Icon name="fire" size={20} color={tempSortBy === 'popular' ? '#A15DFB' : '#94A3B8'} />
                <Text style={[styles.filterOptionLabel, tempSortBy === 'popular' && styles.filterOptionLabelActive]}>Most Popular</Text>
                {tempSortBy === 'popular' && <Icon name="check" size={20} color="#A15DFB" />}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterOption, tempSortBy === 'latest' && styles.filterOptionActive]}
                onPress={() => setTempSortBy('latest')}
              >
                <Icon name="clock-outline" size={20} color={tempSortBy === 'latest' ? '#A15DFB' : '#94A3B8'} />
                <Text style={[styles.filterOptionLabel, tempSortBy === 'latest' && styles.filterOptionLabelActive]}>Latest First</Text>
                {tempSortBy === 'latest' && <Icon name="check" size={20} color="#A15DFB" />}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterOption, tempSortBy === 'oldest' && styles.filterOptionActive]}
                onPress={() => setTempSortBy('oldest')}
              >
                <Icon name="history" size={20} color={tempSortBy === 'oldest' ? '#A15DFB' : '#94A3B8'} />
                <Text style={[styles.filterOptionLabel, tempSortBy === 'oldest' && styles.filterOptionLabelActive]}>Oldest First</Text>
                {tempSortBy === 'oldest' && <Icon name="check" size={20} color="#A15DFB" />}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterOption, tempSortBy === 'random' && styles.filterOptionActive]}
                onPress={() => setTempSortBy('random')}
              >
                <Icon name="shuffle" size={20} color={tempSortBy === 'random' ? '#A15DFB' : '#94A3B8'} />
                <Text style={[styles.filterOptionLabel, tempSortBy === 'random' && styles.filterOptionLabelActive]}>Random Shuffle</Text>
                {tempSortBy === 'random' && <Icon name="check" size={20} color="#A15DFB" />}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.applyBtn}
                onPress={applyFilter}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={colors.primaryGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.applyBtnGradient}
                >
                  <Text style={styles.applyBtnText}>Apply Filter</Text>
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 48,
    marginBottom: 8,
  },
  headerBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleWrapper: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitleMain: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  headerTitlePurple: {
    color: '#A15DFB',
  },

  // Search
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121222',
    borderColor: '#1F1F35',
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#FFFFFF',
    padding: 0,
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
  },
  filterBtnGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Pills
  pillRowWrapper: {
    height: 40,
    marginBottom: 8,
  },
  pillRow: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#121222',
    borderWidth: 1,
    borderColor: '#1F1F35',
  },
  pillActiveGradient: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
  },
  pillTextActive: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Grid
  gridContent: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 30 },
  personalizedFeedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(138, 43, 226, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(184, 126, 255, 0.36)',
  },
  personalizedFeedIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#8A2BE2',
  },
  personalizedFeedCopy: { flex: 1, marginLeft: 10 },
  personalizedFeedTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  personalizedFeedSubtitle: { color: '#D7C3FF', fontSize: 12, marginTop: 2 },
  row: { justifyContent: 'flex-start', gap: 8 },

  // Card
  cardContainer: {
    width: CARD_WIDTH,
    marginBottom: 12,
  },
  cardInner: {
    height: IMAGE_HEIGHT,
    backgroundColor: '#161626',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1F1F35',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
    backgroundColor: '#161626',
  },
  imageIconBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    borderRadius: 6,
    padding: 4,
    zIndex: 2,
  },

  // Card details
  cardInfoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    // backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    zIndex: 2,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ratingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingText: {
    color: '#FFB300',
    fontSize: 9,
    fontWeight: '700',
  },

  // Empty
  emptyBox: { alignItems: 'center', paddingVertical: 60, width: width - 32 },
  emptyText: { marginTop: 12, fontSize: 14, color: '#64748B', fontWeight: '600' },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 15, 0.9)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#121222',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: '#1F1F35',
    paddingBottom: 30,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#1F1F35',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1B1B32',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: {
    padding: 20,
  },
  filterSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1.2,
    marginBottom: 14,
  },
  filterOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B1B32',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#1F1F35',
  },
  filterOptionActive: {
    borderColor: '#A15DFB',
    backgroundColor: '#261C38',
  },
  filterOptionLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#94A3B8',
    marginLeft: 12,
  },
  filterOptionLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  applyBtn: {
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 20,
  },
  applyBtnGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  categoryChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#1B1B32',
    borderWidth: 1,
    borderColor: '#1F1F35',
  },
  categoryChipSelected: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  categoryChipGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
  },
  categoryChipTextActive: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginRight: 10,
  },
  resetBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  filterActiveDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF4D6D',
    borderWidth: 1.5,
    borderColor: '#09090F',
  },
  scrollToTopBtn: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    zIndex: 10,
  },
  scrollToTopGradient: {
    width: '100%',
    height: '100%',
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shuffleBtn: {
    position: 'absolute',
    bottom: 24,
    left: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    zIndex: 10,
  },
  shuffleGradient: {
    width: '100%',
    height: '100%',
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default GalleryScreen;
