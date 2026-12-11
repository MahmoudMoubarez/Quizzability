/**
 * Official UN Sustainable Development Goal (SDG 1–17) colors
 * plus accessible deep hero surface gradients so white text always meets WCAG AA (>= 4.5:1).
 */

export interface SdgColorTheme {
  num: number;
  name: string;
  /** Official UN SDG hex color (used on the 17-segment SDG wheel) */
  hex: string;
  /** Rich, high-contrast card surface gradient for the Best Next Step hero */
  heroBg: string;
  /** Matching deep border color */
  heroBorder: string;
}

export const SDG_COLORS: Record<number, SdgColorTheme> = {
  1: {
    num: 1,
    name: 'No Poverty',
    hex: '#E5243B',
    heroBg: 'linear-gradient(135deg, #a61326 0%, #c5192d 100%)',
    heroBorder: '#8c0f1f',
  },
  2: {
    num: 2,
    name: 'Zero Hunger',
    hex: '#DDA63A',
    heroBg: 'linear-gradient(135deg, #8a600e 0%, #a87616 100%)',
    heroBorder: '#704d0a',
  },
  3: {
    num: 3,
    name: 'Good Health & Well-being',
    hex: '#4C9F38',
    heroBg: 'linear-gradient(135deg, #2d6a1f 0%, #3d842c 100%)',
    heroBorder: '#235318',
  },
  4: {
    num: 4,
    name: 'Quality Education',
    hex: '#C5192D',
    heroBg: 'linear-gradient(135deg, #8f1020 0%, #b5172a 100%)',
    heroBorder: '#750c19',
  },
  5: {
    num: 5,
    name: 'Gender Equality',
    hex: '#FF3A21',
    heroBg: 'linear-gradient(135deg, #ad210f 0%, #cf2b15 100%)',
    heroBorder: '#8c190a',
  },
  6: {
    num: 6,
    name: 'Clean Water & Sanitation',
    hex: '#26BDE2',
    heroBg: 'linear-gradient(135deg, #0b5d7a 0%, #0e7fa6 100%)',
    heroBorder: '#08475e',
  },
  7: {
    num: 7,
    name: 'Affordable & Clean Energy',
    hex: '#FCC30B',
    heroBg: 'linear-gradient(135deg, #8c6200 0%, #ad7b00 100%)',
    heroBorder: '#704e00',
  },
  8: {
    num: 8,
    name: 'Decent Work & Growth',
    hex: '#A21942',
    heroBg: 'linear-gradient(135deg, #75102e 0%, #96163c 100%)',
    heroBorder: '#5c0c24',
  },
  9: {
    num: 9,
    name: 'Industry & Infrastructure',
    hex: '#FD6925',
    heroBg: 'linear-gradient(135deg, #a63d0b 0%, #c74b10 100%)',
    heroBorder: '#873108',
  },
  10: {
    num: 10,
    name: 'Reduced Inequalities',
    hex: '#DD1367',
    heroBg: 'linear-gradient(135deg, #960b45 0%, #ba1057 100%)',
    heroBorder: '#780837',
  },
  11: {
    num: 11,
    name: 'Sustainable Cities',
    hex: '#FD9D24',
    heroBg: 'linear-gradient(135deg, #995506 0%, #ba6909 100%)',
    heroBorder: '#7a4304',
  },
  12: {
    num: 12,
    name: 'Responsible Consumption',
    hex: '#BF8B2E',
    heroBg: 'linear-gradient(135deg, #7a5514 0%, #996c1d 100%)',
    heroBorder: '#61430f',
  },
  13: {
    num: 13,
    name: 'Climate Action',
    hex: '#3F7E44',
    heroBg: 'linear-gradient(135deg, #26542a 0%, #346e39 100%)',
    heroBorder: '#1d4220',
  },
  14: {
    num: 14,
    name: 'Life Below Water',
    hex: '#0A97D9',
    heroBg: 'linear-gradient(135deg, #075982 0%, #0974a8 100%)',
    heroBorder: '#054463',
  },
  15: {
    num: 15,
    name: 'Life on Land',
    hex: '#56C02B',
    heroBg: 'linear-gradient(135deg, #2c6e12 0%, #3b8a1b 100%)',
    heroBorder: '#21540d',
  },
  16: {
    num: 16,
    name: 'Peace & Strong Institutions',
    hex: '#00689D',
    heroBg: 'linear-gradient(135deg, #00466b 0%, #006194 100%)',
    heroBorder: '#003552',
  },
  17: {
    num: 17,
    name: 'Partnerships for the Goals',
    hex: '#19486A',
    heroBg: 'linear-gradient(135deg, #10314a 0%, #19486a 100%)',
    heroBorder: '#0a2233',
  },
};

export const DEFAULT_HERO_THEME: Pick<SdgColorTheme, 'heroBg' | 'heroBorder'> = {
  heroBg: 'linear-gradient(135deg, #182536 0%, #273c57 100%)',
  heroBorder: '#121c29',
};

export function getHeroThemeForSdg(sdgNum?: number): Pick<SdgColorTheme, 'heroBg' | 'heroBorder'> {
  if (sdgNum && SDG_COLORS[sdgNum]) {
    return SDG_COLORS[sdgNum];
  }
  return DEFAULT_HERO_THEME;
}
