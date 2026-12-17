import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Palette from "./Palette";

/** 检测生成的 HTML 里是否存在 button 直接嵌套 button(含任意层级)。 */
function hasNestedButton(html: string): boolean {
  const stack: string[] = [];
  const tags = html.match(/<(\/?)button\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    if (tag.startsWith("</")) {
      stack.pop();
    } else {
      if (stack.length > 0) return true;
      stack.push(tag);
    }
  }
  return false;
}

describe("Palette — 合法 HTML 结构", () => {
  it("编辑态色板不产生嵌套 button", () => {
    const html = renderToStaticMarkup(
      <Palette colors={["#aabbcc", "#112233"]} onChange={() => {}} />,
    );
    expect(hasNestedButton(html)).toBe(false);
    expect(html).toContain("swatch-copy");
    expect(html).toContain("swatch-remove");
    expect(html).toContain("color-add");
  });

  it("只读态色板同样无嵌套 button", () => {
    const html = renderToStaticMarkup(<Palette colors={["#aabbcc"]} detail />);
    expect(hasNestedButton(html)).toBe(false);
    expect(html).toContain("detail-palette");
    // 只读态不显示删除/添加控件
    expect(html).not.toContain("swatch-remove");
    expect(html).not.toContain("color-add");
  });

  it("复制按钮是独立 button,与删除按钮为兄弟节点", () => {
    const html = renderToStaticMarkup(
      <Palette colors={["#abcdef"]} onChange={() => {}} />,
    );
    // 色块用 div.swatch 包裹,内部两个 button 平级
    expect(html).toMatch(/class="swatch"[^>]*>\s*<button[^>]*class="swatch-copy"/);
    expect(hasNestedButton(html)).toBe(false);
  });
});
