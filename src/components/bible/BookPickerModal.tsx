import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  ScrollView,
  TextInput,
  Dimensions,
  BackHandler,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme, ColorTokens, typography, spacing, radius } from '../../theme';
import { BIBLE_BOOKS, BibleBookInfo, findBook } from '../../lib/bibleData';
import { getVisitedChaptersForBook } from '../../lib/chapterReadingService';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface BibleBookSelectorProps {
  currentBookSlug?: string | null;
  currentChapter?: number | null;
  onSelect: (book: BibleBookInfo, chapter: number) => void;
  visitedChapters?: number[];
  variant?: 'modal' | 'inline';
  isActive?: boolean;
  onClose?: () => void;
  bottomInsetPadding?: number;
}

/**
 * BibleBookSelector — Seletor reutilizável de Livros (AT/NT) e Capítulos da Bíblia.
 * Suporta renderização em modal (sheet) para troca rápida e embutida (inline) como
 * ponto de entrada principal da aba Bíblia, preservando busca, testamentos e fitas douradas.
 */
export function BibleBookSelector({
  currentBookSlug = null,
  currentChapter = null,
  onSelect,
  visitedChapters: externalVisitedChapters,
  variant = 'modal',
  isActive = true,
  onClose,
  bottomInsetPadding,
}: BibleBookSelectorProps) {
  const { colors, isDark } = useTheme();
  const [testament, setTestament] = useState<'AT' | 'NT'>('AT');
  const [search, setSearch] = useState('');
  const [selectedBook, setSelectedBook] = useState<BibleBookInfo | null>(null);
  const [internalVisitedChapters, setInternalVisitedChapters] = useState<number[]>([]);

  const isInline = variant === 'inline';
  const s = useMemo(() => getPickerStyles(colors, isDark), [colors, isDark]);

  // No modo modal, inicializa com o livro atual ao abrir; no modo inline, abre na lista de livros
  useEffect(() => {
    if (!isActive) return;

    if (!isInline && currentBookSlug) {
      const book = findBook(currentBookSlug);
      setSelectedBook(book || null);
      if (book?.testament) {
        setTestament(book.testament);
      }
    } else if (isInline) {
      setSelectedBook(null);
    }
    setSearch('');
  }, [isActive, isInline, currentBookSlug]);

  // No modo inline, o botão Voltar físico do Android retorna da grade de capítulos para os livros
  useEffect(() => {
    if (!isInline || !isActive || !selectedBook) return;

    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Haptics.selectionAsync();
      setSelectedBook(null);
      return true;
    });

    return () => sub.remove();
  }, [isInline, isActive, selectedBook]);

  // Carrega os capítulos lidos para o livro atualmente selecionado
  useEffect(() => {
    let isMounted = true;
    if (selectedBook?.slug) {
      getVisitedChaptersForBook(selectedBook.slug).then((chapters) => {
        if (isMounted) {
          setInternalVisitedChapters(chapters);
        }
      });
    } else {
      setInternalVisitedChapters([]);
    }
    return () => {
      isMounted = false;
    };
  }, [selectedBook?.slug, isActive]);

  const visitedChapters = externalVisitedChapters || internalVisitedChapters;

  const filteredBooks = useMemo(() => {
    const q = normalizeText(search.trim());
    return BIBLE_BOOKS.filter((b) => {
      if (q) {
        return (
          normalizeText(b.name).includes(q) ||
          normalizeText(b.abbrev).includes(q)
        );
      }
      return b.testament === testament;
    });
  }, [search, testament]);

  const handleSelectBook = (book: BibleBookInfo) => {
    Haptics.selectionAsync();
    setSelectedBook(book);
  };

  const handleSelectChapter = (ch: number) => {
    if (selectedBook) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSelect(selectedBook, ch);
      setSearch('');
      if (!isInline) {
        onClose?.();
      }
    }
  };

  const handleBackToBooks = () => {
    Haptics.selectionAsync();
    setSelectedBook(null);
  };

  const listBottomPadding = bottomInsetPadding ?? spacing['6'];

  return (
    <View style={isInline ? s.inlineRoot : undefined}>
      {/* Header do modal (no modo modal) ou barra de voltar inline quando um livro foi escolhido */}
      {!isInline ? (
        <View style={s.header}>
          <View style={s.headerLeft}>
            {selectedBook ? (
              <TouchableOpacity
                onPress={handleBackToBooks}
                style={s.backBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Voltar aos livros"
              >
                <Feather name="chevron-left" size={20} color={colors.text.primary} />
                <Text maxFontSizeMultiplier={1.3} style={s.backBtnText}>Livros</Text>
              </TouchableOpacity>
            ) : (
              <Text maxFontSizeMultiplier={1.3} style={s.title}>SELECIONAR PASSAGEM</Text>
            )}
          </View>

          {onClose && (
            <TouchableOpacity
              onPress={onClose}
              style={s.closeBtn}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
            >
              <Feather name="x" size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          )}
        </View>
      ) : selectedBook ? (
        <View style={s.inlineChapterNav}>
          <TouchableOpacity
            onPress={handleBackToBooks}
            style={s.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Voltar aos livros"
          >
            <Feather name="chevron-left" size={20} color={colors.amber.DEFAULT} />
            <Text maxFontSizeMultiplier={1.3} style={[s.backBtnText, { color: colors.amber.DEFAULT }]}>
              Livros
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Se estiver escolhendo os capítulos de um livro selecionado */}
      {selectedBook ? (
        <View style={isInline ? s.chapterContainerInline : s.chapterContainer}>
          <View style={s.chapterHeader}>
            <Text style={s.bookSelectedTitle}>{selectedBook.name}</Text>
            <Text maxFontSizeMultiplier={1.3} style={s.chapterSubtitle}>
              Escolha o capítulo · {selectedBook.chapters}{' '}
              {selectedBook.chapters === 1 ? 'capítulo' : 'capítulos'}
            </Text>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[s.chapterGrid, { paddingBottom: listBottomPadding }]}
          >
            {Array.from({ length: selectedBook.chapters }, (_, i) => i + 1).map((ch) => {
              const isCurrent =
                Boolean(currentBookSlug) &&
                selectedBook.slug === currentBookSlug &&
                ch === currentChapter;
              const isVisited = visitedChapters.includes(ch);

              return (
                <TouchableOpacity
                  key={ch}
                  onPress={() => handleSelectChapter(ch)}
                  style={[
                    s.chapterChip,
                    isVisited && !isCurrent && s.chapterChipVisited,
                    isCurrent && s.chapterChipCurrent,
                  ]}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`Capítulo ${ch} de ${selectedBook.name}${isVisited ? ' (já lido)' : ''}`}
                  accessibilityState={{ selected: isCurrent }}
                >
                  {/* Marcador de Fita Dourada (Estilo Fita de Bíblia / Bíblia Vive) */}
                  {isVisited && !isCurrent && <View style={s.chapterRibbon} />}
                  <Text
                    maxFontSizeMultiplier={1.3}
                    style={[
                      s.chapterChipText,
                      isVisited && !isCurrent && s.chapterChipTextVisited,
                      isCurrent && s.chapterChipTextCurrent,
                    ]}
                  >
                    {ch}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : (
        // Lista de Livros (com abas AT / NT e busca)
        <View style={isInline ? s.booksContainerInline : s.booksContainer}>
          {/* Barra de busca */}
          <View style={s.searchBar}>
            <Feather name="search" size={16} color={colors.text.muted} />
            <TextInput
              style={s.searchInput}
              placeholder="Buscar livro bíblico..."
              placeholderTextColor={colors.text.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              selectionColor={colors.amber.DEFAULT}
              accessibilityLabel="Buscar livro bíblico"
              returnKeyType="search"
            />
            {search.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearch('')}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Limpar busca de livro"
              >
                <Feather name="x" size={14} color={colors.text.muted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Seletor AT / NT (visível se não houver busca ativa) */}
          {!search.trim() && (
            <View style={s.tabRow}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setTestament('AT');
                }}
                style={[s.tab, testament === 'AT' && s.tabActive]}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityLabel="Antigo Testamento, 39 livros"
                accessibilityState={{ selected: testament === 'AT' }}
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[s.tabText, testament === 'AT' && s.tabTextActive]}
                >
                  Antigo Testamento (39)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setTestament('NT');
                }}
                style={[s.tab, testament === 'NT' && s.tabActive]}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityLabel="Novo Testamento, 27 livros"
                accessibilityState={{ selected: testament === 'NT' }}
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[s.tabText, testament === 'NT' && s.tabTextActive]}
                >
                  Novo Testamento (27)
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Lista de Livros ou Estado Vazio da Busca */}
          {filteredBooks.length === 0 ? (
            <View style={s.emptySearchWrap}>
              <Feather name="book-open" size={24} color={colors.text.muted} />
              <Text style={s.emptySearchText}>
                Nenhum livro encontrado para "{search.trim()}".
              </Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[s.bookList, { paddingBottom: listBottomPadding }]}
            >
              {filteredBooks.map((book) => {
                const isCurrent = Boolean(currentBookSlug) && book.slug === currentBookSlug;
                return (
                  <TouchableOpacity
                    key={book.slug}
                    onPress={() => handleSelectBook(book)}
                    style={[s.bookCard, isCurrent && s.bookCardCurrent]}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`${book.name}, ${book.chapters} capítulos`}
                    accessibilityState={{ selected: isCurrent }}
                  >
                    <View style={s.bookMeta}>
                      <Text style={[s.bookName, isCurrent && s.bookNameCurrent]}>
                        {book.name}
                      </Text>
                      <Text maxFontSizeMultiplier={1.3} style={s.bookChaptersCount}>
                        {book.chapters} {book.chapters === 1 ? 'capítulo' : 'capítulos'}
                      </Text>
                    </View>
                    <Feather
                      name="chevron-right"
                      size={16}
                      color={isCurrent ? colors.amber.DEFAULT : colors.text.muted}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}

interface Props {
  visible: boolean;
  currentBookSlug?: string | null;
  currentChapter?: number | null;
  onClose: () => void;
  onSelect: (book: BibleBookInfo, chapter: number) => void;
  visitedChapters?: number[];
}

export function BookPickerModal({
  visible,
  currentBookSlug,
  currentChapter,
  onClose,
  onSelect,
  visitedChapters,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const s = useMemo(() => getPickerStyles(colors, isDark), [colors, isDark]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fechar seletor de passagens"
        />
        <View
          style={[
            s.sheet,
            {
              paddingTop: spacing['4'],
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          {/* Handle */}
          <View style={s.handle} />

          <BibleBookSelector
            variant="modal"
            isActive={visible}
            currentBookSlug={currentBookSlug}
            currentChapter={currentChapter}
            onSelect={onSelect}
            onClose={onClose}
            visitedChapters={visitedChapters}
          />
        </View>
      </View>
    </Modal>
  );
}

function getPickerStyles(colors: ColorTokens, isDark: boolean) {
  return StyleSheet.create({
  inlineRoot: {
    flex: 1,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  inlineChapterNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['5'],
    paddingTop: spacing['3'],
    paddingBottom: spacing['1'],
  },
  overlay: {
    flex: 1,
    backgroundColor: colors.bg.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bg.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border.DEFAULT,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    maxHeight: SCREEN_HEIGHT * 0.85,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border.DEFAULT,
    alignSelf: 'center',
    marginBottom: spacing['3'],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['5'],
    paddingBottom: spacing['3'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border.DEFAULT,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    gap: 4,
  },
  backBtnText: {
    color: colors.text.primary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold,
  },
  title: {
    color: colors.text.muted,
    fontSize: typography.size.micro,
    fontWeight: typography.weight.bold,
    letterSpacing: 1.5,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.bg.raised,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
  },
  booksContainer: {
    paddingHorizontal: spacing['5'],
    paddingTop: spacing['4'],
    gap: spacing['3'],
    maxHeight: SCREEN_HEIGHT * 0.72,
  },
  booksContainerInline: {
    flex: 1,
    paddingHorizontal: spacing['5'],
    paddingTop: spacing['4'],
    gap: spacing['3'],
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.raised,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
    paddingHorizontal: spacing['3'],
    height: 44,
    gap: spacing['2'],
  },
  searchInput: {
    flex: 1,
    color: colors.text.primary,
    fontSize: typography.size.sm,
    paddingVertical: 0,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.bg.raised,
    borderRadius: radius.full,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  tabActive: {
    backgroundColor: colors.bg.surface,
  },
  tabText: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
  },
  tabTextActive: {
    color: colors.amber.DEFAULT,
    fontWeight: typography.weight.semibold,
  },
  bookList: {
    paddingBottom: spacing['6'],
    gap: 6,
  },
  bookCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg.raised,
    borderRadius: radius.md,
    paddingHorizontal: spacing['4'],
    paddingVertical: 12,
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  bookCardCurrent: {
    borderColor: colors.amber.DEFAULT,
  },
  bookMeta: {
    gap: 2,
  },
  bookName: {
    color: colors.text.primary,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  bookNameCurrent: {
    color: colors.amber.DEFAULT,
    fontWeight: typography.weight.bold,
  },
  bookChaptersCount: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
  },
  emptySearchWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['10'],
    gap: spacing['3'],
  },
  emptySearchText: {
    color: colors.text.secondary,
    fontSize: typography.size.sm,
    textAlign: 'center',
  },
  chapterContainer: {
    paddingHorizontal: spacing['5'],
    paddingTop: spacing['4'],
    gap: spacing['4'],
    maxHeight: SCREEN_HEIGHT * 0.72,
  },
  chapterContainerInline: {
    flex: 1,
    paddingHorizontal: spacing['5'],
    paddingTop: spacing['2'],
    gap: spacing['4'],
  },
  chapterHeader: {
    gap: 2,
  },
  bookSelectedTitle: {
    color: colors.text.primary,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  chapterSubtitle: {
    color: colors.text.muted,
    fontSize: typography.size.xs,
  },
  chapterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: spacing['6'],
  },
  chapterChip: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  chapterChipVisited: {
    borderColor: colors.amber.glow,
    backgroundColor: colors.amber.muted,
  },
  chapterChipCurrent: {
    borderColor: colors.amber.DEFAULT,
    backgroundColor: colors.amber.muted,
  },
  chapterRibbon: {
    position: 'absolute',
    top: 0,
    width: 14,
    height: 3,
    backgroundColor: colors.amber.DEFAULT,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  chapterChipText: {
    color: colors.text.secondary,
    fontSize: typography.size.base,
    fontWeight: typography.weight.medium,
  },
  chapterChipTextVisited: {
    color: isDark ? colors.text.primary : colors.amber.dark,
    fontWeight: typography.weight.semibold,
  },
  chapterChipTextCurrent: {
    color: colors.amber.DEFAULT,
    fontWeight: typography.weight.bold,
  },
});
}
