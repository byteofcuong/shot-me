import type { Mask } from "@shot-me/shared";
import { useEffect, useRef, useState } from "react";
import type { Hero } from "../fx/hero.js";
import { vi } from "../i18n/vi.js";
import { portrait } from "./masks.js";

/** Your player, to turn with a finger. A still picture stands in until the 3D is there, and stays where it cannot run. */
export function HeroStage({ mask }: { mask: Mask }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hero = useRef<Hero | null>(null);
  const [live, setLive] = useState<Mask | null>(null);
  const wanted = useRef(mask);
  wanted.current = mask;

  useEffect(() => {
    let alive = true;
    const boot = async () => {
      const { Hero } = await import("../fx/hero.js");
      if (!alive) return;
      hero.current = new Hero(stage.current!, canvas.current!, "red");
      const first = wanted.current;
      await hero.current.show(first);
      if (alive) setLive(first);
    };
    boot().catch((e: unknown) => console.warn("no 3D player", e));
    return () => {
      alive = false;
      hero.current?.dispose();
      hero.current = null;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    hero.current?.show(mask).then(
      () => alive && setLive(mask),
      () => alive && setLive(null), // could not fetch it: show the still picture
    );
    return () => {
      alive = false;
    };
  }, [mask]);

  return (
    <div
      ref={stage}
      className={`hero ${live ? "is-live" : ""}`}
      role="img"
      tabIndex={0}
      aria-label={vi.home.hero(vi.masks[mask])}
    >
      <img src={portrait(mask, "red")} alt="" />
      <canvas ref={canvas} />
    </div>
  );
}
