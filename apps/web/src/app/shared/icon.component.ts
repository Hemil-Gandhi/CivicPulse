import { Component, computed, input } from '@angular/core';

const ICONS: Record<string, string[]> = {
  home: ['M3 10.5 12 3l9 7.5', 'M5.5 9.5V21h13V9.5', 'M9.5 21v-6h5v6'],
  issues: ['M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'],
  list: ['M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'],
  map: ['M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Z', 'M9 3v16', 'M15 5v16'],
  plus: ['M12 5v14M5 12h14'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z', 'm9 12 2 2 4-4'],
  chart: ['M4 20V10M10 20V4M16 20v-6M22 20H2'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'm20 20-3.6-3.6'],
  pin: ['M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z', 'M12 10.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3 2'],
  check: ['m20 6-11 11-5-5'],
  users: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    'M22 21v-2a4 4 0 0 0-3-3.87',
    'M16 3.13a4 4 0 0 1 0 7.75',
  ],
  'arrow-right': ['M5 12h14', 'm13 6 6 6-6 6'],
  'arrow-left': ['M19 12H5', 'm11 18-6-6 6-6'],
  'arrow-up-right': ['M7 17 17 7', 'M7 7h10v10'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  close: ['M18 6 6 18M6 6l12 12'],
  camera: [
    'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z',
    'M12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  ],
  locate: ['M12 2v3M12 19v3M2 12h3M19 12h3', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z', 'M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z'],
  filter: ['M3 5h18l-7 8v6l-4 2v-8L3 5Z'],
  road: ['M4 21 8 3M20 21 16 3M12 4v3M12 11v3M12 18v3'],
  trash: ['M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6'],
  droplet: ['M12 2.7 6.8 7.9a7.5 7.5 0 1 0 10.4 0L12 2.7Z'],
  drain: ['M4 5h16M6 5v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V5M9 10h6M9 14h6M9 18h6'],
  bulb: ['M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V18h6v-1.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z'],
  tree: ['M12 22v-6M7 16h10l-2-4h3L12 4 6 12h3l-2 4Z'],
  warning: ['M12 3 2 21h20L12 3Z', 'M12 9v5', 'M12 18h.01'],
  walk: [
    'M13 4a1.6 1.6 0 1 0 0 3.2A1.6 1.6 0 0 0 13 4Z',
    'm12.5 7-1.2 5.2 3.2 2 1.3 5.3',
    'm11.3 12.2-2.6 2.4-1 4.4',
    'm14.5 14.2 2.5 2',
  ],
  paw: [
    'M8 10.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z',
    'M16 10.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z',
    'M5 15a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 5 15Z',
    'M19 15a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 19 15Z',
    'M12 14c-2.2 0-4 1.7-4 3.5S9.8 20 12 20s4-.7 4-2.5S14.2 14 12 14Z',
  ],
  sparkle: [
    'm12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z',
    'M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z',
  ],
  external: ['M14 3h7v7M21 3l-9 9', 'M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5'],
  calendar: ['M4 5h16v16H4V5Z', 'M8 3v4M16 3v4M4 9h16'],
  refresh: ['M21 12a9 9 0 1 1-2.6-6.4', 'M21 3v6h-6'],
  thumb: ['M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3M7 10l4-8a2 2 0 0 1 2 2v5h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.3 22H7V10Z'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
  send: ['m22 2-7 20-4-9-9-4 20-7Z', 'M22 2 11 13'],
  mail: ['M3 5h18v14H3V5Z', 'm3 7 9 6 9-6'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 11v5M12 8h.01'],
  building: ['M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M17 13h.01M17 17h.01'],
  layers: ['m12 3 9 5-9 5-9-5 9-5Z', 'm3 12 9 5 9-5', 'm3 16 9 5 9-5'],
  'chevron-down': ['m6 9 6 6 6-6'],
  'chevron-right': ['m9 6 6 6-6 6'],
  'alert-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 8v5M12 16h.01'],
  'check-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm8 12 2.5 2.5L16 9'],
  user: ['M20 21a8 8 0 0 0-16 0', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
  lock: ['M5 11h14v10H5V11Z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  image: ['M3 5h18v14H3V5Z', 'M8 10a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z', 'm21 15-5-5L5 21'],
  'x-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm15 9-6 6M9 9l6 6'],
  'plus-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 8v8M8 12h8'],
  'trend-up': ['m3 17 6-6 4 4 8-8', 'M15 7h6v6'],
  flag: ['M5 21V4M5 4h12l-2 4 2 4H5'],
  inbox: ['M3 12h5l2 3h4l2-3h5', 'M5 5h14l2 7v7H3v-7l2-7Z'],
};

@Component({
  selector: 'app-icon',
  template: `<svg
    [attr.width]="size()"
    [attr.height]="size()"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    @for (path of paths(); track $index) {
      <path [attr.d]="path" />
    }
  </svg>`,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        line-height: 0;
      }
      svg {
        display: block;
      }
    `,
  ],
})
export class IconComponent {
  readonly name = input<string>('pin');
  readonly size = input<number>(20);
  readonly paths = computed(() => ICONS[this.name()] ?? ICONS['pin']!);
}
