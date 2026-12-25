// Brazilian Portuguese store listing (App Store pt-BR, Play pt-BR). A native
// rewrite, not a translation; feature names follow
// apps/web/messages/pt.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "Para adultos com a idade mínima para beber. Beba com moderação.";

const description = `O Cocktailist ajuda você a fazer drinks com o que já tem.

Conte o que tem no seu bar e ele mostra os coquetéis que você pode fazer agora, e também os que estão a só um ou dois ingredientes de distância. Quando nada combinar, peça ideias de drinks com IA a partir da sua despensa: uma receita nova pensada para as garrafas que você tem.

O QUE VOCÊ PODE FAZER
• Despensa: adicione seus destilados, mixers e guarnições uma vez só, e cada receita mostra o que você tem e o que falta.
• Ideias de drinks: veja o que dá para fazer hoje e receba ideias de drinks com IA para o resto.
• Buscar: encontre coquetéis e mocktails clássicos e modernos por nome ou ingrediente, com medidas e modo de preparo claros.
• Favoritos e lista de compras: salve os drinks que você ama e mantenha uma lista do que comprar.
• Drinks populares por região: veja o que as pessoas pedem pelo mundo.
• Aprender e quizzes: guias curtos sobre destilados, vinho, cerveja e utensílios de bar, com quizzes para testar o que você sabe.

PARA ANFITRIÕES E BARTENDERS
• Receitas em quantidade: ajuste uma receita para uma festa ou uma jarra, com a diluição já calculada.
• Modo bartender: busca rápida e coquetéis fixados para os turnos mais movimentados, além de um cardápio compartilhado com a equipe do seu bar.

COMECE SEM CRIAR CONTA
Abra o app e comece a preparar. Entre na conta quando quiser levar sua despensa e seus favoritos com você, ou compartilhar o cardápio do bar com a sua equipe.

O Cocktailist é gratuito, sem compras no app e sem anúncios.

${ageLine}`;

export const pt: StoreListing = {
  locale: "pt",
  ageLine,
  releaseNotes:
    "Boas-vindas ao Cocktailist. Conte o que tem no seu bar, veja o que dá para fazer e receba ideias de drinks com IA para o resto. Obrigado por estar aqui desde o começo.",
  appStore: {
    locale: "pt-BR",
    name: "Cocktailist: Drinks e receitas",
    subtitle: "Faça drinks com o que você tem",
    keywords: [
      "coquetel",
      "mocktail",
      "bartender",
      "mixologia",
      "bebida",
      "ingrediente",
      "gin",
      "vodka",
      "rum",
      "cachaça",
      "caipirinha",
      "tequila",
    ],
    promotionalText:
      "Conte ao Cocktailist o que tem no seu bar e veja os drinks que dá para fazer hoje. Nada combina? Peça ideias de drinks com IA a partir da sua despensa.",
    description,
  },
  play: {
    locale: "pt-BR",
    title: "Cocktailist: Drinks e receitas",
    shortDescription:
      "Faça drinks com o que você tem e peça ideias de drinks com IA da sua despensa.",
    fullDescription: description,
  },
  screenshots: {
    captions: [
      "Veja o que dá para fazer hoje",
      "Ideias de drinks com IA",
      "Receitas clássicas, passo a passo",
      "Busque por nome ou ingrediente",
      "Ajuste uma receita para a festa",
      "Conheça destilados, vinhos e utensílios",
    ],
    featureGraphicLine: "Faça drinks com o que você tem",
  },
};
