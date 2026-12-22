export const money = (n: number): string => `$${n.toLocaleString("vi-VN")}`;

export const mmss = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const weaponPicture = (weaponId: string): string => `/weapons/${weaponId}.webp`;
