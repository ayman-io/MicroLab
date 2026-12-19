export interface DesignToken {
  name: string;
  variable: string;
  light: string;
  dark: string;
  usage: string;
  swatchClass: string;
}

export const COLOR_TOKENS: DesignToken[] = [
  {
    name: 'Primary',
    variable: '--primary',
    light: 'oklch(0.841 0.238 128.85)',
    dark: 'oklch(0.768 0.233 130.85)',
    usage: 'Primary actions, active highlights, chip mark',
    swatchClass: 'bg-primary',
  },
  {
    name: 'Primary Foreground',
    variable: '--primary-foreground',
    light: 'oklch(0.405 0.101 131.063)',
    dark: 'oklch(0.405 0.101 131.063)',
    usage: 'Text and icons rendered on primary lime fills',
    swatchClass: 'bg-primary-foreground',
  },
  {
    name: 'Background',
    variable: '--background',
    light: 'oklch(1 0 0)',
    dark: 'oklch(0.148 0.004 228.8)',
    usage: 'Application root surface',
    swatchClass: 'bg-background',
  },
  {
    name: 'Foreground',
    variable: '--foreground',
    light: 'oklch(0.148 0.004 228.8)',
    dark: 'oklch(0.987 0.002 197.1)',
    usage: 'Primary body copy and headings',
    swatchClass: 'bg-foreground',
  },
  {
    name: 'Card',
    variable: '--card',
    light: 'oklch(1 0 0)',
    dark: 'oklch(0.218 0.008 223.9)',
    usage: 'Elevated panels, inspector cards, dialogs',
    swatchClass: 'bg-card',
  },
  {
    name: 'Secondary',
    variable: '--secondary',
    light: 'oklch(0.967 0.001 286.375)',
    dark: 'oklch(0.274 0.006 286.033)',
    usage: 'Secondary controls and subtle badges',
    swatchClass: 'bg-secondary',
  },
  {
    name: 'Muted',
    variable: '--muted',
    light: 'oklch(0.963 0.002 197.1)',
    dark: 'oklch(0.275 0.011 216.9)',
    usage: 'Subtle containers, tab tracks, code blocks',
    swatchClass: 'bg-muted',
  },
  {
    name: 'Muted Foreground',
    variable: '--muted-foreground',
    light: 'oklch(0.56 0.021 213.5)',
    dark: 'oklch(0.723 0.014 214.4)',
    usage: 'Helper labels, secondary metadata',
    swatchClass: 'bg-muted-foreground',
  },
  {
    name: 'Destructive',
    variable: '--destructive',
    light: 'oklch(0.577 0.245 27.325)',
    dark: 'oklch(0.704 0.191 22.216)',
    usage: 'Errors, fault flags, destructive actions',
    swatchClass: 'bg-destructive',
  },
  {
    name: 'Border',
    variable: '--border',
    light: 'oklch(0.925 0.005 214.3)',
    dark: 'oklch(1 0 0 / 10%)',
    usage: 'Panel dividers, hairline frames',
    swatchClass: 'bg-border',
  },
  {
    name: 'Sidebar',
    variable: '--sidebar',
    light: 'oklch(0.987 0.002 197.1)',
    dark: 'oklch(0.218 0.008 223.9)',
    usage: 'Navigation rail and component palette',
    swatchClass: 'bg-sidebar',
  },
  {
    name: 'Ring',
    variable: '--ring',
    light: 'oklch(0.723 0.014 214.4)',
    dark: 'oklch(0.56 0.021 213.5)',
    usage: 'Keyboard focus outlines',
    swatchClass: 'bg-ring',
  },
];

export const CHART_TOKENS = [
  { name: 'Chart 1', variable: '--chart-1', value: 'oklch(0.897 0.196 126.665)', swatchClass: 'bg-chart-1' },
  { name: 'Chart 2', variable: '--chart-2', value: 'oklch(0.768 0.233 130.85)', swatchClass: 'bg-chart-2' },
  { name: 'Chart 3', variable: '--chart-3', value: 'oklch(0.648 0.2 131.684)', swatchClass: 'bg-chart-3' },
  { name: 'Chart 4', variable: '--chart-4', value: 'oklch(0.532 0.157 131.589)', swatchClass: 'bg-chart-4' },
  { name: 'Chart 5', variable: '--chart-5', value: 'oklch(0.453 0.124 130.933)', swatchClass: 'bg-chart-5' },
];

export const MOCK_REGISTERS = [
  { name: 'AX', value: '0x004F', desc: 'Accumulator (static mock)' },
  { name: 'BX', value: '0x1020', desc: 'Base (static mock)' },
  { name: 'CX', value: '0x0008', desc: 'Counter (static mock)' },
  { name: 'DX', value: '0x0006', desc: '8255 Ctrl port (static mock)' },
  { name: 'CS', value: '0x1000', desc: 'Code Segment (static mock)' },
  { name: 'IP', value: '0x001A', desc: 'Instruction Ptr (static mock)' },
];
