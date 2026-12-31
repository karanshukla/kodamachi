import { describe, expect, it } from "vitest";

import appTheme from "../../Theme";

describe("theme cursor", () => {
  it("sets cursorType to pointer so Mantine links and controls show a pointer cursor", () => {
    expect(appTheme.cursorType).toBe("pointer");
  });
});
