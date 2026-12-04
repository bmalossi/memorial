/**
 * ancoraLogic.ts — Âncora da Fé (lógica pura, sem I/O).
 *
 * Regras de teologia do projeto:
 *  - O usuário diz como está com um toque. Nenhum modelo avalia emoção.
 *  - O JEV só classificou a Conexão Bíblica (jev_category) antes; aqui apenas lemos esse campo.
 *  - Nada é inventado: sem memória elegível, devolve null e a UI usa o fallback.
 *
 * Mapa e orações: versão final aprovada pelo Bruno em 04/12/2026.
 */

import type { AiConnection, JevCategory, MemorialEntry } from './types';

export type AncoraState =
  | 'ansioso'
  | 'com_medo'
  | 'triste'
  | 'cansado'
  | 'tentado'
  | 'indeciso'
  | 'grato'
  | 'em_paz'
  | 'normal';

/** Palavras mostradas na pergunta do dia (Normal é padrão, não opção). Máximo 8, uma tela. */
export const ANCORA_QUESTION_STATES: readonly Exclude<AncoraState, 'normal'>[] = [
  'ansioso',
  'triste',
  'tentado',
  'indeciso',
  'grato',
  'cansado',
  'com_medo',
  'em_paz',
];

export const ANCORA_STATE_LABEL: Record<AncoraState, string> = {
  ansioso: 'ansioso',
  com_medo: 'com medo',
  triste: 'triste',
  cansado: 'cansado',
  tentado: 'tentado',
  indeciso: 'indeciso',
  grato: 'grato',
  em_paz: 'em paz',
  normal: 'Normal',
};

/** Tipo principal e secundário por estado. `null` em Normal = qualquer tipo. */
export const ANCORA_TYPE_MAP: Record<
  AncoraState,
  { primary: JevCategory | null; secondary: JevCategory | null }
> = {
  ansioso: { primary: 'Resposta_de_Oracao', secondary: 'Eco_de_Linguagem' },
  com_medo: { primary: 'Resposta_de_Oracao', secondary: 'Eco_de_Linguagem' },
  triste: { primary: 'Resposta_de_Oracao', secondary: 'Eco_de_Linguagem' },
  cansado: { primary: 'Resposta_de_Oracao', secondary: 'Eco_de_Linguagem' },
  tentado: { primary: 'Contraste_de_Alianca', secondary: 'Resposta_de_Oracao' },
  indeciso: { primary: 'Contraste_de_Alianca', secondary: 'Resposta_de_Oracao' },
  grato: { primary: 'Resposta_de_Oracao', secondary: 'Cumprimento_Profetico' },
  em_paz: { primary: 'Cumprimento_Profetico', secondary: 'Resposta_de_Oracao' },
  normal: { primary: null, secondary: null },
};

/** Orações fixas, texto exato aprovado. Sem IA. */
export const ANCORA_PRAYERS: Record<AncoraState, string> = {
  ansioso: 'Senhor, entrego a Ti o que me inquieta. Guarda meu coração hoje e ensina-me a descansar em Ti.',
  triste: 'Pai, Tu vês minha tristeza. Fica comigo e sustenta-me com a Tua presença.',
  tentado: 'Senhor, fortalece-me onde sou fraco. Mostra-me a saída e dá-me firmeza para tomá-la.',
  indeciso: 'Pai, preciso de direção. Guia meus passos e dá-me paz para seguir o caminho que é Teu.',
  grato: 'Senhor, obrigado por tudo o que fizeste. Que a minha gratidão Te honre hoje.',
  cansado: 'Jesus, estou cansado. Renova as minhas forças e dá descanso à minha alma.',
  com_medo: 'Pai, meu coração teme. Sê o meu refúgio e lembra-me de que estás comigo.',
  em_paz: 'Senhor, obrigado pela Tua paz. Mantém meu coração perto de Ti ao longo do dia.',
  normal: 'Senhor, estou aqui diante de Ti. Conduz o meu dia e mantém-me atento à Tua voz.',
};

/** Texto exato do push diário aprovado. */
export const ANCORA_PUSH_TEXT = 'Já orou hoje? Como você se sente?';
export const ANCORA_PUSH_HOUR = 7;
export const ANCORA_PUSH_MINUTE = 30;

/** Janela sem repetir a mesma memória, e janela do estado Normal. */
export const ANCORA_REPEAT_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Chave do dia pelo fuso local do aparelho (virada à meia-noite local). */
export function localDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface AncoraDayRecord {
  dayKey: string;
  state: AncoraState;
  /** true quando o estado Normal veio de "Agora não" (nada foi escolhido). */
  dismissed: boolean;
  /** Memória entregue no retorno do dia (null = fallback). Ausente enquanto não houve retorno. */
  memoryId?: string | null;
}

/** Pergunta automática: só se hoje ainda não tem registro. */
export function shouldAskToday(record: AncoraDayRecord | null, now: Date = new Date()): boolean {
  return !record || record.dayKey !== localDayKey(now);
}

/** Histórico local: id da memória → ISO de quando foi mostrada na Âncora. */
export type AncoraShownHistory = Record<string, string>;

export function pruneHistory(history: AncoraShownHistory, now: Date = new Date()): AncoraShownHistory {
  const limit = now.getTime() - ANCORA_REPEAT_WINDOW_DAYS * DAY_MS;
  const out: AncoraShownHistory = {};
  for (const [id, iso] of Object.entries(history)) {
    const t = Date.parse(iso);
    if (!Number.isNaN(t) && t >= limit) out[id] = iso;
  }
  return out;
}

export interface AncoraPick {
  entry: MemorialEntry;
  connection: AiConnection;
  type: JevCategory | null;
}

function typeOf(entry: MemorialEntry): Set<JevCategory> {
  const set = new Set<JevCategory>();
  if (entry.jev_category) set.add(entry.jev_category);
  for (const c of entry.ai_connections ?? []) {
    if (c.jev_category) set.add(c.jev_category);
  }
  return set;
}

/** Versículo ligado à memória: conexão do tipo pedido, senão a primeira com texto. Sem texto, sem versículo. */
function connectionFor(entry: MemorialEntry, type: JevCategory | null): AiConnection | null {
  const withText = (entry.ai_connections ?? []).filter((c) => c.verse_text && c.reference);
  if (withText.length === 0) return null;
  if (type) {
    const match = withText.find((c) => c.jev_category === type);
    if (match) return match;
  }
  return withText[0];
}

function createdMs(entry: MemorialEntry): number {
  const t = Date.parse(entry.created_at);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Escolhe a memória do dia. Regra de desempate:
 *  1. memória com o tipo certo (principal, depois secundário, ambos respeitando 30 dias);
 *  2. não mostrada nos últimos 30 dias;
 *  3. entre elas, a menos recentemente mostrada (nunca mostrada vem primeiro);
 *  4. se empatar, a mais recente criada.
 * Normal: qualquer tipo, criada nos últimos 30 dias, a mais recente (também sem repetir em 30 dias).
 * Sem candidata, devolve null (fallback). Nunca inventa memória.
 */
export function pickAnchorMemory(
  state: AncoraState,
  entries: MemorialEntry[],
  history: AncoraShownHistory,
  now: Date = new Date()
): AncoraPick | null {
  const recentShown = pruneHistory(history, now);
  const notRecentlyShown = (e: MemorialEntry) => !(e.id in recentShown);
  const lastShownMs = (e: MemorialEntry) => (e.id in recentShown ? Date.parse(recentShown[e.id]) : -Infinity);

  const rank = (list: MemorialEntry[]) =>
    [...list].sort((a, b) => {
      const byShown = lastShownMs(a) - lastShownMs(b);
      if (byShown !== 0 && !Number.isNaN(byShown)) return byShown;
      return createdMs(b) - createdMs(a);
    });

  if (state === 'normal') {
    const windowStart = now.getTime() - ANCORA_REPEAT_WINDOW_DAYS * DAY_MS;
    const pool = entries.filter(
      (e) => notRecentlyShown(e) && createdMs(e) >= windowStart && connectionFor(e, null) !== null
    );
    // Mais recente criada dentro de 30 dias.
    const top = [...pool].sort((a, b) => createdMs(b) - createdMs(a))[0];
    if (!top) return null;
    return { entry: top, connection: connectionFor(top, null)!, type: null };
  }

  const { primary, secondary } = ANCORA_TYPE_MAP[state];
  for (const type of [primary, secondary]) {
    if (!type) continue;
    const pool = entries.filter(
      (e) => notRecentlyShown(e) && typeOf(e).has(type) && connectionFor(e, type) !== null
    );
    const top = rank(pool)[0];
    if (top) return { entry: top, connection: connectionFor(top, type)!, type };
  }
  return null;
}

/** Data de exibição da memória: "março de 2024". */
export function formatMemoryMonthYear(iso: string): string {
  const meses = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${meses[d.getMonth()]} de ${d.getFullYear()}`;
}
