import { MantineProvider } from "@mantine/core";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import appTheme from "../../Theme";

describe("theme cursor", () => {
  it("sets cursorType to pointer so Mantine links and controls show a pointer cursor", () => {
    expect(appTheme.cursorType).toBe("pointer");
  });

  it("emits --mantine-cursor-type: pointer in MantineProvider CSS variables", () => {
    render(
      <MantineProvider theme={appTheme}>
        <div />
      </MantineProvider>
    );

    const styleTags = Array.from(document.querySelectorAll("style[data-mantine-styles]"));
    const css = styleTags.map((el) => el.textContent ?? "").join("\n");
    expect(css).toContain("--mantine-cursor-type: pointer");
  });
});
