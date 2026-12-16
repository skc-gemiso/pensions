import { Extension, type Editor } from "@tiptap/react"

const TYPES = ["paragraph", "heading"]
/** globals.css 의 [data-indent] 규칙 개수와 맞춘다 */
const MAX_INDENT = 8

/** 목록 안이면 목록 단계를, 아니면 선택한 문단의 들여쓰기를 한 단계 바꾼다 */
export function changeIndent(editor: Editor, delta: 1 | -1): boolean {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name !== "listItem" && name !== "taskItem") continue
    return delta > 0
      ? editor.chain().focus().sinkListItem(name).run()
      : editor.chain().focus().liftListItem(name).run()
  }
  return editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const { from, to } = state.selection
      let changed = false
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (!TYPES.includes(node.type.name)) return
        const cur: number = node.attrs.indent
        const next = Math.min(MAX_INDENT, Math.max(0, cur + delta))
        if (next === cur) return
        tr.setNodeAttribute(pos, "indent", next)
        changed = true
      })
      return changed
    })
    .run()
}

/** 문단 들여쓰기. 본문 HTML 에 data-indent="1~8" 로 저장하고 모양은 globals.css 가 정한다 */
export const Indent = Extension.create({
  name: "indent",
  // 목록 기본 Tab 처리보다 먼저 받아, 더 들어갈 수 없을 때도 포커스가 밖으로 나가지 않게 한다
  priority: 1000,

  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => Math.min(MAX_INDENT, Math.max(0, Number(el.getAttribute("data-indent")) || 0)),
            renderHTML: ({ indent }) => (indent ? { "data-indent": indent } : {}),
          },
        },
      },
    ]
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        changeIndent(this.editor, 1)
        return true
      },
      "Shift-Tab": () => {
        changeIndent(this.editor, -1)
        return true
      },
      // 들여쓴 문단 맨 앞에서 Backspace 는 윗줄과 합치지 않고 내어쓴다
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection
        if (!empty || $from.parentOffset > 0 || !$from.parent.attrs.indent) return false
        return changeIndent(this.editor, -1)
      },
    }
  },
})
