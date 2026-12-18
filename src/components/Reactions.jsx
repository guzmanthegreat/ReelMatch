import React from "react";

// The four reactions a viewer can leave on a title.
const REACTION_CHOICES = [
  { value: "love", label: "Loved it", symbol: "♥" },
  { value: "watch", label: "Want to watch", symbol: "+" },
  { value: "seen", label: "Already seen", symbol: "✓" },
  { value: "no", label: "Not for me", symbol: "✕" },
];

// Shows the reactions as compact icon buttons (on posters) or labeled buttons.
export function Reactions(props) {
  const title = props.title;
  const current = props.current;
  const onReact = props.onReact;
  const compact = props.compact;

  let groupClass = "reactions";
  if (compact) groupClass += " is-compact";

  return (
    <div className={groupClass} role="group" aria-label={`React to ${title.title}`}>
      {REACTION_CHOICES.map((choice) => {
        const isActive = current === choice.value;
        return (
          <button
            key={choice.value}
            type="button"
            className={isActive ? "reaction is-active" : "reaction"}
            aria-pressed={isActive}
            aria-label={compact ? `${choice.label}: ${title.title}` : undefined}
            title={compact ? choice.label : undefined}
            onClick={() => onReact(title, choice.value)}
          >
            {compact ? (
              <span aria-hidden="true">{choice.symbol}</span>
            ) : (
              choice.label
            )}
          </button>
        );
      })}
    </div>
  );
}
