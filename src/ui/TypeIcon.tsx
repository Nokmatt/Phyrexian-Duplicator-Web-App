import type { CardGroup } from "../domain/card-type.ts";

/** Dessins originaux, sur une grille de 24 : les symboles officiels appartiennent à Wizards. */
const SHAPES: Record<CardGroup | "clear", { fill?: string; line?: string }> = {
  // Une empreinte.
  creatures: {
    fill: "M12 11.5c-3 0-6 3.2-6 6 0 2 1.4 3 3 3 1.2 0 2-.6 3-.6s1.8.6 3 .6c1.6 0 3-1 3-3 0-2.8-3-6-6-6ZM4.6 8.5a1.9 2.5-20 1 0 .01 0ZM9 3.5a1.9 2.7-8 1 0 .01 0ZM15 3.5a1.9 2.7 8 1 0 .01 0ZM19.4 8.5a1.9 2.5 20 1 0 .01 0Z",
  },
  // Une étincelle à quatre branches autour d'un cœur vide.
  planeswalkers: {
    fill: "M12 1.5 15 9l7.5 3L15 15l-3 7.5L9 15l-7.5-3L9 9l3-7.5Zm0 7.7L9.2 12l2.8 2.8 2.8-2.8L12 9.2Z",
  },
  // Deux épées croisées.
  battles: {
    line: "M4 3.5 16.5 16M20 3.5 7.5 16M13.5 18.5l5-5M10.5 18.5l-5-5M16.5 16l4 4M7.5 16l-4 4",
  },
  instants: { fill: "M13.5 1.5 4.5 13.5H11L9.5 22.5l10-13H13l.5-8Z" },
  // Une flamme.
  sorceries: {
    fill: "M12.5 1.5c.8 4-5.5 7-5.5 13 0 4.3 2.7 7.5 6 7.5 3.5 0 6-2.9 6-6.7 0-3-1.5-5.3-2.7-6.8-.2 1.6-.8 2.7-1.8 3.3.4-4.3-.4-7.9-2-10.3Zm.6 12.2c1.3 1.4 2 2.6 2 3.9 0 1.5-.9 2.6-2.1 2.6s-2.2-1.1-2.2-2.7c0-1.6 1.5-2.5 2.3-3.8Z",
  },
  // Un calice.
  artifacts: {
    fill: "M5 2.5h14c0 5.5-1.8 9.2-5.5 10.2v5.1l4 1.7v2h-11v-2l4-1.7v-5.1C6.8 11.7 5 8 5 2.5Z",
  },
  // Un éclat à huit rayons.
  enchantments: {
    fill: "M12 7.5a4.5 4.5 0 1 0 .01 0Z",
    line: "M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2 2M17.4 17.4l2 2M19.4 4.6l-2 2M6.6 17.4l-2 2",
  },
  // Deux montagnes.
  lands: { fill: "M1.5 20 9 5l4 7.5L15.5 9l7 11h-21Z" },
  // Trois anneaux liés.
  kindred: {
    line: "M12 3a4.5 4.5 0 1 0 .01 0ZM7.5 11.5a4.5 4.5 0 1 0 .01 0ZM16.5 11.5a4.5 4.5 0 1 0 .01 0Z",
  },
  // Une planète et son anneau.
  planes: {
    fill: "M12 6a6 6 0 1 0 .01 0Z",
    line: "M5.5 14.5c-3 2.2-4.3 4-3.7 4.9 1 1.5 6.6-.7 12-4.6s8.8-8.3 7.8-9.8c-.6-.9-2.7-.6-5.3.4",
  },
  // Un tourbillon.
  phenomena: { line: "M3 4.5h18M5.5 9h13M8 13.5h9M10 18h5M12 22h1" },
  // Un parchemin.
  schemes: {
    line: "M7 3h12v13H7ZM7 16v2.5a2.5 2.5 0 0 1-5 0V16h12v2.5a2.5 2.5 0 0 0 5 0V16M10.5 7.5h5M10.5 11.5h5",
  },
  // Un masque.
  conspiracies: {
    fill: "M1.5 7.5C5 5.5 8.5 6 12 8c3.5-2 7-2.5 10.5-.5 0 6-2.5 10-6 10-2.3 0-3.3-2-4.5-2s-2.2 2-4.5 2c-3.5 0-6-4-6-10Zm4 3.2c.4 1.7 1.5 2.5 3.8 2.3-.5-1.8-1.7-2.7-3.8-2.3Zm13 0c-2.1-.4-3.3.5-3.8 2.3 2.3.2 3.4-.6 3.8-2.3Z",
  },
  // Une porte et sa herse.
  dungeons: { line: "M4 21.5V11a8 8 0 0 1 16 0v10.5ZM9.3 4v17.5M14.7 4v17.5M4 13h16" },
  // Un bouclier.
  vanguards: {
    fill: "M12 1.5 20.5 4.5v7c0 5-3.3 9-8.5 11-5.2-2-8.5-6-8.5-11v-7L12 1.5Zm0 6.5-4.5 4v3l4.5-4 4.5 4v-3L12 8Z",
  },
  // Deux cartes l'une sur l'autre.
  tokens: { fill: "M3 7.5h11.5V22H3Z", line: "M8 3.5h12V18" },
  other: { line: "M5.5 2.5h13v19h-13ZM9 7h6M9 11h6" },
  // Un entonnoir et une croix.
  clear: { line: "M2 3.5h17l-6.5 7.5v4M8.5 20.5V11L2 3.5M15.5 15.5l6 6M21.5 15.5l-6 6" },
};

export function TypeIcon({ name }: { name: CardGroup | "clear" }) {
  const { fill, line } = SHAPES[name];
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      {fill && <path clipRule="evenodd" d={fill} fill="currentColor" fillRule="evenodd" />}
      {line && (
        <path
          d={line}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}
