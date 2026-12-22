import type { GearId } from "@shot-me/shared";
import type { ReactElement } from "react";

/** Flat drawings of the gear, in the same plain shapes as the guns. */
const PICTURES: Record<GearId, ReactElement> = {
  "vest-light": (
    <>
      <path d="M26 14l10 6c6 4 12 4 18 0l10-6 8 8-2 20 4 30H16l4-30-2-20z" fill="#2b2c31" />
      <path d="M28 34h34v14H28z" fill="#63656d" />
      <path d="M28 52h15v13H28zM47 52h15v13H47z" fill="#4a4c53" />
    </>
  ),
  "vest-heavy": (
    <>
      <path d="M22 12l12 6c7 4 15 4 22 0l12-6 14 12-6 14-4 2 4 36H14l4-36-4-2-6-14z" fill="#1b1c20" />
      <path d="M26 28h38v20l-19 6-19-6z" fill="#b4b8c0" />
      <path d="M25 56h18v16H25zM47 56h18v16H47z" fill="#4a4c53" />
      <path d="M10 26l10 4-2 12-8-3zM80 26l-10 4 2 12 8-3z" fill="#63656d" />
    </>
  ),
  helmet: (
    <>
      <path d="M12 52c0-24 14-38 34-38s32 14 32 34v8H60l-4-8H34l-4 14H14z" fill="#2b2c31" />
      <path d="M40 14h12v22H40z" fill="#b4b8c0" />
      <path d="M30 62l4-14h6l-6 24h-8z" fill="#0e0e11" />
      <path d="M60 56h18v6H62z" fill="#63656d" />
    </>
  ),
  medkit: (
    <>
      <path d="M34 18h22v8h-5v-3H39v3h-5z" fill="#0e0e11" />
      <path d="M12 26h66l4 46H8z" fill="#ffffff" />
      <path d="M10 48h70l1 8H9z" fill="#c4c7ce" />
      <path d="M39 34h12v9h9v12h-9v9H39v-9h-9V43h9z" fill="#08080a" />
    </>
  ),
};

export function GearPicture({ id }: { id: GearId }) {
  return (
    <svg className="gear-pic" viewBox="0 0 90 84" aria-hidden>
      {PICTURES[id]}
    </svg>
  );
}
