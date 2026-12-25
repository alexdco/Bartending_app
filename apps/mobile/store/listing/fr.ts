// French store listing (App Store fr-FR, Play fr-FR). A native rewrite, not a
// translation; feature names follow apps/web/messages/fr.json, and the age
// line carries the usual French health mention. Spec 0057.
import type { StoreListing } from "./types";

const ageLine =
  "Réservé aux adultes ayant l’âge légal pour consommer de l’alcool. L’abus d’alcool est dangereux pour la santé, à consommer avec modération.";

const description = `Cocktailist vous aide à préparer des cocktails avec ce que vous avez déjà.

Dites-lui ce qu’il y a dans votre bar : il vous montre les cocktails réalisables tout de suite, et ceux auxquels il ne manque qu’un ou deux ingrédients. Si rien ne convient, demandez des idées de cocktails par IA à partir de votre garde-manger : une nouvelle recette pensée pour les bouteilles que vous possédez.

CE QUE VOUS POUVEZ FAIRE
• Garde-manger : ajoutez une fois vos spiritueux, vos softs et vos garnitures, et chaque recette indique ce que vous avez et ce qui vous manque.
• Idées de cocktails : voyez ce que vous pouvez préparer ce soir, et obtenez des idées de cocktails par IA pour le reste.
• Recherche : trouvez cocktails et mocktails, classiques ou modernes, par nom ou par ingrédient, avec des doses et des étapes claires.
• Favoris et liste de courses : enregistrez les cocktails que vous aimez et gardez une liste de ce qu’il faut acheter.
• Cocktails populaires par région : découvrez ce que l’on commande ailleurs dans le monde.
• Apprendre et quiz : de courts guides sur les spiritueux, le vin, la bière et les outils du bar, avec des quiz pour tester vos connaissances.

POUR LES HÔTES ET LES BARMANS
• Grande quantité : adaptez une recette pour une fête ou une carafe, dilution comprise.
• Mode barman : une recherche rapide et des cocktails épinglés pour les services chargés, plus une carte partagée avec l’équipe de votre bar.

PAS BESOIN DE COMPTE POUR COMMENCER
Ouvrez l’app et commencez à mixer. Connectez-vous quand vous voulez retrouver votre garde-manger et vos favoris partout, ou partager la carte de votre bar avec votre équipe.

Cocktailist est gratuit, sans achat intégré ni publicité.

${ageLine}`;

export const fr: StoreListing = {
  locale: "fr",
  ageLine,
  releaseNotes:
    "Bienvenue dans Cocktailist. Dites-lui ce qu’il y a dans votre bar, découvrez ce que vous pouvez préparer et obtenez des idées de cocktails par IA pour le reste. Merci d’être là dès le début.",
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
      "Dites à Cocktailist ce qu’il y a dans votre bar et découvrez les cocktails à préparer ce soir. Rien ne convient ? Demandez des idées à l’IA.",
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
