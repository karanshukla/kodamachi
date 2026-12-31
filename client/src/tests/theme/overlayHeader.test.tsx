import { Drawer, MantineProvider, Modal } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import appTheme from "../../Theme";

describe("overlay headers", () => {
  it.each([
    ["Modal", Modal],
    ["Drawer", Drawer],
  ])("paints the %s header the same colour as its body", (_name, Overlay) => {
    render(
      <MantineProvider theme={appTheme}>
        <Overlay opened onClose={() => {}} title="Title" transitionProps={{ duration: 0 }}>
          Body
        </Overlay>
      </MantineProvider>
    );

    const header = screen.getByText("Title").closest("header")!;
    const content = header.closest("section")!;
    expect(header.style.backgroundColor).toBe("var(--ds-surface)");
    expect(content.style.backgroundColor).toBe(header.style.backgroundColor);
  });
});
