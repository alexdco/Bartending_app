// French store listing (App Store fr-FR, Play fr-FR). A native rewrite, not a
// translation; feature names follow apps/web/messages/fr.json, and the age
// line carries the usual French health mention. Spec 0057.
import type { StoreListing } from "./types";

const ageLine =
  "Réservé aux adultes ayant l’âge légal pour consommer de l’alcool. L’abus d’alcool est dangereux pour la santé, à consommer avec modération.";

const description = `Préparez des cocktails avec ce que vous avez déjà. Dites à Cocktailist ce qu’il y a dans votre bar : il vous montre tous les cocktails réalisables tout de suite, et ceux auxquels il ne manque qu’une bouteille.

VOTRE GARDE-MANGER D’ABORD
Ajoutez une fois vos bouteilles, vos softs et vos ingrédients frais. Cocktailist les compare à chaque recette, pour ne plus faire défiler des cocktails impossibles à préparer ce soir.

DES IDÉES DE COCKTAILS PAR IA, À PARTIR DE VOTRE GARDE-MANGER
Rien dans le catalogue ne correspond à ce que vous avez ? Demandez des idées de cocktails et recevez des recettes originales, préparées uniquement avec les ingrédients de vos étagères.

RECETTES DE COCKTAILS ET DE MOCKTAILS
Cherchez les classiques et les créations modernes par nom, alcool ou ingrédient. Chaque recette indique des doses claires, les étapes, le verre et la garniture. Enregistrez vos favoris et envoyez les ingrédients manquants directement dans votre liste de courses.

APPRENDRE ET QUIZ
De courts articles sur les techniques, les spiritueux et les bases du bar, avec des quiz pour vérifier ce que vous avez retenu.

POUR LES HÔTES ET LES BARMANS
Préparez n’importe quelle recette en grande quantité pour une fête, dilution comprise. Le mode barman offre une recherche rapide et une liste de recettes partagée pour le bar où vous travaillez.

La connexion est facultative. Les invités ont accès à toute l’app, et la connexion synchronise votre garde-manger et vos favoris entre vos appareils. Cocktailist est gratuit, sans publicité ni achat intégré.

${ageLine}`;

export const fr: StoreListing = {
  locale: "fr",
  ageLine,
  releaseNotes:
    "Bienvenue dans Cocktailist. Dites-lui ce qu’il y a dans votre bar, découvrez ce que vous pouvez préparer tout de suite et obtenez des idées de cocktails par IA pour le reste. Santé !",
  appStore: {
    locale: "fr-FR",
    name: "Cocktailist : Cocktails maison",
    subtitle: "Mixez avec ce que vous avez",
    keywords: [
      "recette",
      "mocktail",
      "barman",
      "mixologie",
      "boisson",
      "apéritif",
      "ingrédient",
      "gin",
      "vodka",
      "rhum",
      "tequila",
      "whisky",
      "mojito",
    ],
    promotionalText:
      "Dites à Cocktailist ce qu’il y a dans votre bar et voyez ce que vous pouvez préparer maintenant. Il manque un ingrédient ? Demandez des idées à l’IA.",
    description,
  },
  play: {
    locale: "fr-FR",
    title: "Cocktailist : Cocktails maison",
    shortDescription:
      "Des cocktails avec ce que vous avez déjà, et des idées par IA pour le reste.",
    fullDescription: description,
  },
  screenshots: {
    captions: [
      "Ce que vous pouvez préparer ce soir",
      "Des idées de cocktails avec l’IA",
      "Des classiques aux étapes claires",
      "Cherchez par nom ou ingrédient",
      "Adaptez une recette pour une fête",
      "Spiritueux, vins et outils du bar",
    ],
    featureGraphicLine: "Mixez avec ce que vous avez",
  },
};
