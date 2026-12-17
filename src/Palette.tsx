import { Plus } from "lucide-react";

interface PaletteProps {
  colors: string[];
  /** 传入即表示可编辑(显示删除按钮与添加控件);不传则为只读色板。 */
  onChange?: (next: string[]) => void;
  /** 详情页使用更矮的色块。 */
  detail?: boolean;
}

/**
 * 色板组件。色块本身是 div,复制与删除是两个兄弟 button,
 * 避免「button 嵌套 button」这种非法 HTML(React 会告警、部分浏览器解析异常)。
 */
export default function Palette({ colors, onChange, detail = false }: PaletteProps) {
  const editable = typeof onChange === "function";
  const remove = (i: number) => onChange?.(colors.filter((_, j) => j !== i));
  const add = (color: string) => onChange?.([...colors, color]);

  return (
    <div className={`palette${detail ? " detail-palette" : ""}`}>
      {colors.map((color, i) => (
        <div className="swatch" key={`${color}-${i}`} style={{ background: color }}>
          <button
            type="button"
            className="swatch-copy"
            title={`${color} · click to copy`}
            aria-label={`Copy ${color}`}
            onClick={() => void navigator.clipboard?.writeText(color)}
          >
            <span>{color}</span>
          </button>
          {editable && (
            <button
              type="button"
              className="swatch-remove"
              aria-label="Remove color"
              onClick={() => remove(i)}
            >
              ×
            </button>
          )}
        </div>
      ))}
      {editable && (
        <label className="color-add" title="Add color">
          <Plus size={18} />
          <input type="color" aria-label="Add color" onChange={e => add(e.target.value)} />
        </label>
      )}
    </div>
  );
}
