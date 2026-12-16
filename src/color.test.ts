import { describe, expect, it } from "vitest";
import { extractPalette } from "./color";

describe("palette extraction", () => {
  it("exports a callable palette extractor", () => {
    expect(typeof extractPalette).toBe("function");
  });
});