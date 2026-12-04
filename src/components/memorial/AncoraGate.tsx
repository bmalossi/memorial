import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, ColorTokens, typography, spacing, radius } from '../../theme';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import {
  ANCORA_PRAYERS,
  ANCORA_QUESTION_STATES,
  ANCORA_STATE_LABEL,
  AncoraState,
  formatMemoryMonthYear,
  shouldAskToday,
} from '../../lib/ancoraLogic';
import { answerToday, dismissToday, getDayRecord, getAncoraPushEnabled, AncoraResult } from '../../lib/ancoraStore';
import { subscribeToAncoraOpen } from '../../lib/ancoraBridge';
import { fetchUserMemorials } from '../../lib/memorialStore';
import { fetchCurrentPastoralContact, sendPastoralCareSignal } from '../../lib/atalaiaStore';
import { canSendPastoralAlert } from '../../lib/atalaiaTypes';
import { loadBibleChapter, getStoredBibleVersion } from '../../lib/bibleData';
import {
  checkNotificationPermission,
  requestNotificationPermission,
  syncAncoraDailyPush,
} from '../../lib/notificationService';

type Phase = 'hidden' | 'question' | 'return';
type CareStep =
  | { kind: 'idle' }
  | { kind: 'confirm'; name: string }
  | { kind: 'sending' }
  | { kind: 'done'; message: string }
  | { kind: 'acolhimento' };

const EXCERPT_MAX = 170;

function excerpt(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > EXCERPT_MAX ? `${t.slice(0, EXCERPT_MAX - 1).trimEnd()}…` : t;
}

/**
 * Âncora da Fé. Tela cheia sobre o app (não é modal): pergunta uma vez por dia na primeira
 * abertura, e pode ser reaberta pelos ícones da Linha Sagrada e da Bíblia.
 */
export function AncoraGate({ onOpenCreateMemory }: { onOpenCreateMemory?: () => void }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const s = useMemo(() => getStyles(colors, isDark), [colors, isDark]);

  const [phase, setPhase] = useState<Phase>('hidden');
  const [result, setResult] = useState<AncoraResult | null>(null);
  const [fallbackVerse, setFallbackVerse] = useState<{ ref: string; text: string } | null>(null);
  const [care, setCare] = useState<CareStep>({ kind: 'idle' });
  const [isPicking, setIsPicking] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);
  const pickingRef = useRef(false);
  const careBusyRef = useRef(false);

  const appear = useCallback(() => {
    if (reduceMotion) {
      fade.setValue(1);
      return;
    }
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.exp),
      useNativeDriver: true,
    }).start();
  }, [fade, reduceMotion]);

  const show = useCallback(
    (next: Phase) => {
      setCare({ kind: 'idle' });
      setPhase(next);
      appear();
    },
    [appear]
  );

  const ensurePush = useCallback(async () => {
    try {
      if (!(await getAncoraPushEnabled())) return;
      if (!(await checkNotificationPermission())) {
        const granted = await requestNotificationPermission();
        if (!granted) return;
      }
      await syncAncoraDailyPush();
    } catch {}
  }, []);

  const loadEntries = useCallback(async () => {
    try {
      return await fetchUserMemorials();
    } catch {
      return [];
    }
  }, []);

  const presentResult = useCallback(
    async (state: AncoraState) => {
      const entries = await loadEntries();
      const res = await answerToday(state, entries);
      setResult(res);
      if (!res.pick) {
        try {
          const version = await getStoredBibleVersion();
          const chapter = await loadBibleChapter('sl', 23, version);
          const v = chapter.verses.find((x) => x.number === 1);
          setFallbackVerse(v ? { ref: 'Salmos 23:1', text: v.text } : null);
        } catch {
          setFallbackVerse(null);
        }
      }
      show('return');
    },
    [loadEntries, show]
  );

  // Primeira abertura do dia (ao montar e ao voltar ao primeiro plano em um novo dia).
  const checkDaily = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const record = await getDayRecord();
      if (shouldAskToday(record)) show('question');
    } finally {
      busy.current = false;
    }
  }, [show]);

  useEffect(() => {
    checkDaily();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') checkDaily();
    });
    return () => sub.remove();
  }, [checkDaily]);

  // Reabertura no mesmo dia (ícones) e toque no push.
  useEffect(() => {
    return subscribeToAncoraOpen(async (source) => {
      const record = await getDayRecord();
      if (shouldAskToday(record)) {
        show('question');
        return;
      }
      // Já respondeu hoje: o push não pergunta de novo.
      if (source === 'push') return;
      if (record && !record.dismissed) {
        await presentResult(record.state);
      } else {
        show('question'); // "Agora não" gravou Normal; o ícone permite escolher agora.
      }
    });
  }, [presentResult, show]);

  const handlePick = async (state: AncoraState) => {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setIsPicking(true);
    try {
      await presentResult(state);
      ensurePush();
    } finally {
      pickingRef.current = false;
      setIsPicking(false);
    }
  };

  const handleDismiss = async () => {
    await dismissToday();
    setPhase('hidden');
  };

  const handleClose = () => setPhase('hidden');

  const handleHardwareBack = () => {
    if (phase === 'question') {
      if (!pickingRef.current) handleDismiss();
      return;
    }
    if (phase === 'return') {
      if (care.kind !== 'idle') {
        setCare({ kind: 'idle' });
      } else {
        handleClose();
      }
    }
  };

  const handleCareLink = async () => {
    if (careBusyRef.current) return;
    careBusyRef.current = true;
    try {
      const contact = await fetchCurrentPastoralContact();
      if (canSendPastoralAlert(contact)) {
        setCare({ kind: 'confirm', name: contact!.name });
      } else {
        setCare({ kind: 'acolhimento' });
      }
    } catch {
      setCare({ kind: 'acolhimento' });
    } finally {
      careBusyRef.current = false;
    }
  };

  const handleCareSend = async () => {
    setCare({ kind: 'sending' });
    // Sem noteId: o Sinal de Cuidado nunca carrega registro algum.
    const res = await sendPastoralCareSignal({ noteId: null });
    setCare({
      kind: 'done',
      message: res.success
        ? 'Sinal enviado. Seu contato foi avisado, sem nenhum registro seu.'
        : res.message || 'Não foi possível enviar agora. Tente de novo mais tarde.',
    });
  };

  const callCVV = () => {
    Linking.openURL('tel:188').catch(() => {});
  };

  if (phase === 'hidden') return null;

  const pad = {
    paddingTop: insets.top + spacing['8'],
    paddingBottom: insets.bottom + spacing['5'],
    paddingLeft: insets.left + spacing['6'],
    paddingRight: insets.right + spacing['6'],
  };

  return (
    <Modal
      visible
      transparent={false}
      animationType="none"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={handleHardwareBack}
    >
      <Animated.View
        style={[s.root, pad, { opacity: fade }]}
        accessibilityViewIsModal
        importantForAccessibility="yes"
      >
        <View style={s.contentFrame}>
        {phase === 'question' ? (
          <>
            <ScrollView
              style={s.scroll}
              contentContainerStyle={s.questionBody}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <Text maxFontSizeMultiplier={1.3} style={s.questionTitle} accessibilityRole="header">
                Como você está hoje?
              </Text>
              <View style={s.chipWrap}>
                {ANCORA_QUESTION_STATES.map((st) => (
                  <TouchableOpacity
                    key={st}
                    onPress={() => handlePick(st)}
                    style={[s.chip, isPicking && s.chipDisabled]}
                    activeOpacity={0.75}
                    disabled={isPicking}
                    accessibilityRole="button"
                    accessibilityLabel={`Estou ${ANCORA_STATE_LABEL[st]}`}
                    accessibilityState={{ disabled: isPicking, busy: isPicking }}
                  >
                    <Text maxFontSizeMultiplier={1.3} style={s.chipText}>
                      {ANCORA_STATE_LABEL[st]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            <TouchableOpacity
              onPress={handleDismiss}
              style={[s.quietLink, isPicking && s.chipDisabled]}
              activeOpacity={0.6}
              disabled={isPicking}
              accessibilityRole="button"
              accessibilityLabel="Agora não"
              accessibilityState={{ disabled: isPicking, busy: isPicking }}
            >
              <Text maxFontSizeMultiplier={1.3} style={s.quietText}>
                Agora não
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ScrollView style={s.scroll} contentContainerStyle={s.returnBody} showsVerticalScrollIndicator={false}>
              {result?.pick ? (
                <>
                  <Text maxFontSizeMultiplier={1.3} style={s.memoryDate}>
                    Em {formatMemoryMonthYear(result.pick.entry.created_at)} você registrou
                  </Text>
                  <Text maxFontSizeMultiplier={1.3} style={s.memoryText}>
                    {excerpt(result.pick.entry.title || result.pick.entry.content)}
                  </Text>
                  <Text maxFontSizeMultiplier={1.3} style={s.verseRef}>
                    {result.pick.connection.reference}
                  </Text>
                  <Text maxFontSizeMultiplier={1.3} style={s.verseText}>
                    {result.pick.connection.verse_text}
                  </Text>
                </>
              ) : (
                <>
                  <Text maxFontSizeMultiplier={1.3} style={s.memoryText}>
                    Ainda não há uma memória ligada a este momento. Quando o Senhor agir, registre aqui: será a primeira.
                  </Text>
                  {onOpenCreateMemory && (
                    <TouchableOpacity
                      onPress={() => {
                        setPhase('hidden');
                        onOpenCreateMemory();
                      }}
                      style={s.fallbackLink}
                      activeOpacity={0.65}
                      accessibilityRole="button"
                      accessibilityLabel="Registrar primeira memória"
                    >
                      <Text maxFontSizeMultiplier={1.3} style={s.fallbackLinkText}>
                        Registrar memória
                      </Text>
                    </TouchableOpacity>
                  )}
                  {fallbackVerse && (
                    <>
                      <Text maxFontSizeMultiplier={1.3} style={s.verseRef}>
                        {fallbackVerse.ref}
                      </Text>
                      <Text maxFontSizeMultiplier={1.3} style={s.verseText}>
                        {fallbackVerse.text}
                      </Text>
                    </>
                  )}
                </>
              )}
              <Text maxFontSizeMultiplier={1.3} style={s.prayer}>
                {ANCORA_PRAYERS[result?.state ?? 'normal']}
              </Text>
            </ScrollView>

            <View style={s.footer}>
              {care.kind === 'confirm' && (
                <View style={s.careBox}>
                  <Text
                    maxFontSizeMultiplier={1.3}
                    style={s.careText}
                    accessibilityLiveRegion="polite"
                  >
                    Avisar {care.name} de que você precisa de cuidado? Nenhum registro seu é enviado.
                  </Text>
                  <View style={s.careActions}>
                    <TouchableOpacity onPress={handleCareSend} style={s.carePrimary} accessibilityRole="button">
                      <Text maxFontSizeMultiplier={1.3} style={s.carePrimaryText}>Enviar sinal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setCare({ kind: 'idle' })}
                      style={s.quietLink}
                      accessibilityRole="button"
                    >
                      <Text maxFontSizeMultiplier={1.3} style={s.quietText}>Cancelar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
              {care.kind === 'sending' && (
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={s.careText}
                  accessibilityLiveRegion="polite"
                >
                  Enviando…
                </Text>
              )}
              {care.kind === 'done' && (
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={s.careText}
                  accessibilityLiveRegion="polite"
                >
                  {care.message}
                </Text>
              )}
              {care.kind === 'acolhimento' && (
                <View style={s.careBox}>
                  <Text
                    maxFontSizeMultiplier={1.3}
                    style={s.careText}
                    accessibilityLiveRegion="polite"
                  >
                    Você não está só. Procure alguém de confiança da sua igreja ou da sua família. O CVV atende de graça, 24 horas, pelo 188.
                  </Text>
                  <TouchableOpacity onPress={callCVV} style={s.carePrimary} accessibilityRole="button" accessibilityLabel="Ligar para o CVV 188">
                    <Feather name="phone" size={14} color={colors.text.onAmber} />
                    <Text maxFontSizeMultiplier={1.3} style={s.carePrimaryText}>Ligar CVV 188</Text>
                  </TouchableOpacity>
                </View>
              )}

              {care.kind === 'idle' && (
                <TouchableOpacity
                  onPress={handleCareLink}
                  style={s.quietLink}
                  activeOpacity={0.6}
                  accessibilityRole="button"
                  accessibilityLabel="Enviar um Sinal de Cuidado ao seu contato"
                >
                  <Text maxFontSizeMultiplier={1.3} style={s.quietText}>
                    Enviar um Sinal de Cuidado
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity onPress={handleClose} style={s.amen} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Amém, fechar">
                <Text maxFontSizeMultiplier={1.3} style={s.amenText}>
                  Amém
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        </View>
      </Animated.View>
    </Modal>
  );
}

function getStyles(colors: ColorTokens, isDark: boolean) {
  const serif = Platform.OS === 'ios' ? 'Georgia' : 'serif';
  const accent = isDark ? colors.amber.DEFAULT : colors.amber.dark;
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.bg.base,
    },
    contentFrame: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    scroll: { flex: 1 },
    questionBody: { flexGrow: 1, justifyContent: 'center', gap: spacing['8'], paddingVertical: spacing['4'] },
    questionTitle: {
      fontFamily: serif,
      fontSize: typography.size['2xl'],
      lineHeight: 36,
      color: colors.text.primary,
      fontWeight: typography.weight.semibold,
    },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['3'] },
    chip: {
      minHeight: 48,
      paddingHorizontal: spacing['5'],
      justifyContent: 'center',
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.border.DEFAULT,
      backgroundColor: colors.bg.surface,
    },
    chipDisabled: { opacity: 0.55 },
    chipText: { fontSize: typography.size.md, color: colors.text.primary },
    quietLink: { alignSelf: 'center', minHeight: 48, paddingHorizontal: spacing['4'], justifyContent: 'center' },
    quietText: { fontSize: typography.size.sm, color: colors.text.secondary },
    fallbackLink: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
    fallbackLinkText: { fontSize: typography.size.base, fontWeight: typography.weight.semibold, color: accent },
    returnBody: { flexGrow: 1, justifyContent: 'center', gap: spacing['5'], paddingVertical: spacing['6'] },
    memoryDate: { fontSize: typography.size.sm, color: colors.text.secondary },
    memoryText: { fontFamily: serif, fontSize: typography.size.lg, lineHeight: 29, color: colors.text.primary },
    verseRef: { fontSize: typography.size.sm, fontWeight: typography.weight.bold, color: accent, marginTop: spacing['2'] },
    verseText: { fontFamily: serif, fontSize: typography.size.md, lineHeight: 26, color: colors.text.primary, fontStyle: 'italic' },
    prayer: { fontSize: typography.size.base, lineHeight: 23, color: colors.text.secondary, marginTop: spacing['4'] },
    footer: { gap: spacing['2'], alignItems: 'center' },
    careBox: { gap: spacing['3'], alignItems: 'center' },
    careText: { fontSize: typography.size.sm, lineHeight: 19, color: colors.text.secondary, textAlign: 'center' },
    careActions: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
    carePrimary: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      minHeight: 48,
      paddingHorizontal: spacing['5'],
      borderRadius: radius.full,
      backgroundColor: accent,
    },
    carePrimaryText: { fontSize: typography.size.sm, fontWeight: typography.weight.bold, color: colors.text.onAmber },
    amen: {
      minHeight: 48,
      alignSelf: 'stretch',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border.DEFAULT,
      backgroundColor: colors.bg.surface,
      marginTop: spacing['2'],
    },
    amenText: { fontSize: typography.size.base, fontWeight: typography.weight.semibold, color: colors.text.primary },
  });
}
