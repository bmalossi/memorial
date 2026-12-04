/**
 * ancoraStore.ts — persistência local da Âncora da Fé (somente no aparelho, sem sincronizar com servidor).
 * Estado do dia, histórico de memórias mostradas e preferência do push.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MemorialEntry } from './types';
import {
  AncoraDayRecord,
  AncoraPick,
  AncoraShownHistory,
  AncoraState,
  localDayKey,
  pickAnchorMemory,
  pruneHistory,
} from './ancoraLogic';

export const ANCORA_DAY_KEY = '@memorial_ancora_day_v1';
export const ANCORA_HISTORY_KEY = '@memorial_ancora_history_v1';
export const ANCORA_PUSH_PREF_KEY = '@memorial_ancora_push_v1';

export async function getDayRecord(): Promise<AncoraDayRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(ANCORA_DAY_KEY);
    return raw ? (JSON.parse(raw) as AncoraDayRecord) : null;
  } catch {
    return null;
  }
}

async function saveDayRecord(record: AncoraDayRecord): Promise<void> {
  try {
    await AsyncStorage.setItem(ANCORA_DAY_KEY, JSON.stringify(record));
  } catch {}
}

export async function getShownHistory(): Promise<AncoraShownHistory> {
  try {
    const raw = await AsyncStorage.getItem(ANCORA_HISTORY_KEY);
    return raw ? pruneHistory(JSON.parse(raw) as AncoraShownHistory) : {};
  } catch {
    return {};
  }
}

async function markShown(id: string, now: Date): Promise<void> {
  const history = await getShownHistory();
  history[id] = now.toISOString();
  try {
    await AsyncStorage.setItem(ANCORA_HISTORY_KEY, JSON.stringify(pruneHistory(history, now)));
  } catch {}
}

/** "Agora não": grava Normal do dia e não pergunta de novo. Não entrega memória. */
export async function dismissToday(now: Date = new Date()): Promise<AncoraDayRecord> {
  const record: AncoraDayRecord = { dayKey: localDayKey(now), state: 'normal', dismissed: true };
  await saveDayRecord(record);
  return record;
}

export interface AncoraResult {
  state: AncoraState;
  pick: AncoraPick | null; // null = fallback
}

/**
 * Registra o estado escolhido e devolve o retorno. Se o mesmo estado já tem retorno hoje,
 * repete a mesma memória (não consome outra do histórico). Estado novo escolhe de novo.
 */
export async function answerToday(
  state: AncoraState,
  entries: MemorialEntry[],
  now: Date = new Date()
): Promise<AncoraResult> {
  const today = localDayKey(now);
  const current = await getDayRecord();

  if (
    current &&
    current.dayKey === today &&
    !current.dismissed &&
    current.state === state &&
    current.memoryId !== undefined
  ) {
    return { state, pick: resolveStoredPick(state, entries, current.memoryId) };
  }

  const history = await getShownHistory();
  const pick = pickAnchorMemory(state, entries, history, now);
  if (pick) await markShown(pick.entry.id, now);
  await saveDayRecord({
    dayKey: today,
    state,
    dismissed: false,
    memoryId: pick ? pick.entry.id : null,
  });
  return { state, pick };
}

function resolveStoredPick(state: AncoraState, entries: MemorialEntry[], memoryId: string | null | undefined): AncoraPick | null {
  if (!memoryId) return null;
  const entry = entries.find((e) => e.id === memoryId);
  if (!entry) return null;
  // Reconstrói só a conexão (sem consumir histórico): reusa a escolha com histórico vazio restrito à memória.
  return pickAnchorMemory(state, [entry], {});
}

// ─── Preferência do push (padrão: ligado) ────────────────────────────────────

export async function getAncoraPushEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(ANCORA_PUSH_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export async function setAncoraPushEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(ANCORA_PUSH_PREF_KEY, enabled ? '1' : '0');
  } catch {}
}
