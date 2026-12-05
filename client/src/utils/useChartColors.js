import { useTheme } from '../context/ThemeContext';

// Recharts takes colors as plain props, so it can't read CSS variables directly.
// This hook returns the right literal values for the active theme.
export const useChartColors = () => {
  const { mode } = useTheme();

  if (mode === 'light') {
    return {
      grid: '#E2E8EC',
      tick: '#8A99A3',
      tickLabel: '#4B5B66',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#E2E8EC',
      tooltipLabel: '#4B5B66',
      series: ['#00A896', '#D98E00', '#2F7BE5', '#2FAE60', '#E14545', '#8E5BD6', '#8A99A3']
    };
  }

  return {
    grid: '#232E38',
    tick: '#5C6E7A',
    tickLabel: '#93A4B0',
    tooltipBg: '#1A222B',
    tooltipBorder: '#232E38',
    tooltipLabel: '#93A4B0',
    series: ['#00D9C0', '#FFB627', '#5B9DFF', '#4ADE80', '#FF5C5C', '#C792EA', '#5C6E7A']
  };
};
