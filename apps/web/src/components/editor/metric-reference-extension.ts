import { Node, mergeAttributes } from "@tiptap/core";

export interface MetricReferenceOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    metricReference: {
      insertMetricReference: (attrs: { metricCode: string; displayValue: string; displayNameTr: string }) => ReturnType;
    };
  }
}

/**
 * Inline node representing a {{METRIC_CODE}} placeholder.
 * Stored in Tiptap JSON as { type: "metricReference", attrs: { metricCode, displayValue, displayNameTr } }.
 * Rendered as a non-editable chip. Value is resolved at render time — never hardcoded.
 */
export const MetricReferenceExtension = Node.create<MetricReferenceOptions>({
  name: "metricReference",

  group: "inline",
  inline: true,
  atom: true, // non-editable, single unit
  selectable: true,
  draggable: false,

  addOptions() {
    return { HTMLAttributes: {} };
  },

  addAttributes() {
    return {
      metricCode: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-metric-code"),
        renderHTML: (attrs) => ({ "data-metric-code": attrs.metricCode }),
      },
      displayValue: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-display-value"),
        renderHTML: (attrs) => ({ "data-display-value": attrs.displayValue }),
      },
      displayNameTr: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-display-name-tr"),
        renderHTML: (attrs) => ({ "data-display-name-tr": attrs.displayNameTr }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-metric-reference]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-metric-reference": "",
        class:
          "inline-flex items-center gap-1 rounded-md border border-[rgba(59,130,246,0.3)] bg-[rgba(59,130,246,0.08)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-700 select-none cursor-default",
        contenteditable: "false",
      }),
      [
        "span",
        { class: "opacity-50 text-[10px]" },
        "{{",
      ],
      [
        "span",
        {},
        0, // will NOT work for atom — this is just a placeholder; actual rendering is via NodeView
      ],
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.setAttribute("data-metric-reference", "");
      dom.setAttribute("data-metric-code", node.attrs.metricCode ?? "");
      dom.contentEditable = "false";
      dom.className =
        "inline-flex items-center gap-1 rounded-md border border-[rgba(59,130,246,0.3)] bg-[rgba(59,130,246,0.08)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-700 select-none cursor-default align-baseline";

      const codeSpan = document.createElement("span");
      codeSpan.className = "opacity-60 text-[10px]";
      codeSpan.textContent = node.attrs.metricCode ?? "";

      const valueSpan = document.createElement("span");
      valueSpan.className = "text-blue-900";
      valueSpan.textContent = node.attrs.displayValue
        ? `= ${node.attrs.displayValue}`
        : "";

      dom.appendChild(codeSpan);
      if (node.attrs.displayValue) dom.appendChild(valueSpan);

      return { dom };
    };
  },

  addCommands() {
    return {
      insertMetricReference:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },
});
