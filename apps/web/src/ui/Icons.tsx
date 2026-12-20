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
