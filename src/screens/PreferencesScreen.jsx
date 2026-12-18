import React from "react";
import { PreferenceQuestions } from "../components/PreferenceQuestions";

// Optional step between picking favorites and seeing recommendations.
export default function PreferencesScreen({
  questions,
  taste,
  updatePreference,
  onContinue,
}) {
  const saved = taste.preferences || {};
  const answeredCount = questions.filter((question) => saved[question.id])
    .length;

  return (
    <section className="section preferences-step">
      <div className="step-label">Step two of three</div>
      <h1>Set the mood.</h1>
      <p>
        Three quick questions to sharpen your picks. Answer any, or skip them.
        You can change these later in My Taste.
      </p>

      <div className="preferences-step-questions">
        <PreferenceQuestions
          questions={questions}
          preferences={saved}
          onChoose={updatePreference}
        />
      </div>

      <div className="sticky-next">
        <span className="picked-text">
          <strong>{answeredCount}</strong> of {questions.length}
          <span className="answered-word"> answered</span>
          <small>
            {answeredCount === 0
              ? "All optional."
              : "Your picks will reflect these."}
          </small>
        </span>
        <div className="preferences-step-actions">
          <button type="button" className="secondary" onClick={onContinue}>
            Skip
          </button>
          <button type="button" className="primary" onClick={onContinue}>
            Show my movies
          </button>
        </div>
      </div>
    </section>
  );
}
