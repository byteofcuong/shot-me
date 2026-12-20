/** Background layers: perspective grid, radar sweep with a few blips, film grain. Purely decorative. */
export function Atmosphere({ radarY = "26%" }: { radarY?: string }) {
  return (
    <div className="atmosphere" aria-hidden>
      <div className="grid-floor" />
      <div className="radar" style={{ ["--radar-y" as string]: radarY }}>
        <div className="rings" />
        <div className="cross" />
        <div className="sweep" />
        <span className="blip" style={{ left: "64%", top: "30%", animationDelay: "0.55s" }} />
        <span className="blip blue" style={{ left: "30%", top: "62%", animationDelay: "3.2s" }} />
        <span className="blip" style={{ left: "72%", top: "70%", animationDelay: "1.9s" }} />
        <span className="blip blue" style={{ left: "38%", top: "24%", animationDelay: "4.6s" }} />
      </div>
      <div className="grain" />
    </div>
  );
}
