import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "@shot-me/shared";

const allowed = new RegExp(`[^${ROOM_CODE_ALPHABET}]`, "g");

/** One real input (keyboard, paste, autofill friendly) drawn as four cells. */
export function CodeInput({
  value,
  onChange,
  label,
  autoFocus,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  const cells = Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => value[i] ?? "");
  return (
    <div className="code-input">
      {cells.map((c, i) => (
        <div key={i} className={`code-cell ${c ? "filled" : ""} ${i === Math.min(value.length, ROOM_CODE_LENGTH - 1) ? "cursor" : ""}`}>
          {c}
        </div>
      ))}
      <input
        aria-label={label}
        autoFocus={autoFocus}
        value={value}
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={ROOM_CODE_LENGTH}
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(allowed, "").slice(0, ROOM_CODE_LENGTH))}
        onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
      />
    </div>
  );
}
