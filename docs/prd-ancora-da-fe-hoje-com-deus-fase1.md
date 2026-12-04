# PRD Fase 1: Memorial indispensável

Status: decisões do Bruno em 04/12/2026. Âncora da Fé, Hoje com Deus, Captura em 10 segundos e Cartão Ebenézer aprovados. Pergunte à sua história adiado por enquanto. Rascunho para implementação no Antigravity, sem código neste documento.
Data: 02/12/2026, atualizado em 04/12/2026.
Origem: pedido do Bruno no chat do Memorial em 02/12/2026, para tornar o Memorial indispensável para todo cristão, com base no que o app já tem e faz.
Base verificada: clone local em `~/workspace/memorial`, último commit `6f0dc18`, de 10/11/2026. O estado atual no Antigravity pode estar à frente. Confirmar os arquivos citados antes de implementar.

## Visão em uma frase

O Memorial deixa de ser um arquivo que se visita quando se lembra e passa a ser o lugar que o cristão procura de manhã e na hora da dor, porque só ele devolve a prova da própria vida dele com Deus, na hora exata em que ele precisa dela.

## Teste de indispensável

Se o Memorial sumisse amanhã, o que o cristão perderia que YouVersion, Glorify ou Hallow não repõem? A resposta da Fase 1: a memória dele, com o versículo ligado a ela, entregue no momento certo. Todo o resto é apoio a essa resposta.

## Escopo aprovado pelo Bruno em 04/12/2026

Ordem de implementação. Fase 1: Âncora da Fé como piloto, depois Hoje com Deus em 60 segundos. Fase 2: Captura em 10 segundos e Cartão Ebenézer com Seu Ano com Deus, os dois como funções silenciosas de fundo, sem poluir o app com mais telas. Pergunte à sua história fica fora por enquanto, porque o app já tem muitas funcionalidades.

Princípio do Bruno para as novidades, dito em 04/12/2026: ele quer novidades que trabalhem em segundo plano e entreguem valor ao usuário, sem poluir o app com mais funcionalidades visíveis.

## 1. Âncora da Fé

### O que é

Decisão do Bruno em 04/12/2026: a Âncora não é um botão que precisa ser clicado para aparecer. Ao abrir o app, uma vez por dia, o Memorial já pergunta como o usuário está, em uma palavra, sem digitar e sem explicar. Se ele ignorar ou dispensar, o estado do dia fica como Normal, e o app não pergunta de novo naquele dia. O app devolve só três coisas: uma memória dele, um versículo ligado a ela e uma oração curta. Abaixo, uma opção discreta de enviar um Sinal de Cuidado ao contato dele, como o Atalaia já faz.

Também todos os dias o app envia um push com o texto do Bruno: "Já orou hoje? Como você se sente?" O push abre o app na pergunta do dia. O texto é genérico e não expõe conteúdo de memória na tela de bloqueio. Horário confirmado pelo Bruno em 04/12/2026: 7h30, antes da meditação das 8h. O mesmo horário vale para o cartão da manhã do Hoje com Deus, salvo decisão diferente no brief do `shape`.

Exemplo de retorno: "Em março de 2024 você registrou que Deus proveu quando não havia saída. Salmos 23, 1. O Senhor é o meu pastor, nada me faltará."

### Fluxo

1. O usuário abre o app pela primeira vez no dia. O app mostra a pergunta do dia, com as palavras de estado, em uma tela só, sem campo de texto.
2. O usuário toca em uma palavra, ou dispensa. Se dispensar, o estado do dia fica como Normal e a pergunta não reaparece naquele dia.
3. O app escolhe uma memória dele ligada a esse estado, com a Conexão Bíblica já registrada, e mostra memória, versículo e oração curta.
4. Se houver Contato de Cuidado ativo, o app mostra a opção de enviar um Sinal de Cuidado, só se o usuário tocar. Se não houver contato, mostra o Acolhimento Pessoal, com o CVV 188, como o Atalaia já faz.
5. Se não houver memória ligada a esse estado, o app não inventa nenhuma. Mostra um versículo e convida a registrar a primeira memória daquele tema.
6. O usuário pode abrir a Âncora de novo no mesmo dia pela Linha Sagrada ou pela aba Bíblia, sem esperar o dia seguinte. A pergunta automática ao abrir é só uma vez por dia.

### Regras que protegem a teologia do projeto

1. O usuário diz como está com um toque. Nenhum modelo avalia a emoção dele.
2. O JEV só classifica a Conexão Bíblica, nos tipos que já existem (`Cumprimento_Profetico`, `Eco_de_Linguagem`, `Contraste_de_Alianca`, `Resposta_de_Oracao`), como define o `CONTEXT.md`. O JEV nunca participa do Atalaia e nunca faz análise de estado emocional.
3. A Triagem de Cuidado continua sendo a análise interna que decide se cabe oferecer o Sinal de Cuidado. O resultado dela nunca aparece como diagnóstico.
4. Nada do conteúdo do registro vai para o pastor. O Sinal de Cuidado é mínimo e só sai por ação explícita do usuário.
5. Nenhum texto do app soa como revelação ou como conselho pastoral. É acolhimento, no vocabulário que o Memorial já usa.

### O que já existe e pode ser reutilizado

Verificado no clone de 10/11/2026, confirmar no estado atual antes de implementar.

1. `src/lib/memorialStore.ts`, com `fetchUserMemorials` e `markPrayerAnsweredInSupabase`.
2. `src/lib/classifierJEV.ts`, com a classificação tipológica das Conexões Bíblicas.
3. `src/components/memorial/PastoralCareActionBanner.tsx` e o fluxo do Atalaia, com Sinal de Cuidado e Acolhimento Pessoal.
4. `src/screens/main/LinhasagradaScreen.tsx` e `src/screens/main/BibliaScreen.tsx`, como superfícies do botão.
5. `src/lib/notificationService.ts`, com `expo-notifications` já instalado, caso a Âncora ganhe um atalho por notificação no futuro. Não é obrigatório na primeira versão.

### Trabalho novo

1. A camada de escolha da memória certa na hora certa, por estado e por Conexão Bíblica, com regra de desempate e com o limite de não repetir a mesma memória em 30 dias, confirmado pelo Bruno em 04/12/2026.
2. A tela da Âncora, com as palavras de estado, o retorno em três partes e a opção discreta do Sinal de Cuidado.
3. O caminho de fallback, quando não há memória para aquele estado.

### Critérios de aceite

1. Ao abrir o app pela primeira vez no dia, a pergunta do dia aparece, e do estado escolhido ao retorno, no máximo 2 toques, sem digitar nada.
2. Se o usuário dispensar a pergunta, o estado do dia fica como Normal e a pergunta não reaparece naquele dia.
3. O push diário chega com o texto exato "Já orou hoje? Como você se sente?", sem expor conteúdo de memória na tela de bloqueio, e abre o app na pergunta do dia. O push pode ser desligado sem perder a pergunta dentro do app.
4. O retorno sempre traz uma memória real do usuário, com data, ou o fallback previsto. Nunca traz memória inventada.
5. O Sinal de Cuidado só é enviado por toque explícito e nunca leva conteúdo do registro.
6. Sem Contato de Cuidado ativo, o usuário vê o Acolhimento Pessoal com o CVV 188.
7. O JEV não recebe e não decide nada sobre o estado emocional do usuário.

### Plano de teste

1. Usuário com memórias em vários estados, cada estado devolve uma memória ligada a ele.
2. Usuário sem memória para o estado escolhido, vê o fallback e o convite para registrar.
3. Usuário sem Contato de Cuidado, vê o Acolhimento Pessoal e nenhum envio acontece.
4. Usuário com contato ativo, toca em enviar e só o Sinal de Cuidado mínimo sai, sem conteúdo do registro.
5. Repetir o mesmo estado em dias seguidos, a memória devolvida varia dentro da regra de intervalo.

## 2. Hoje com Deus em 60 segundos

### O que é

O cartão da manhã do Memorial, pessoal e curto. "Há 2 anos, neste dia, você registrou..." mais um versículo, mais uma oração ainda aberta da lista dele, mais um passo pequeno para hoje. Dura 60 segundos, sem feed e sem rolagem infinita.

### Fluxo

1. De manhã, às 7h30, o app mostra o cartão Hoje com Deus.
2. O cartão traz uma memória deste mesmo dia em anos anteriores, o versículo ligado a ela, uma oração em aberto e um passo pequeno para hoje.
3. O usuário pode tocar na memória para abrir o registro completo, marcar a oração como respondida ou dispensar o cartão.
4. Se não houver memória neste dia em nenhum ano, o cartão traz um versículo e uma oração em aberto, sem inventar memória.

### Regras

1. O texto da notificação, se houver, é genérico e não expõe conteúdo da memória na tela de bloqueio. O conteúdo só aparece dentro do app.
2. O cartão é opt-in na prática, com o usuário podendo desligar a notificação da manhã sem perder o cartão dentro do app.
3. A oração marcada como respondida usa o `markPrayerAnsweredInSupabase` que já existe.

### O que já existe e pode ser reutilizado

1. `src/lib/memorialStore.ts`, com `fetchUserMemorials` e `markPrayerAnsweredInSupabase`.
2. `src/lib/notificationService.ts`, com `expo-notifications` já instalado (`expo-notifications ~57.0.21` no `package.json`).
3. `src/lib/bibleData.ts` e o `chapterNotebookAdapter.ts`, para a leitura do versículo ligado à memória.

### Trabalho novo

1. A consulta por data, memórias deste mesmo dia em anos anteriores, a partir de `fetchUserMemorials`. Não foi encontrada uma consulta pronta por data no clone de 10/11/2026.
2. O cartão da manhã, com as quatro partes e com o botão de marcar a oração como respondida.
3. A regra de repetição: um cartão dispensado só pode reaparecer no dia seguinte, confirmado pelo Bruno em 04/12/2026.

### Critérios de aceite

1. O cartão abre em até 60 segundos de leitura, sem rolagem longa.
2. A memória mostrada é sempre deste mesmo dia em algum ano anterior, com data visível, ou o fallback previsto.
3. Marcar a oração como respondida funciona e fica registrado.
4. A notificação da manhã, se ligada, nunca mostra texto da memória na tela de bloqueio.

### Plano de teste

1. Usuário com memória neste dia em ano anterior, o cartão mostra essa memória e o versículo certo.
2. Usuário sem memória neste dia, vê o fallback sem memória inventada.
3. Marcar a oração como respondida e conferir o registro.
4. Dispensar o cartão e conferir que ele não reaparece antes do dia seguinte.
5. Notificação da manhã com o telefone bloqueado, conferir que o texto é genérico.

## 3. Captura em 10 segundos, Fase 2

Aprovado pelo Bruno em 04/12/2026, para implementar depois da Fase 1, se for possível tecnicamente.

### O que é

Registrar uma memória em 10 segundos, fora do fluxo completo do app, sem abrir telas e sem preencher campos. O usuário fala ou digita uma frase curta, o app guarda como rascunho de memória, e a Conexão Bíblica e o resto do registro acontecem depois, dentro do app, quando ele quiser completar.

### Regras

1. Nada de tela nova visível no app principal. A captura é um atalho, e o trabalho pesado fica em segundo plano.
2. Nenhuma memória é inventada ou completada sozinha. O que foi capturado fica como rascunho, com a frase exata do usuário, até ele revisar.
3. A transcrição de voz, se usada, reutiliza o serviço que já existe no app, com o fallback que já existe. Nada de novo para gravar áudio fora do que o app já faz.

### Critérios de aceite

1. Da intenção ao rascunho salvo, no máximo 10 segundos.
2. O rascunho aparece dentro do app para completar, com a frase exata do usuário.
3. Nenhum rascunho vira memória publicada sem revisão do usuário.

Detalhe do atalho, Android e iOS, e do lugar exato onde o rascunho aparece, a definir no brief do `shape`, com o Antigravity.

## 4. Cartão Ebenézer com Seu Ano com Deus, Fase 2

Aprovado pelo Bruno em 04/12/2026. Motivo dele: é uma função silenciosa, não vai poluir o app com mais funcionalidades, mas vai trabalhar ao fundo.

### O que é

Em segundo plano, sem tela nova e sem botão novo, o app monta o Cartão Ebenézer: marcos da caminhada com Deus ao longo do ano, a partir das memórias que o usuário já registrou. No fim do ano, isso vira o Seu Ano com Deus, um resumo pessoal do ano, só com memórias reais dele, com versículos ligados a elas.

### Regras

1. Nada de tela nova no app principal. O cartão aparece no lugar que já existe para esse tipo de resumo, a definir no brief do `shape`, e o resumo anual chega como cartão, não como feed.
2. Só memórias reais do usuário, com data. Nada inventado, nada gerado como devocional.
3. Nada privado sai do aparelho sem revisão do usuário. Compartilhar é ação explícita dele, depois de ver o cartão completo.

### Critérios de aceite

1. O cartão mostra só marcos reais, com data e versículo ligado, ou não mostra nada naquele período.
2. O resumo anual é pessoal e pode ser revisado antes de compartilhar.
3. Nenhuma funcionalidade nova aparece na navegação principal por causa disso.

## Relação com o trabalho em andamento na aba Bíblia

A mudança da aba Bíblia para abrir a lista de livros, em vez de abrir direto em Salmos 23, é um trabalho separado, já em andamento com a skill impeccable. A Âncora só precisa de um botão na aba Bíblia, qualquer que seja a tela de entrada. Não juntar os dois trabalhos no mesmo escopo. O estado inicial fixo em `src/screens/main/BibliaScreen.tsx` (`currentBookSlug` igual a `sl`, `currentChapter` igual a 23) pertence àquele trabalho, não a este.

## O que não construir nesta fase

Plano de leitura genérico, devocional gerado por IA, comunidade com feed e chat que responde como pastor. Tudo isso outros apps fazem melhor e tudo isso trai a tese do projeto. A tecnologia tem que desaparecer, o pastor não pode ser substituído e a Palavra fica no centro, com a história do usuário como nota, subordinada.

Pergunte à sua história fica fora por decisão do Bruno em 04/12/2026, não por enquanto, porque o app já tem muitas funcionalidades. Não entra na Fase 1 nem na Fase 2.

## Como saber se virou indispensável

1. Quantos abrem de manhã 5 dias por semana.
2. Quantos usam a Âncora por mês.
3. Quantas memórias por usuário por mês.
4. Quantas orações são marcadas como respondidas.
5. Na Fase 3, quantos cartões são compartilhados a cada 100 memórias.

Telemetria segue a regra do projeto, cega e sem identificador do usuário, como define o ADR 0001.

## Decisões confirmadas pelo Bruno em 04/12/2026

Decidido: Âncora primeiro como piloto, Hoje com Deus em seguida, Captura e Cartão Ebenézer depois, Pergunte à sua história fora por enquanto. Push diário da Âncora aprovado, com o texto "Já orou hoje? Como você se sente?".

As 4 sugestões pendentes foram confirmadas pelo Bruno em 04/12/2026:

1. Horário do push diário e do cartão da manhã: 7h30, antes da meditação das 8h.
2. Lista inicial de palavras de estado da Âncora: ansioso, triste, tentado, indeciso, grato, cansado, com medo, em paz, mais Normal como padrão quando ignorado. No máximo 8, em uma tela só.
3. Intervalo sem repetir a mesma memória na Âncora: 30 dias.
4. Tempo até um cartão dispensado do Hoje com Deus poder reaparecer: só no dia seguinte.

Não há mais decisão pendente neste PRD. O próximo passo é colar o prompt abaixo no Antigravity 2.0.

## Prompt pronto para o Antigravity

Colar no Antigravity 2.0. O fluxo segue o combinado, `shape` primeiro, confirmar o brief, depois implementar com a mesma skill.

```
Use a skill impeccable, do repositório bmalossi/impeccable.

/impeccable shape Memorial, Âncora da Fé como piloto, Hoje com Deus em seguida, depois Captura em 10 segundos e Cartão Ebenézer

Documento de produto: docs/prd-ancora-da-fe-hoje-com-deus-fase1.md, neste repositório.
Decisões do Bruno em 04/12/2026: Âncora aprovada com mudança, Hoje com Deus aprovado, Captura aprovado, Pergunte à sua história fora por enquanto, Cartão Ebenézer aprovado como função silenciosa de fundo.
Âncora, mudança principal: ao abrir o app pela primeira vez no dia, o app já pergunta como o usuário está, uma vez por dia, sem botão para clicar. Se ignorado, o estado do dia fica Normal, sem perguntar de novo naquele dia. Push diário com o texto exato "Já orou hoje? Como você se sente?", que abre o app na pergunta do dia.
Objetivo: tornar o Memorial indispensável com esses usos, sem mudar memórias, Atalaia ou as outras abas fora do escopo, e sem poluir o app com mais funcionalidades visíveis. As novidades da Fase 2 trabalham em segundo plano.
Regras: o usuário diz como está com um toque, o JEV só classifica a Conexão Bíblica e nunca avalia emoção, a Triagem de Cuidado nunca aparece como diagnóstico, o Sinal de Cuidado só sai por toque explícito e nunca leva conteúdo do registro, sem memória inventada, com fallback quando não há memória para o estado ou para o dia.
Reutilizar: memorialStore.ts (fetchUserMemorials, markPrayerAnsweredInSupabase), classifierJEV.ts, PastoralCareActionBanner.tsx e o fluxo do Atalaia, notificationService.ts com expo-notifications, bibleData.ts.
Não juntar com a mudança da aba Bíblia para a lista de livros, que é outro trabalho.
Depois que eu confirmar o brief, implemente a Âncora primeiro, com os critérios de aceite e o plano de teste do documento.
```

## Alinhamento pré-lançamento (fora da Fase 1)

- **Lembrete Diário de Fé (`src/lib/notificationService.ts` — `generateDailyMemorialReminder`):** ainda exibe trecho de memória na tela de bloqueio. Alinhar antes do lançamento para usar texto genérico, seguindo a mesma regra da Âncora da Fé e do Hoje com Deus.
