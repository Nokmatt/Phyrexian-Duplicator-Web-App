/** Un fichier de `public/`, à sa place même quand le site n'est pas à la racine de son adresse. */
export const sitePath = (file: string): string => `${import.meta.env.BASE_URL}${file}`;
