type P = { size?: number };
const svg = (size: number, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

export const IconCrown = ({ size = 16 }: P) => svg(size, <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" fill="currentColor" stroke="none" />);
export const IconCheck = ({ size = 16 }: P) => svg(size, <path d="M4 12.5l5 5L20 6.5" strokeWidth="3" />);
export const IconShare = ({ size = 20 }: P) =>
  svg(size, <><path d="M12 3v13" /><path d="M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></>);
export const IconExit = ({ size = 20 }: P) =>
  svg(size, <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></>);
export const IconSwap = ({ size = 20 }: P) =>
  svg(size, <><path d="M7 4L3 8l4 4" /><path d="M3 8h13" /><path d="M17 20l4-4-4-4" /><path d="M21 16H8" /></>);
export const IconSliders = ({ size = 18 }: P) =>
  svg(size, <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>);
export const IconLab = ({ size = 18 }: P) =>
  svg(size, <><path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3" /><path d="M7 15h10" /></>);
export const IconWifiOff = ({ size = 16 }: P) =>
  svg(size, <><path d="M2 2l20 20" /><path d="M8.5 16.5a5 5 0 0 1 7 0" /><path d="M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6" /><circle cx="12" cy="20" r="1" fill="currentColor" /></>);
export const IconShield = ({ size = 16 }: P) =>
  svg(size, <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3zM9 12l2 2 4-4" />);
export const IconWarn = ({ size = 16 }: P) =>
  svg(size, <path d="M12 4l9 16H3L12 4zM12 10v4M12 17.5v.01" />);
export const IconClose = ({ size = 20 }: P) => svg(size, <path d="M6 6l12 12M18 6L6 18" />);
export const IconScan = ({ size = 20 }: P) =>
  svg(size, <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8 12h8" />);
export const IconReload = ({ size = 20 }: P) =>
  svg(size, <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>);
export const IconCompass = ({ size = 14 }: P) =>
  svg(size, <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" fill="currentColor" stroke="none" /></>);
export const IconPin = ({ size = 14 }: P) =>
  svg(size, <><path d="M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></>);
/** Weapon silhouettes, drawn on a 48×24 box. */
const gun = (size: number, d: string) => (
  <svg width={size * 2} height={size} viewBox="0 0 48 24" fill="currentColor" aria-hidden>
    <path d={d} />
  </svg>
);
export const IconPistol = ({ size = 18 }: P) => gun(size, "M8 7h26l2 2v3H22l-1 2h-4l-2 7H9l2-8H8z");
export const IconRifle = ({ size = 18 }: P) => gun(size, "M2 9h8l2-2h22l2 2h10v3H36l-4 2-1 5h-5l1-5h-6l-3 3h-4l1-3h-5l-2 2H5l1-3H2z");
export const IconSniper = ({ size = 18 }: P) =>
  gun(size, "M1 11h10l1-1h10V7h6v3h19v2H28l-2 2h-6l-1 5h-5l1-5h-3l-4 3H4l1-3H1zM20 4h10v2H20z");
export const IconDownload = ({ size = 18 }: P) =>
  svg(size, <><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></>);
export const IconPlusSquare = ({ size = 18 }: P) =>
  svg(size, <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8v8M8 12h8" /></>);
export const IconBattery = ({ size = 14 }: P) =>
  svg(size, <><rect x="3" y="7" width="16" height="10" rx="2" /><path d="M22 11v2" /><path d="M6 10v4" strokeWidth="3" /></>);
export const IconRoad = ({ size = 22 }: P) =>
  svg(size, <><path d="M8 3L4 21M16 3l4 18" /><path d="M12 4v3M12 10v4M12 17v3" /></>);
export const IconPeople = ({ size = 22 }: P) =>
  svg(size, <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.2a5 5 0 0 1 5 5.3" /></>);
export const IconEye = ({ size = 22 }: P) =>
  svg(size, <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>);
export const IconHand = ({ size = 22 }: P) =>
  svg(size, <><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12" /><path d="M11 11.5V4a1.5 1.5 0 0 1 3 0v7.5" /><path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v8.5a6.5 6.5 0 0 1-6.5 6.5h-.6a6 6 0 0 1-4.7-2.3L3.5 15a1.6 1.6 0 0 1 2.4-2l2.1 2" /></>);
