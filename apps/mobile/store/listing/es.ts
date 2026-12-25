// Spanish store listing for Latin America (App Store es-MX, Play es-419).
// A native rewrite, not a translation; feature names follow
// apps/web/messages/es.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "Solo para adultos con la edad legal para beber. Bebe con responsabilidad.";

const description = `Cocktailist te ayuda a preparar tragos con lo que ya tienes.

Dile qué hay en tu bar y te muestra los cócteles que puedes preparar ahora mismo, además de los que están a solo uno o dos ingredientes de distancia. Si nada encaja, pide ideas de tragos con IA desde tu despensa: una receta nueva pensada para las botellas que ya tienes.

LO QUE PUEDES HACER
• Despensa: agrega una vez tus destilados, mezcladores y decoraciones, y cada receta te muestra qué tienes y qué te falta.
• Ideas de tragos: descubre qué puedes preparar esta noche y recibe ideas de tragos con IA para lo demás.
• Buscar: encuentra cócteles y mocktails clásicos y modernos por nombre o ingrediente, con medidas y pasos claros.
• Favoritos y lista de compras: guarda los tragos que te encantan y lleva una lista de lo que vas a comprar.
• Tragos populares por región: mira qué se pide en distintas partes del mundo.
• Aprender y cuestionarios: guías breves sobre destilados, vino, cerveza y herramientas de bar, con cuestionarios para poner a prueba lo que sabes.

PARA ANFITRIONES Y BARTENDERS
• Preparación en lote: ajusta una receta para una fiesta o una jarra, con la dilución ya calculada.
• Modo bartender: búsqueda rápida y cócteles fijados para los turnos con mucho movimiento, además de un menú compartido para el equipo de tu bar.

EMPIEZA SIN CREAR UNA CUENTA
Abre la app y empieza a mezclar. Inicia sesión cuando quieras que tu despensa y tus favoritos te acompañen, o para compartir el menú de tu bar con tu equipo.

Cocktailist es gratis, sin compras dentro de la app y sin anuncios.

${ageLine}`;

export const es: StoreListing = {
  locale: "es",
  ageLine,
  releaseNotes:
    "Te damos la bienvenida a Cocktailist. Dile qué hay en tu bar, descubre qué puedes preparar y recibe ideas de tragos con IA para lo demás. Gracias por estar aquí desde el principio.",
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
      "Dile a Cocktailist qué hay en tu bar y descubre los tragos que puedes preparar esta noche. ¿Nada encaja? Pide ideas de tragos con IA desde tu despensa.",
    description,
  },
  play: {
    locale: "es-419",
    title: "Cocktailist: Recetas de tragos",
    shortDescription: "Tragos con lo que ya tienes e ideas de tragos con IA desde tu despensa.",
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
