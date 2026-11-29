/**
 * Identidade visual Elbratec — ÚNICO lugar para alterar marca.
 * Web (tokens.css), relatórios PDF e e-mails leem daqui.
 * Valores PROVISÓRIOS aprovados em 29/11/2026 (verde #127A4E) até a entrega da logomarca oficial (D-08).
 */
export const brand = {
  name: 'Elbratec',
  productName: 'Central de Pós-Venda',
  legalName: 'Grupo Elbratec',
  /** Caminho do logo oficial em /public/brand/. `null` = usar a assinatura textual. */
  logo: { light: null as string | null, dark: null as string | null, alt: 'Elbratec' },
  colors: {
    brand: '#127A4E',
    brandStrong: '#0C5A39',
    brandDeep: '#083F28',
    white: '#FFFFFF',
    black: '#000000',
    grey600: '#5A625F',
    grey300: '#C3CAC7',
    grey200: '#DDE2E0',
    grey100: '#F3F5F4',
    /** Cores de ESTADO — uso funcional apenas (pendência e risco crítico). */
    attention: '#9A6700',
    critical: '#C8102E',
  },
  fonts: {
    display: "'Archivo Variable', 'Archivo', system-ui, sans-serif",
    text: "'Atkinson Hyperlegible Next Variable', 'Atkinson Hyperlegible', system-ui, sans-serif",
  },
} as const;

export type Brand = typeof brand;
