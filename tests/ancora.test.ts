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
import { lightColors, darkColors } from '../src/theme/tokens';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = hexToRgb(hex).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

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

  it('usa Modal nativo com onRequestClose={handleHardwareBack} e importantForAccessibility="yes"', () => {
    assert.match(gate, /<Modal[\s\S]*onRequestClose=\{handleHardwareBack\}/);
    assert.match(gate, /importantForAccessibility="yes"/);
  });

  it('handlePick possui trava contra toque duplo (pickingRef.current)', () => {
    const match = gate.match(/const handlePick = async \(state: AncoraState\) => \{[\s\S]*?\n  \};/);
    assert.ok(match, 'handlePick deve existir em AncoraGate.tsx');
    assert.match(match[0], /if \(pickingRef\.current\) return;/);
    assert.match(match[0], /pickingRef\.current = true;/);
    assert.match(match[0], /pickingRef\.current = false;/);
  });

  it('avisos do Sinal de Cuidado anunciam mudanças com accessibilityLiveRegion="polite"', () => {
    const matches = gate.match(/accessibilityLiveRegion="polite"/g) ?? [];
    assert.equal(matches.length, 4);
  });

  it('Switch de Pergunta da manhã em PerfilScreen possui accessibilityLabel', () => {
    const perfil = readFileSync('src/screens/main/PerfilScreen.tsx', 'utf8');
    assert.match(perfil, /accessibilityLabel="Pergunta da manhã, aviso às 7h30"/);
  });

  it('adapta para tablets, dobráveis e paisagem com ScrollView na pergunta, insets horizontais e maxWidth 560', () => {
    assert.match(gate, /paddingLeft:\s*insets\.left/);
    assert.match(gate, /paddingRight:\s*insets\.right/);
    assert.match(gate, /maxWidth:\s*560/);
    assert.match(gate, /<ScrollView[\s\S]*?contentContainerStyle=\{s\.questionBody\}/);
  });

  it('usa amber.dark no tema claro para fallbackLinkText, verseRef e carePrimary com contraste >= 4,5:1', () => {
    assert.match(gate, /const accent = isDark \? colors\.amber\.DEFAULT : colors\.amber\.dark;/);
    assert.match(gate, /fallbackLinkText:[^}]*color:\s*accent/);
    assert.match(gate, /verseRef:[^}]*color:\s*accent/);
    assert.match(gate, /carePrimary:[\s\S]*?backgroundColor:\s*accent/);

    const lightTextContrast = contrastRatio(lightColors.amber.dark, lightColors.bg.base);
    const lightBtnContrast = contrastRatio(lightColors.text.onAmber, lightColors.amber.dark);
    const darkTextContrast = contrastRatio(darkColors.amber.DEFAULT, darkColors.bg.base);
    assert.ok(lightTextContrast >= 4.5, `Esperado >= 4.5, obtido ${lightTextContrast.toFixed(2)}`);
    assert.ok(lightBtnContrast >= 4.5, `Esperado >= 4.5, obtido ${lightBtnContrast.toFixed(2)}`);
    assert.ok(darkTextContrast >= 4.5, `Esperado >= 4.5, obtido ${darkTextContrast.toFixed(2)}`);
  });

  it('padroniza maxFontSizeMultiplier={1.3} e migra todos os fontSize literais para typography.size', () => {
    assert.equal(/fontSize:\s*\d+/.test(gate), false, 'Não deve haver fontSize numérico literal em AncoraGate.tsx');
    const textTags = gate.match(/<Text[\s\S]*?>/g) ?? [];
    assert.ok(textTags.length > 0);
    for (const tag of textTags) {
      assert.match(tag, /maxFontSizeMultiplier=\{1\.3\}/);
    }
  });

  it('botão da Âncora na Linha Sagrada tem hitSlop de 6px e PerfilScreen usa ConfirmModal (setSyncInfoModal) na permissão negada', () => {
    const linha = readFileSync('src/screens/main/LinhasagradaScreen.tsx', 'utf8');
    const ancoraBtnMatch = linha.match(/onPress=\{\(\) => openAncora\('icon'\)\}[\s\S]*?accessibilityRole="button"/);
    assert.ok(ancoraBtnMatch, 'Botão da Âncora deve existir em LinhasagradaScreen.tsx');
    assert.match(ancoraBtnMatch[0], /hitSlop=\{\{\s*top:\s*6,\s*bottom:\s*6,\s*left:\s*6,\s*right:\s*6\s*\}\}/);

    const perfil = readFileSync('src/screens/main/PerfilScreen.tsx', 'utf8');
    const toggleMatch = perfil.match(/const handleToggleAncoraPush = async \(val: boolean\) => \{[\s\S]*?\n  \};/);
    assert.ok(toggleMatch, 'handleToggleAncoraPush deve existir em PerfilScreen.tsx');
    assert.match(toggleMatch[0], /setSyncInfoModal\(/);
    assert.equal(/Alert\.alert/.test(toggleMatch[0]), false);
  });
});
