/**
 * Rubros de negocio. Sirven para etiquetar y ordenar; nada del sistema asume
 * que un negocio es solo de canchas de fútbol (un complejo puede tener pádel,
 * fútbol, salón de eventos, etc. como distintos servicios y recursos).
 */
export const CATEGORY_OPTIONS = [
  { value: "GENERAL", label: "General" },
  { value: "SPORTS", label: "Complejo deportivo" },
  { value: "SALON", label: "Peluquería / barbería" },
  { value: "BEAUTY", label: "Estética" },
  { value: "DENTAL", label: "Consultorio" },
] as const;

export type BusinessCategoryValue = (typeof CATEGORY_OPTIONS)[number]["value"];

export const CATEGORY_VALUES = CATEGORY_OPTIONS.map((option) => option.value) as [
  BusinessCategoryValue,
  ...BusinessCategoryValue[],
];

export function categoryLabel(value: string) {
  return CATEGORY_OPTIONS.find((option) => option.value === value)?.label ?? value;
}
