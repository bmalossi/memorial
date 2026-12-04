import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ANCORA_PRAYERS,
  ANCORA_PUSH_TEXT,
  ANCORA_QUESTION_STATES,
  ANCORA_TYPE_MAP,
  AncoraState,
  localDayKey,
  pickAnchorMemory,
  pruneHistory,
  shouldAskToday,
} from '../src/lib/ancoraLogic';
import type { JevCategory, MemorialEntry } from '../src/lib/types';

const NOW = new Date('2026-12-04T12:00:00');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();

function mem(id: string, type: JevCategory, createdDays: number, withVerse = true): MemorialEntry {
  return {
    id,
    category: 'testemunho',
    content: `memória ${id}`,
    ai_status: 'done',
    jev_category: type,
    ai_connections: withVerse
      ? [{ reference: 'Salmos 23:1', verse_text: 'O Senhor é o meu pastor', book_slug: 'sl', chapter: 23, verse: 1, jev_category: type }]
      : [],
    created_at: daysAgo(createdDays),
  };
}

describe('Âncora da Fé: mapa e textos aprovados', () => {
  it('tem 8 estados na pergunta e 9 orações (8 + Normal)', () => {
    assert.equal(ANCORA_QUESTION_STATES.length, 8);
    assert.equal(Object.keys(ANCORA_PRAYERS).length, 9);
  });

  it('mapa final de tipos', () => {
    assert.deepEqual(ANCORA_TYPE_MAP.tentado, { primary: 'Contraste_de_Alianca', secondary: 'Resposta_de_Oracao' });
    assert.deepEqual(ANCORA_TYPE_MAP.em_paz, { primary: 'Cumprimento_Profetico', secondary: 'Resposta_de_Oracao' });
    assert.deepEqual(ANCORA_TYPE_MAP.grato, { primary: 'Resposta_de_Oracao', secondary: 'Cumprimento_Profetico' });
    assert.deepEqual(ANCORA_TYPE_MAP.normal, { primary: null, secondary: null });
  });

  it('texto exato do push', () => {
    assert.equal(ANCORA_PUSH_TEXT, 'Já orou hoje? Como você se sente?');
  });
});

describe('Âncora da Fé: pergunta do dia', () => {
  it('pergunta quando não há registro ou o registro é de outro dia', () => {
    assert.equal(shouldAskToday(null, NOW), true);
    assert.equal(shouldAskToday({ dayKey: '2026-12-03', state: 'normal', dismissed: true }, NOW), true);
  });

  it('não pergunta de novo no mesmo dia, nem após "Agora não" (Normal)', () => {
    assert.equal(shouldAskToday({ dayKey: localDayKey(NOW), state: 'normal', dismissed: true }, NOW), false);
    assert.equal(shouldAskToday({ dayKey: localDayKey(NOW), state: 'triste', dismissed: false }, NOW), false);
  });

  it('virada à meia-noite local', () => {
    assert.notEqual(localDayKey(new Date('2026-12-04T23:59:00')), localDayKey(new Date('2026-12-05T00:01:00')));
  });
});

describe('Âncora da Fé: escolha da memória', () => {
  it('cada estado devolve memória ligada ao seu tipo', () => {
    const entries = [
      mem('oracao', 'Resposta_de_Oracao', 100),
      mem('aliança', 'Contraste_de_Alianca', 100),
      mem('profetico', 'Cumprimento_Profetico', 100),
    ];
    assert.equal(pickAnchorMemory('ansioso', entries, {}, NOW)?.entry.id, 'oracao');
    assert.equal(pickAnchorMemory('tentado', entries, {}, NOW)?.entry.id, 'aliança');
    assert.equal(pickAnchorMemory('em_paz', entries, {}, NOW)?.entry.id, 'profetico');
  });

  it('sem memória para o estado devolve null (fallback), nunca inventa', () => {
    assert.equal(pickAnchorMemory('tentado', [mem('x', 'Eco_de_Linguagem', 50)], {}, NOW), null);
    assert.equal(pickAnchorMemory('triste', [], {}, NOW), null);
  });

  it('memória sem versículo ligado não serve', () => {
    assert.equal(pickAnchorMemory('triste', [mem('sem', 'Resposta_de_Oracao', 10, false)], {}, NOW), null);
  });

  it('usa o tipo secundário quando o principal não tem candidata', () => {
    const r = pickAnchorMemory('triste', [mem('eco', 'Eco_de_Linguagem', 10)], {}, NOW);
    assert.equal(r?.entry.id, 'eco');
    assert.equal(r?.type, 'Eco_de_Linguagem');
  });

  it('desempate: a mais recente criada entre as elegíveis', () => {
    const r = pickAnchorMemory('triste', [mem('velha', 'Resposta_de_Oracao', 200), mem('nova', 'Resposta_de_Oracao', 5)], {}, NOW);
    assert.equal(r?.entry.id, 'nova');
  });

  it('não repete a mesma memória em 30 dias, e volta a servir depois', () => {
    const entries = [mem('a', 'Resposta_de_Oracao', 5), mem('b', 'Resposta_de_Oracao', 90)];
    const h1 = { a: daysAgo(1) };
    assert.equal(pickAnchorMemory('triste', entries, h1, NOW)?.entry.id, 'b');
    const h2 = { a: daysAgo(1), b: daysAgo(2) };
    assert.equal(pickAnchorMemory('triste', entries, h2, NOW), null);
    const h3 = { a: daysAgo(31) };
    assert.equal(pickAnchorMemory('triste', entries, h3, NOW)?.entry.id, 'a');
  });

  it('o tipo secundário também respeita os 30 dias', () => {
    const entries = [mem('eco', 'Eco_de_Linguagem', 10)];
    assert.equal(pickAnchorMemory('triste', entries, { eco: daysAgo(3) }, NOW), null);
  });

  it('mesmo estado em dias seguidos varia dentro da regra', () => {
    const entries = [mem('a', 'Resposta_de_Oracao', 5), mem('b', 'Resposta_de_Oracao', 9), mem('c', 'Resposta_de_Oracao', 20)];
    const history: Record<string, string> = {};
    const seen: string[] = [];
    for (let day = 0; day < 3; day++) {
      const now = new Date(NOW.getTime() + day * 86400000);
      const r = pickAnchorMemory('ansioso', entries, history, now)!;
      history[r.entry.id] = now.toISOString();
      seen.push(r.entry.id);
    }
    assert.deepEqual(seen, ['a', 'b', 'c']);
  });

  it('Normal: qualquer tipo, mais recente criada dentro de 30 dias', () => {
    const entries = [mem('velha', 'Eco_de_Linguagem', 60), mem('meio', 'Cumprimento_Profetico', 20), mem('nova', 'Resposta_de_Oracao', 3)];
    assert.equal(pickAnchorMemory('normal', entries, {}, NOW)?.entry.id, 'nova');
    assert.equal(pickAnchorMemory('normal', [mem('velha', 'Eco_de_Linguagem', 60)], {}, NOW), null);
    assert.equal(pickAnchorMemory('normal', entries, { nova: daysAgo(2) }, NOW)?.entry.id, 'meio');
  });

  it('poda histórico além de 30 dias', () => {
    const pruned = pruneHistory({ a: daysAgo(31), b: daysAgo(5) }, NOW);
    assert.deepEqual(Object.keys(pruned), ['b']);
  });
});

describe('Âncora da Fé: invariantes de teologia e privacidade (código-fonte)', () => {
  const gate = readFileSync('src/components/memorial/AncoraGate.tsx', 'utf8');
  const logic = readFileSync('src/lib/ancoraLogic.ts', 'utf8');
  const store = readFileSync('src/lib/ancoraStore.ts', 'utf8');

  it('o JEV não recebe nem decide nada sobre o estado do usuário', () => {
    for (const src of [gate, logic, store]) {
      assert.equal(/classifierJEV|classifyPastoralIntent|evaluateCareTriage/.test(src), false);
    }
  });

  it('Sinal de Cuidado sai sem noteId (nunca leva registro)', () => {
    assert.match(gate, /sendPastoralCareSignal\(\{ noteId: null \}\)/);
  });

  it('Acolhimento Pessoal/CVV só depois do toque no link, nunca no retorno inicial', () => {
    const idx = gate.indexOf("kind: 'acolhimento'");
    const firstCvv = gate.indexOf('CVV 188');
    assert.ok(idx > -1 && firstCvv > -1);
    assert.match(gate, /care\.kind === 'acolhimento' &&/);
  });

  it('estado e histórico ficam só no aparelho (sem Supabase)', () => {
    assert.equal(/supabase/i.test(store), false);
  });

  it('handleDismiss ("Agora não") não pede permissão de notificação', () => {
    const match = gate.match(/const handleDismiss = async \(\) => \{[\s\S]*?\n  \};/);
    assert.ok(match, 'handleDismiss deve existir em AncoraGate.tsx');
    assert.equal(/ensurePush|requestNotificationPermission/.test(match[0]), false);
  });

  it('ensurePush verifica getAncoraPushEnabled() antes de requestNotificationPermission()', () => {
    const match = gate.match(/const ensurePush = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[\]\);/);
    assert.ok(match, 'ensurePush deve existir em AncoraGate.tsx');
    const body = match[0];
    const prefIdx = body.indexOf('getAncoraPushEnabled()');
    const reqIdx = body.indexOf('requestNotificationPermission()');
    assert.ok(prefIdx > -1 && reqIdx > -1 && prefIdx < reqIdx);
  });

  it('fallback expõe link discreto conectado a onOpenCreateMemory', () => {
    assert.match(gate, /onOpenCreateMemory && \(/);
    assert.match(gate, /onOpenCreateMemory\(\);/);
    assert.match(gate, /Registrar memória/);
  });
});
