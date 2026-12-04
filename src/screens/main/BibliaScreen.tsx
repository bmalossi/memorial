import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Platform,
  StatusBar,
  Animated,
  ActivityIndicator,
  Share,
  Alert,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme, ColorTokens, typography, spacing, radius, getThemedShadows } from '../../theme';
import {
  BIBLE_BOOKS,
  BibleChapterData,
  BibleBookInfo,
  BibleVersion,
  loadBibleChapter,
  findBook,
  getStoredBibleVersion,
  setStoredBibleVersion,
} from '../../lib/bibleData';
import { BookPickerModal, BibleBookSelector } from '../../components/bible/BookPickerModal';
import { VersionPickerModal } from '../../components/bible/VersionPickerModal';
import { recordChapterView } from '../../lib/chapterReadingService';
import { NovoRegistroSheet } from '../../components/memorial/NovoRegistroSheet';
import { MemorialEntry } from '../../lib/types';
import { saveUserMemorial } from '../../lib/memorialStore';
import { openAncora } from '../../lib/ancoraBridge';
import { attachAiConnectionsToMemorial } from '../../lib/aiConnectionService';
import { VisualShareModal, VisualShareData } from '../../components/memorial/VisualShareModal';
import { ConfirmModal } from '../../components/ui';
import { useReduceMotion } from '../../hooks';
import { logger } from '../../lib/logger';
import * as Haptics from 'expo-haptics';

interface Props {
  navigation?: any;
  route?: {
    params?: {
      book_slug?: string;
      chapter?: number;
      verse?: number;
      highlight_source?: 'conexao' | 'marco';
      connection_explanation?: string;
      marco_title?: string;
    };
  };
}

export function BibliaScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const s = useMemo(() => getBibliaStyles(colors, isDark), [colors, isDark]);

  // Referência do FlatList virtualizado
  const flatListRef = useRef<FlatList>(null);

  // Estado do Livro e Capítulo atual (null = abertura pela lista de livros)
  const [currentBookSlug, setCurrentBookSlug] = useState<string | null>(
    route?.params?.book_slug ?? null
  );
  const [currentChapter, setCurrentChapter] = useState<number | null>(
    route?.params?.book_slug ? (route?.params?.chapter ?? 1) : null
  );
  const [chapterData, setChapterData] = useState<BibleChapterData | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(route?.params?.book_slug));

  const isReading = currentBookSlug !== null && currentChapter !== null;

  // Seleção e Destaque de versículo
  const [selectedVerseNum, setSelectedVerseNum] = useState<number | null>(null);
  const [highlightSource, setHighlightSource] = useState<'conexao' | 'marco' | null>(null);
  const [connectionExplanation, setConnectionExplanation] = useState<string | null>(null);
  const [marcoTitle, setMarcoTitle] = useState<string | null>(null);
  const [isSpotlightActive, setIsSpotlightActive] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);

  // Versão da Bíblia (ACF, ARC, NVI)
  const [bibleVersion, setBibleVersion] = useState<BibleVersion>('acf');
  const [versionModalVisible, setVersionModalVisible] = useState(false);

  // Escala de tamanho de texto (15px, 17px, 20px)
  const [fontSizeLevel, setFontSizeLevel] = useState<15 | 17 | 20>(17);

  // Sheet de Novo Registro a partir do versículo
  const [registroSheetVisible, setRegistroSheetVisible] = useState(false);
  const [savingMarco, setSavingMarco] = useState(false);

  // Modal de Compartilhamento Visual Editorial
  const [visualShareData, setVisualShareData] = useState<VisualShareData | null>(null);
  const [visualShareVisible, setVisualShareVisible] = useState(false);

  // Modais Editoriais (Zero Alert.alert genérico)
  const [saveSuccessModal, setSaveSuccessModal] = useState<{
    visible: boolean;
    displayRef: string;
  }>({ visible: false, displayRef: '' });
  const [errorModal, setErrorModal] = useState<{
    visible: boolean;
    title: string;
    message: string;
  }>({ visible: false, title: '', message: '' });

  // Animação da barra flutuante de ação do versículo
  const barAnim = useRef(new Animated.Value(0)).current;
  const fontScaleAnim = useRef(new Animated.Value(1)).current;
  const versionScaleAnim = useRef(new Animated.Value(1)).current;
  const passagePillScale = useRef(new Animated.Value(1)).current;

  // Carrega a versão salva da Bíblia na inicialização
  useEffect(() => {
    getStoredBibleVersion().then((saved) => {
      if (saved) setBibleVersion(saved);
    });
  }, []);

  // Escuta parâmetros de rota (quando o Leitor clica em "Ler passagem" ou vem da Busca)
  useEffect(() => {
    if (route?.params?.book_slug) {
      setCurrentBookSlug(route.params.book_slug);
      setCurrentChapter(route.params.chapter ?? 1);
    } else if (route?.params?.chapter) {
      setCurrentChapter(route.params.chapter);
    }
    if (route?.params?.verse) {
      setSelectedVerseNum(route.params.verse);
      setHighlightSource(route.params.highlight_source || null);
      setConnectionExplanation(route.params.connection_explanation || null);
      setMarcoTitle(route.params.marco_title || null);
    }
  }, [route?.params]);

  // Carrega os dados do capítulo sempre que mudar o livro, capítulo ou versão
  useEffect(() => {
    if (!currentBookSlug || currentChapter === null) {
      setChapterData(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    loadBibleChapter(currentBookSlug, currentChapter, bibleVersion).then((data) => {
      if (isMounted) {
        setChapterData(data);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [currentBookSlug, currentChapter, bibleVersion]);

  // Registra a leitura do capítulo após confirmação de carregamento (com debounce para não poluir em navegação rápida)
  useEffect(() => {
    if (!currentBookSlug || currentChapter === null || !chapterData || loading) return;
    const slug = currentBookSlug;
    const chapter = currentChapter;
    const timer = setTimeout(() => {
      recordChapterView(slug, chapter).catch(() => {});
    }, 2000);

    return () => clearTimeout(timer);
  }, [currentBookSlug, currentChapter, chapterData, loading]);

  // Anima barra flutuante quando um versículo é selecionado/desmarcado
  useEffect(() => {
    const target = selectedVerseNum !== null ? 1 : 0;
    if (reduceMotion) {
      barAnim.setValue(target);
      return;
    }
    Animated.spring(barAnim, {
      toValue: target,
      tension: 100,
      friction: 12,
      useNativeDriver: true,
    }).start();
  }, [selectedVerseNum, reduceMotion]);

  // Scroll automático suave até o versículo quando recebido por parâmetro ou selecionado
  useEffect(() => {
    if (selectedVerseNum && !loading && chapterData?.verses) {
      const idx = chapterData.verses.findIndex((v) => v.number === selectedVerseNum);
      if (idx >= 0 && flatListRef.current) {
        const timer = setTimeout(() => {
          try {
            flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.2 });
          } catch {
            flatListRef.current?.scrollToOffset({ offset: Math.max(0, idx * 56 - 60), animated: true });
          }
        }, 300);
        return () => clearTimeout(timer);
      }
    }
  }, [selectedVerseNum, loading, chapterData]);

  const handleBackToBooks = useCallback(() => {
    Haptics.selectionAsync();
    setCurrentBookSlug(null);
    setCurrentChapter(null);
    setChapterData(null);
    setLoading(false);
    setSelectedVerseNum(null);
    setHighlightSource(null);
    setConnectionExplanation(null);
    setMarcoTitle(null);
    setIsSpotlightActive(false);
  }, []);

  useEffect(() => {
    if (!isReading || pickerVisible || versionModalVisible || registroSheetVisible || visualShareVisible) {
      return;
    }

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBackToBooks();
      return true;
    });

    return () => sub.remove();
  }, [
    isReading,
    pickerVisible,
    versionModalVisible,
    registroSheetVisible,
    visualShareVisible,
    handleBackToBooks,
  ]);

  const handleSelectPassage = (book: BibleBookInfo, chapter: number) => {
    setCurrentBookSlug(book.slug);
    setCurrentChapter(chapter);
    setSelectedVerseNum(null);
    setIsSpotlightActive(false);
  };

  const handleToggleVerse = useCallback((num: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedVerseNum((prev) => {
      if (prev === num) {
        setIsSpotlightActive(false);
        return null;
      }
      setIsSpotlightActive(false);
      return num;
    });
  }, []);

  const handleToggleFontSize = () => {
    if (!reduceMotion) {
      Animated.sequence([
        Animated.timing(fontScaleAnim, { toValue: 0.86, duration: 60, useNativeDriver: true }),
        Animated.spring(fontScaleAnim, { toValue: 1, tension: 350, friction: 8, useNativeDriver: true }),
      ]).start();
    }

    if (fontSizeLevel === 15) setFontSizeLevel(17);
    else if (fontSizeLevel === 17) setFontSizeLevel(20);
    else setFontSizeLevel(15);
  };

  const handleSelectVersion = async (v: BibleVersion) => {
    if (!reduceMotion) {
      Animated.sequence([
        Animated.timing(versionScaleAnim, { toValue: 0.86, duration: 60, useNativeDriver: true }),
        Animated.spring(versionScaleAnim, { toValue: 1, tension: 350, friction: 8, useNativeDriver: true }),
      ]).start();
    }

    setBibleVersion(v);
    await setStoredBibleVersion(v);
  };

  const handleCycleVersion = () => {
    const next: Record<BibleVersion, BibleVersion> = {
      acf: 'arc',
      arc: 'nvi',
      nvi: 'acf',
    };
    handleSelectVersion(next[bibleVersion]);
  };

  const currentBookInfo = currentBookSlug
    ? findBook(currentBookSlug) || {
        name: chapterData?.bookName || '',
        slug: currentBookSlug,
        testament: 'AT' as const,
        chapters: 150,
        abbrev: '',
      }
    : null;

  // Navegação para capítulo anterior / próximo
  const canGoPrev = currentChapter !== null && currentChapter > 1;
  const canGoNext =
    currentChapter !== null &&
    currentBookInfo !== null &&
    currentChapter < currentBookInfo.chapters;

  const handlePrevChapter = () => {
    if (canGoPrev) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setCurrentChapter((c) => (c !== null ? c - 1 : null));
      setSelectedVerseNum(null);
      setIsSpotlightActive(false);
    }
  };

  const handleNextChapter = () => {
    if (canGoNext) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setCurrentChapter((c) => (c !== null ? c + 1 : null));
      setSelectedVerseNum(null);
      setIsSpotlightActive(false);
    }
  };

  const selectedVerseObj = chapterData?.verses.find(
    (v) => v.number === selectedVerseNum,
  );

  const handleShareVerse = () => {
    if (!selectedVerseObj || !chapterData) return;
    const versionLabel = bibleVersion.toUpperCase();
    setVisualShareData({
      title: `${chapterData.bookName} ${chapterData.chapter}:${selectedVerseObj.number} (${versionLabel})`,
      content: selectedVerseObj.text,
      bibleRefDisplay: `${chapterData.bookName} ${chapterData.chapter}:${selectedVerseObj.number} (${versionLabel})`,
      date: new Date().toISOString(),
      category: 'reflexao',
    });
    setVisualShareVisible(true);
  };

  const handleCreateMarcoFromVerse = () => {
    setRegistroSheetVisible(true);
  };

  const handleSaveNovoMarco = async (data: Omit<MemorialEntry, 'id' | 'created_at'>) => {
    try {
      setSavingMarco(true);
      const saved = await saveUserMemorial(data);

      // Dispara inteligência de conexões bíblicas em background
      attachAiConnectionsToMemorial(saved.id, saved).catch((err) => {
        logger.log('[Memorial] Conexões em background com aviso:', err);
      });

      setRegistroSheetVisible(false);
      const displayRef = data.bible_ref?.display || 'esta passagem';
      setSaveSuccessModal({
        visible: true,
        displayRef,
      });
    } catch (err: any) {
      logger.warn('Erro ao salvar marco da bíblia:', err);
      setErrorModal({
        visible: true,
        title: 'Erro ao Salvar Marco',
        message: err?.message || 'Não foi possível registrar o marco na Linha Sagrada.',
      });
    } finally {
      setSavingMarco(false);
    }
  };

  const renderVerseItem = useCallback(
    ({ item: verse }: { item: { number: number; text: string } }) => {
      const isSelected = selectedVerseNum === verse.number;
      const hasSelection = selectedVerseNum !== null;
      const lineHeight = fontSizeLevel === 15 ? 25 : fontSizeLevel === 17 ? 28 : 32;

      return (
        <TouchableOpacity
          key={verse.number}
          onPress={() => handleToggleVerse(verse.number)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Versículo ${verse.number}: ${verse.text}`}
          accessibilityState={{ selected: isSelected }}
          accessibilityHint="Toque para selecionar, compartilhar ou criar marco"
          style={[
            s.verseRow,
            isSelected && s.verseRowSelected,
            hasSelection && !isSelected && s.verseRowDimmed,
          ]}
        >
          <View style={s.verseNumberWrap}>
            {isSelected && <View style={s.verseBullet} />}
            <Text
              style={[
                s.verseNumber,
                isSelected && s.verseNumberSelected,
                hasSelection && !isSelected && s.verseDimmedText,
              ]}
            >
              {verse.number}
            </Text>
          </View>
          <Text
            style={[
              s.verseContent,
              {
                fontSize: fontSizeLevel,
                lineHeight,
              },
              isSelected && s.verseContentSelected,
              hasSelection && !isSelected && s.verseContentDimmed,
            ]}
          >
            {verse.text}
          </Text>
        </TouchableOpacity>
      );
    },
    [selectedVerseNum, fontSizeLevel, s, handleToggleVerse]
  );

  const renderListHeader = useMemo(() => {
    if (!chapterData) return null;
    return (
      <View style={s.chapterTitleWrap}>
        <View style={s.chapterHeaderRow}>
          <Text maxFontSizeMultiplier={1.3} style={s.chapterSuper}>
            {chapterData.bookName.toUpperCase()} {chapterData.title ? chapterData.chapter : ''}
          </Text>
          <TouchableOpacity
            onPress={() => setVersionModalVisible(true)}
            hitSlop={{ top: 14, bottom: 14, left: 12, right: 12 }}
            style={s.versionTag}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Mudar versão da Bíblia"
          >
            <Text maxFontSizeMultiplier={1.3} style={s.versionTagText}>{bibleVersion.toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.chapterTitle}>
          {chapterData.title || `Capítulo ${chapterData.chapter}`}
        </Text>
      </View>
    );
  }, [chapterData, bibleVersion, s]);

  const renderListFooter = useMemo(() => {
    if (currentChapter === null) return null;
    return (
      <View style={s.chapterNavRow}>
        <TouchableOpacity
          onPress={handlePrevChapter}
          disabled={!canGoPrev}
          style={[s.navBtn, !canGoPrev && s.navBtnDisabled]}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Ir para capítulo ${currentChapter - 1}`}
          accessibilityState={{ disabled: !canGoPrev }}
        >
          <Feather
            name="chevron-left"
            size={18}
            color={canGoPrev ? colors.text.primary : colors.text.muted}
          />
          <Text maxFontSizeMultiplier={1.3} style={[s.navBtnText, !canGoPrev && s.navBtnTextDisabled]}>
            Cap. {currentChapter - 1}
          </Text>
        </TouchableOpacity>

        <View style={s.navDivider} />

        <TouchableOpacity
          onPress={handleNextChapter}
          disabled={!canGoNext}
          style={[s.navBtn, !canGoNext && s.navBtnDisabled]}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Ir para capítulo ${currentChapter + 1}`}
          accessibilityState={{ disabled: !canGoNext }}
        >
          <Text maxFontSizeMultiplier={1.3} style={[s.navBtnText, !canGoNext && s.navBtnTextDisabled]}>
            Cap. {currentChapter + 1}
          </Text>
          <Feather
            name="chevron-right"
            size={18}
            color={canGoNext ? colors.text.primary : colors.text.muted}
          />
        </TouchableOpacity>
      </View>
    );
  }, [canGoPrev, canGoNext, currentChapter, colors, s]);

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />

      {/* ── Top Header ── */}
      <View style={s.header}>
        {isReading ? (
          <View style={s.headerLeft}>
            <TouchableOpacity
              onPress={handleBackToBooks}
              style={s.backBooksBtn}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 6 }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Voltar à lista de livros da Bíblia"
            >
              <Feather name="chevron-left" size={20} color={colors.text.secondary} />
            </TouchableOpacity>

            {/* Seletor rápido de Livro / Capítulo */}
            <Animated.View style={{ transform: [{ scale: passagePillScale }] }}>
              <TouchableOpacity
                onPress={() => setPickerVisible(true)}
                onPressIn={() => {
                  if (!reduceMotion) {
                    Animated.spring(passagePillScale, { toValue: 0.95, useNativeDriver: true, tension: 400, friction: 10 }).start();
                  }
                }}
                onPressOut={() => {
                  if (!reduceMotion) {
                    Animated.spring(passagePillScale, { toValue: 1, useNativeDriver: true, tension: 350, friction: 10 }).start();
                  }
                }}
                style={s.passagePill}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Escolher livro e capítulo"
              >
                <Text maxFontSizeMultiplier={1.3} style={s.passageText}>
                  {chapterData?.bookName || currentBookInfo?.name || ''} {currentChapter}
                </Text>
                <Feather name="chevron-down" size={16} color={colors.amber.DEFAULT} />
              </TouchableOpacity>
            </Animated.View>
          </View>
        ) : (
          <Text maxFontSizeMultiplier={1.3} style={s.wordmark} accessibilityRole="header">
            ESCRITURAS
          </Text>
        )}

        {/* Ações à direita: Busca nas Escrituras, Versão da Bíblia (ACF, ARC, NVI) e Ajuste de fonte (AA) */}
        <View style={s.headerRight}>
          {/* Âncora da Fé: reabre a pergunta/retorno do dia */}
          <TouchableOpacity
            onPress={() => openAncora('icon')}
            style={s.iconButton}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Âncora da Fé"
          >
            <Feather name="anchor" size={17} color={colors.text.secondary} />
          </TouchableOpacity>
          {/* Botão de Busca nas Escrituras */}
          <TouchableOpacity
            onPress={() => navigation?.navigate?.('Busca', { tab: 'escrituras' })}
            style={s.iconButton}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Buscar nas Escrituras"
          >
            <Feather name="search" size={17} color={colors.text.secondary} />
          </TouchableOpacity>

          {/* Quadrado de Versão da Bíblia ao lado do AA */}
          <Animated.View style={{ transform: [{ scale: versionScaleAnim }] }}>
            <TouchableOpacity
              onPress={() => setVersionModalVisible(true)}
              onLongPress={handleCycleVersion}
              style={s.versionButton}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Versão da Bíblia: ${bibleVersion.toUpperCase()}. Toque para escolher entre ACF, ARC e NVI`}
            >
              <Text maxFontSizeMultiplier={1.3} style={s.versionButtonText}>{bibleVersion.toUpperCase()}</Text>
            </TouchableOpacity>
          </Animated.View>

          {/* Quadrado de Ajuste de tamanho da letra (AA) — visível durante leitura */}
          {isReading && (
            <Animated.View style={{ transform: [{ scale: fontScaleAnim }] }}>
              <TouchableOpacity
                onPress={handleToggleFontSize}
                style={s.iconButton}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Alternar tamanho da letra"
              >
                <Text maxFontSizeMultiplier={1.3} style={s.fontSizeIconText}>AA</Text>
              </TouchableOpacity>
            </Animated.View>
          )}
        </View>
      </View>

      {/* ── Área Principal: Índice de Livros/Capítulos OU Leitura Bíblica ── */}
      {!isReading ? (
        <BibleBookSelector
          variant="inline"
          isActive={!isReading}
          currentBookSlug={currentBookSlug}
          currentChapter={currentChapter}
          onSelect={handleSelectPassage}
          bottomInsetPadding={insets.bottom + 90}
        />
      ) : loading ? (
        <View style={s.loadingContainer}>
          <ActivityIndicator color={colors.amber.DEFAULT} size="small" />
          <Text style={s.loadingText}>Carregando Escrituras…</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={chapterData?.verses || []}
          keyExtractor={(item) => item.number.toString()}
          renderItem={renderVerseItem}
          ItemSeparatorComponent={() => <View style={s.verseSeparator} />}
          ListHeaderComponent={renderListHeader}
          ListFooterComponent={renderListFooter}
          style={s.scroll}
          contentContainerStyle={[
            s.scrollContent,
            { paddingBottom: insets.bottom + 110 },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
          maxToRenderPerBatch={25}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              flatListRef.current?.scrollToOffset({
                offset: Math.max(0, info.index * 56 - 60),
                animated: true,
              });
            }, 100);
          }}
        />
      )}

      {/* ── Barra de Ação Flutuante do Versículo Selecionado ── */}
      <Animated.View
        style={[
          s.floatingBar,
          {
            bottom: insets.bottom + 12,
            opacity: barAnim,
            transform: reduceMotion
              ? []
              : [
                  {
                    translateY: barAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [60, 0],
                    }),
                  },
                ],
          },
        ]}
        pointerEvents={selectedVerseNum !== null ? 'auto' : 'none'}
      >
        <View style={s.floatingLeft}>
          <Text maxFontSizeMultiplier={1.3} style={s.floatingRef} numberOfLines={1}>
            {chapterData?.bookName} {chapterData?.chapter}:{selectedVerseNum}
          </Text>
          <Text maxFontSizeMultiplier={1.3} style={s.floatingSub} numberOfLines={1}>
            {highlightSource === 'conexao' ? 'Passagem conectada' : 'Versículo selecionado'}
          </Text>
        </View>

        <View style={s.floatingActions}>
          {highlightSource === 'conexao' && navigation?.canGoBack?.() && (
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={s.returnMarcoBtn}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Voltar ao marco"
            >
              <Feather name="arrow-left" size={13} color={colors.amber.DEFAULT} />
              <Text maxFontSizeMultiplier={1.3} style={s.returnMarcoBtnText}>Voltar</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={handleShareVerse}
            style={s.floatingIconBtn}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel="Compartilhar versículo"
          >
            <Feather name="share-2" size={15} color={colors.text.secondary} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleCreateMarcoFromVerse}
            style={s.createMarcoBtn}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Criar marco a partir do versículo"
          >
            <Feather name="bookmark" size={13} color={colors.text.onAmber} />
            <Text maxFontSizeMultiplier={1.3} style={s.createMarcoBtnText}>Criar Marco</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setSelectedVerseNum(null)}
            style={s.dismissBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Desmarcar versículo"
          >
            <Feather name="x" size={15} color={colors.text.muted} />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Modal seletor de livros e capítulos */}
      <BookPickerModal
        visible={pickerVisible}
        currentBookSlug={currentBookSlug}
        currentChapter={currentChapter}
        onClose={() => setPickerVisible(false)}
        onSelect={handleSelectPassage}
      />

      {/* Modal seletor de versões da Bíblia (ACF, ARC, NVI) */}
      <VersionPickerModal
        visible={versionModalVisible}
        currentVersion={bibleVersion}
        onClose={() => setVersionModalVisible(false)}
        onSelectVersion={handleSelectVersion}
      />

      {/* Sheet para Novo Registro pré-configurado com o versículo bíblico */}
      <NovoRegistroSheet
        visible={registroSheetVisible}
        onClose={() => setRegistroSheetVisible(false)}
        onSave={handleSaveNovoMarco}
        initialCategory="reflexao"
        initialBibleRef={
          selectedVerseNum && chapterData && currentBookSlug && currentChapter !== null
            ? {
                book: chapterData.bookName,
                slug: currentBookSlug,
                chapter: currentChapter,
                verse: selectedVerseNum,
                version: bibleVersion.toUpperCase(),
                display: `${chapterData.bookName} ${currentChapter}:${selectedVerseNum} (${bibleVersion.toUpperCase()})`,
              }
            : null
        }
        initialVerseText={selectedVerseObj?.text}
        initialTitle={
          selectedVerseNum && chapterData
            ? `Reflexão em ${chapterData.bookName} ${currentChapter}:${selectedVerseNum}`
            : undefined
        }
      />

      {/* ── Modal de Compartilhamento Visual Editorial ── */}
      {visualShareData && (
        <VisualShareModal
          visible={visualShareVisible}
          onClose={() => setVisualShareVisible(false)}
          data={visualShareData}
        />
      )}

      {/* ── Modal de Sucesso Editorial ao Salvar Marco da Bíblia ── */}
      <ConfirmModal
        visible={saveSuccessModal.visible}
        onClose={() => {
          setSaveSuccessModal({ visible: false, displayRef: '' });
          setSelectedVerseNum(null);
        }}
        title="Marco de Fé Registrado"
        message={`Seu relato foi vinculado a ${saveSuccessModal.displayRef} e eternizado na Linha Sagrada.`}
        icon="bookmark"
        confirmLabel="Ver na Linha Sagrada"
        cancelLabel="Continuar Lendo"
        onConfirm={() => {
          setSaveSuccessModal({ visible: false, displayRef: '' });
          setSelectedVerseNum(null);
          navigation?.navigate?.('LinhaSagrada');
        }}
      />

      {/* ── Modal de Erro Editorial ── */}
      <ConfirmModal
        visible={errorModal.visible}
        onClose={() => setErrorModal({ visible: false, title: '', message: '' })}
        title={errorModal.title}
        message={errorModal.message}
        icon="alert-circle"
        confirmLabel="Entendido"
        cancelLabel=""
        destructive
        onConfirm={() => setErrorModal({ visible: false, title: '', message: '' })}
      />
    </View>
  );
}

function getBibliaStyles(colors: ColorTokens, isDark: boolean) {
  const themedShadows = getThemedShadows(isDark);
  return StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg.base,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['5'],
    paddingVertical: spacing['3'],
    backgroundColor: colors.bg.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border.DEFAULT,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
  },
  backBooksBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
    letterSpacing: 2.2,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  passagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bg.raised,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  passageText: {
    color: colors.text.primary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
    letterSpacing: 0.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
  },
  versionButton: {
    minWidth: 42,
    height: 36,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionButtonText: {
    color: colors.amber.DEFAULT,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
    letterSpacing: 0.5,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontSizeIconText: {
    color: colors.text.secondary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: colors.text.muted,
    fontSize: typography.size.sm,
    fontStyle: 'italic',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing['6'],
    paddingTop: spacing['6'],
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  chapterTitleWrap: {
    gap: 4,
    marginBottom: spacing['6'],
    paddingBottom: spacing['4'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border.subtle,
  },
  chapterHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  versionTagText: {
    color: colors.amber.DEFAULT,
    fontSize: typography.size.micro,
    fontWeight: typography.weight.bold,
    letterSpacing: 0.8,
  },
  chapterSuper: {
    color: colors.amber.DEFAULT,
    fontSize: typography.size.micro,
    fontWeight: typography.weight.bold,
    letterSpacing: 2,
  },
  chapterTitle: {
    color: colors.text.primary,
    fontSize: typography.size.xl,
    fontWeight: typography.weight.bold,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    lineHeight: 30,
  },
  versesContainer: {
    gap: 12,
  },
  verseSeparator: {
    height: 12,
  },
  verseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
  },
  verseRowSelected: {
    backgroundColor: colors.amber.muted,
  },
  verseRowDimmed: {
    opacity: 0.38,
  },
  verseNumberWrap: {
    minWidth: 24,
    marginTop: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  verseBullet: {
    width: 5,
    height: 5,
    backgroundColor: colors.amber.DEFAULT,
    transform: [{ rotate: '45deg' }],
  },
  verseNumber: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    textAlign: 'right',
  },
  verseNumberSelected: {
    color: colors.amber.DEFAULT,
    fontWeight: typography.weight.bold,
  },
  verseDimmedText: {
    color: colors.text.muted,
  },
  verseContent: {
    flex: 1,
    color: colors.text.primary,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: 0.1,
  },
  verseContentSelected: {
    color: isDark ? colors.white : colors.text.primary,
    fontWeight: Platform.OS === 'ios' ? '500' : '600',
  },
  verseContentDimmed: {
    color: colors.text.muted,
  },
  chapterNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing['8'],
    paddingTop: spacing['4'],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border.DEFAULT,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.bg.surface,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  navBtnText: {
    color: colors.text.primary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium,
  },
  navBtnTextDisabled: {
    color: colors.text.muted,
  },
  navDivider: {
    width: 1,
    height: 16,
    backgroundColor: colors.border.DEFAULT,
  },
  floatingBar: {
    position: 'absolute',
    left: spacing['3'],
    right: spacing['3'],
    maxWidth: 680,
    alignSelf: 'center',
    backgroundColor: colors.bg.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    ...themedShadows.sheet,
  },
  floatingLeft: {
    flexShrink: 1,
    gap: 1,
  },
  floatingRef: {
    color: colors.amber.DEFAULT,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
  },
  floatingSub: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
  },
  floatingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  returnMarcoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.active,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: radius.sm,
  },
  returnMarcoBtnText: {
    color: colors.amber.DEFAULT,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.medium,
  },
  floatingIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createMarcoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.amber.DEFAULT,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radius.sm,
    ...themedShadows.amber,
  },
  createMarcoBtnText: {
    color: colors.text.onAmber,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  dismissBtn: {
    width: 28,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
}
