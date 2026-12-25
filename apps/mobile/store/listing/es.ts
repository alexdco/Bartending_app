// Spanish store listing for Latin America (App Store es-MX, Play es-419).
// A native rewrite, not a translation; feature names follow
// apps/web/messages/es.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "Solo para adultos con la edad legal para beber. Bebe con responsabilidad.";

const description = `Prepara tragos con lo que ya tienes. Dile a Cocktailist qué hay en tu bar y te muestra todos los cócteles que puedes preparar ahora mismo, además de los que están a una sola botella de distancia.

TU DESPENSA, PRIMERO
Agrega una vez tus botellas, mezcladores e ingredientes frescos. Cocktailist los compara con cada receta, para que dejes de buscar tragos que no puedes preparar esta noche.

IDEAS DE TRAGOS CON IA DESDE TU DESPENSA
¿Nada del catálogo encaja con lo que tienes? Pide ideas de tragos y recibe recetas originales hechas solo con los ingredientes de tu estante.

RECETAS DE CÓCTELES Y MOCKTAILS
Busca clásicos y tragos modernos por nombre, destilado o ingrediente. Cada receta tiene medidas claras, pasos, cristalería y decoración. Guarda tus favoritos y manda los ingredientes que te faltan directo a tu lista de compras.

APRENDER Y CUESTIONARIOS
Artículos breves sobre técnicas, destilados y lo básico del bar, con cuestionarios para repasar lo que aprendiste.

PARA ANFITRIONES Y BARTENDERS
Prepara cualquier receta en lote para una fiesta, con la dilución ya calculada. El Modo bartender te da búsqueda rápida y una lista de recetas compartida para el bar donde trabajas.

Iniciar sesión es opcional. Los invitados tienen la app completa, y al iniciar sesión tu despensa y tus favoritos se sincronizan entre dispositivos. Cocktailist es gratis, sin anuncios ni compras dentro de la app.

${ageLine}`;

export const es: StoreListing = {
  locale: "es",
  ageLine,
  releaseNotes:
    "Te damos la bienvenida a Cocktailist. Dile qué tienes en tu bar, descubre qué puedes preparar ahora y recibe ideas de tragos con IA para el resto. ¡Salud!",
  appStore: {
    locale: "es-MX",
    name: "Cocktailist: Recetas de tragos",
    subtitle: "Tragos con lo que ya tienes",
    keywords: [
      "cóctel",
      "coctelería",
      "mocktail",
      "bartender",
      "bebida",
      "ingrediente",
      "gin",
      "vodka",
      "ron",
      "tequila",
      "margarita",
      "mojito",
    ],
    promotionalText:
      "Dile a Cocktailist qué tienes en tu bar y descubre qué puedes preparar ahora. ¿Te falta algo? Pide ideas de tragos con IA desde tu despensa.",
    description,
  },
  play: {
    locale: "es-419",
    title: "Cocktailist: Recetas de tragos",
    shortDescription: "Prepara cócteles con lo que ya tienes y pide ideas de tragos con IA.",
    fullDescription: description,
  },
  screenshots: {
    captions: [
      "Mira qué puedes preparar esta noche",
      "Ideas de tragos con IA",
      "Recetas clásicas con pasos claros",
      "Busca por nombre o ingrediente",
      "Ajusta una receta para tu fiesta",
      "Conoce destilados, vinos y utensilios",
    ],
    featureGraphicLine: "Tragos con lo que ya tienes",
  },
};
