// Brazilian Portuguese store listing (App Store pt-BR, Play pt-BR). A native
// rewrite, not a translation; feature names follow
// apps/web/messages/pt.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "Para adultos com a idade mínima para beber. Beba com moderação.";

const description = `Faça drinks com o que você já tem. Conte ao Cocktailist o que tem no seu bar e ele mostra todos os coquetéis que você pode fazer agora, e também os que estão a uma garrafa de distância.

SUA DESPENSA EM PRIMEIRO LUGAR
Adicione suas garrafas, mixers e ingredientes frescos uma vez só. O Cocktailist compara tudo com cada receita, para você parar de procurar drinks que não dá para fazer hoje.

IDEIAS DE DRINKS COM IA A PARTIR DA SUA DESPENSA
Nada no catálogo combina com o que você tem? Peça ideias de drinks e receba receitas originais feitas só com os ingredientes da sua prateleira.

RECEITAS DE COQUETÉIS E MOCKTAILS
Busque clássicos e drinks modernos por nome, destilado ou ingrediente. Cada receita traz medidas claras, modo de preparo, copo e guarnição. Salve seus favoritos e mande os ingredientes que faltam direto para a lista de compras.

APRENDER E QUIZZES
Artigos curtos sobre técnicas, destilados e o básico do bar, com quizzes para testar o que você aprendeu.

PARA ANFITRIÕES E BARTENDERS
Faça qualquer receita em quantidade para uma festa, com a diluição já calculada. O Modo bartender oferece busca rápida e uma lista de receitas compartilhada para o bar onde você trabalha.

Entrar na conta é opcional. Visitantes têm o app completo, e ao entrar sua despensa e seus favoritos ficam sincronizados entre aparelhos. O Cocktailist é gratuito, sem anúncios e sem compras no app.

${ageLine}`;

export const pt: StoreListing = {
  locale: "pt",
  ageLine,
  releaseNotes:
    "Boas-vindas ao Cocktailist. Conte o que tem no seu bar, veja o que dá para fazer agora e receba ideias de drinks com IA para o resto. Saúde!",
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
      "Conte ao Cocktailist o que tem no seu bar e veja o que dá para fazer agora. Faltou algo? Peça ideias de drinks com IA a partir da sua despensa.",
    description,
  },
  play: {
    locale: "pt-BR",
    title: "Cocktailist: Drinks e receitas",
    shortDescription: "Faça drinks com o que você já tem e peça ideias de drinks com IA.",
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
