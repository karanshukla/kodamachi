import type { CSSProperties } from "react";

import { radiusControl, selectedBg } from "../../styles/tokens";

const postedText: CSSProperties = {
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

export const question: CSSProperties = {
  ...postedText,
  background: selectedBg,
  borderRadius: radiusControl,
  padding: "12px 16px",
};

export const answer: CSSProperties = postedText;

export const answerColumn: CSSProperties = {
  flex: 1,
  minWidth: 0,
};

export const disabledButton: CSSProperties = {
  background: "transparent",
  cursor: "not-allowed",
  opacity: 0.45,
};
