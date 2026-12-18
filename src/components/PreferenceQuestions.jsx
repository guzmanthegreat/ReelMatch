import React from "react";

// Shows each preference question with its answers as choosable chips.
export function PreferenceQuestions({ questions, preferences, onChoose }) {
  const saved = preferences || {};
  return (
    <div className="preference-panel">
      {questions.map((question) => (
        <div className="preference-question" key={question.id}>
          <h3>{question.title}</h3>
          <div className="preference-options">
            {question.options.map((option) => {
              const isChosen = saved[question.id] === option;
              return (
                <button
                  key={option}
                  type="button"
                  className={
                    isChosen ? "preference-choice chosen" : "preference-choice"
                  }
                  aria-pressed={isChosen}
                  onClick={() => onChoose(question.id, option)}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
