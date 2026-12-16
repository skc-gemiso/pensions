"use client"

import { useEditor, useEditorState, EditorContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Image from "@tiptap/extension-image"
import { TextStyle, Color } from "@tiptap/extension-text-style"
import Highlight from "@tiptap/extension-highlight"
import { TaskList, TaskItem } from "@tiptap/extension-list"
import { useEffect, useState } from "react"
import { Indent, changeIndent } from "./rich-editor-indent"

// 연속 공백을 불러올 때도 유지한다
const PARSE_OPTIONS = { preserveWhitespace: true } as const

const TEXT_COLORS = [["빨강", "#dc2626"], ["주황", "#ea580c"], ["초록", "#16a34a"], ["파랑", "#2563eb"], ["보라", "#9333ea"], ["회색", "#6b7280"]] as const
const HIGHLIGHT_COLORS = [["노랑", "#fef08a"], ["연두", "#bbf7d0"], ["하늘", "#bfdbfe"], ["분홍", "#fbcfe8"]] as const

async function uploadPublicImage(file: File): Promise<string | null> {
  const fd = new FormData()
  fd.append("file", file)
  const res = await fetch("/api/shopping/content-image", { method: "POST", body: fd })
  return (await res.json()).url ?? null
}

interface Props {
  value: string
  onChange: (html: string) => void
  minHeight?: number
  /** 붙여넣은 이미지를 올리고 본문에 넣을 주소를 돌려준다. 실패하면 null. 기본 동작은 공개 버킷에 업로드 */
  uploadImage?: (file: File) => Promise<string | null>
}

export default function RichEditor({ value, onChange, minHeight = 150, uploadImage = uploadPublicImage }: Props) {
  const [panel, setPanel] = useState<"color" | "highlight" | "link" | null>(null)
  const [linkUrl, setLinkUrl] = useState("")
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, defaultProtocol: "https" } }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Indent,
      Image.configure({
        HTMLAttributes: { class: "rich-img" },
        resize: { enabled: true, directions: ["bottom-right"], minWidth: 60, minHeight: 20, alwaysPreserveAspectRatio: true },
      }),
    ],
    content: value,
    parseOptions: PARSE_OPTIONS,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML()
      onChange(html === "<p></p>" ? "" : html)
    },
    editorProps: {
      attributes: {
        class: "rich-editor-body focus:outline-none text-sm text-gray-900 px-3 py-2",
        style: `min-height:${minHeight}px`,
      },
      handlePaste(view, event) {
        const items = Array.from(event.clipboardData?.items ?? [])
        const imageItem = items.find((i) => i.type.startsWith("image/"))
        if (!imageItem) return false

        const file = imageItem.getAsFile()
        if (!file) return false

        uploadImage(file)
          .then((url) => {
            if (!url) return
            const { schema } = view.state
            const node = schema.nodes.image.create({ src: url })
            const tr = view.state.tr.replaceSelectionWith(node)
            view.dispatch(tr)
          })
          .catch(() => {})

        return true
      },
    },
  })

  // 선택 항목 변경 시 에디터 내용 동기화
  useEffect(() => {
    if (!editor) return
    const next = value || ""
    if (editor.getHTML() !== next) {
      editor.commands.setContent(next, { parseOptions: PARSE_OPTIONS })
    }
  }, [editor, value])

  const active = useEditorState({
    editor,
    selector: ({ editor }) => editor && {
      heading: editor.isActive("heading") ? (editor.getAttributes("heading").level as number) : 0,
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      color: editor.getAttributes("textStyle").color as string | undefined,
      highlight: editor.getAttributes("highlight").color as string | undefined,
      link: editor.isActive("link") ? (editor.getAttributes("link").href as string) : undefined,
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      taskList: editor.isActive("taskList"),
    },
  })

  function applyColor(color: string | null) {
    const chain = editor?.chain().focus()
    if (panel === "color") (color ? chain?.setColor(color) : chain?.unsetColor())?.run()
    else (color ? chain?.setHighlight({ color }) : chain?.unsetHighlight())?.run()
    setPanel(null)
  }

  function toggleLinkPanel() {
    setLinkUrl(active?.link ?? "")
    setPanel(panel === "link" ? null : "link")
  }

  function applyLink(input: string) {
    if (!editor) return
    setPanel(null)
    const url = input.trim()
    const chain = editor.chain().focus()
    if (!url) {
      chain.extendMarkRange("link").unsetLink().run()
      return
    }
    const href = /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : `https://${url}`
    // 선택한 글자도 기존 링크도 없으면 주소 자체를 본문에 넣는다
    if (editor.state.selection.empty && active?.link === undefined) {
      chain.insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href } }] }).run()
    } else {
      chain.extendMarkRange("link").setLink({ href }).run()
    }
  }

  return (
    <div className="border-2 border-gray-300 rounded-lg overflow-hidden focus-within:border-blue-400 bg-white">
      {/* 툴바 */}
      <div className="flex flex-wrap gap-0.5 px-2 py-1.5 border-b border-gray-200 bg-gray-50">
        {([1, 2, 3] as const).map((level) => (
          <ToolBtn key={level} active={active?.heading === level} onClick={() => editor?.chain().focus().toggleHeading({ level }).run()} title={`제목 ${level}`}>
            H{level}
          </ToolBtn>
        ))}
        <Divider />
        <ToolBtn active={active?.bold} onClick={() => editor?.chain().focus().toggleBold().run()} title="굵게 (Ctrl+B)">
          <strong>B</strong>
        </ToolBtn>
        <ToolBtn active={active?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()} title="기울임 (Ctrl+I)">
          <em>I</em>
        </ToolBtn>
        <ToolBtn active={active?.underline} onClick={() => editor?.chain().focus().toggleUnderline().run()} title="밑줄 (Ctrl+U)">
          <u>U</u>
        </ToolBtn>
        <ToolBtn active={active?.strike} onClick={() => editor?.chain().focus().toggleStrike().run()} title="취소선">
          <s>S</s>
        </ToolBtn>
        <ToolBtn active={panel === "color" || !!active?.color} onClick={() => setPanel(panel === "color" ? null : "color")} title="글자색">
          <span className="border-b-2 leading-none" style={{ borderColor: active?.color || "#dc2626" }}>가</span>
        </ToolBtn>
        <ToolBtn active={panel === "highlight" || !!active?.highlight} onClick={() => setPanel(panel === "highlight" ? null : "highlight")} title="형광펜">
          <span className="px-0.5 text-gray-900" style={{ backgroundColor: active?.highlight || "#fef08a" }}>가</span>
        </ToolBtn>
        <ToolBtn active={panel === "link" || active?.link !== undefined} onClick={toggleLinkPanel} title="링크">
          🔗
        </ToolBtn>
        <Divider />
        <ToolBtn active={active?.bulletList} onClick={() => editor?.chain().focus().toggleBulletList().run()} title="글머리 기호">
          ≡
        </ToolBtn>
        <ToolBtn active={active?.orderedList} onClick={() => editor?.chain().focus().toggleOrderedList().run()} title="번호 목록">
          1.
        </ToolBtn>
        <ToolBtn active={active?.taskList} onClick={() => editor?.chain().focus().toggleTaskList().run()} title="체크리스트">
          ☑
        </ToolBtn>
        <ToolBtn onClick={() => editor && changeIndent(editor, -1)} title="내어쓰기 (Shift+Tab)">
          ⇤
        </ToolBtn>
        <ToolBtn onClick={() => editor && changeIndent(editor, 1)} title="들여쓰기 (Tab)">
          ⇥
        </ToolBtn>
        <Divider />
        <ToolBtn onClick={() => editor?.chain().focus().undo().run()} title="실행 취소 (Ctrl+Z)">
          ↩
        </ToolBtn>
        <ToolBtn onClick={() => editor?.chain().focus().redo().run()} title="다시 실행 (Ctrl+Y)">
          ↪
        </ToolBtn>
      </div>

      {/* 글자색·형광펜·링크 입력 줄 */}
      {(panel === "color" || panel === "highlight") && (
        <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-gray-200 bg-gray-50">
          {(panel === "color" ? TEXT_COLORS : HIGHLIGHT_COLORS).map(([name, color]) => (
            <button key={color} type="button" title={name} aria-label={name} onClick={() => applyColor(color)}
              className="w-5 h-5 rounded-full border border-gray-300 hover:scale-110 transition-transform" style={{ backgroundColor: color }} />
          ))}
          <button type="button" onClick={() => applyColor(null)} className="ml-1 text-xs text-gray-500 hover:text-gray-800">지우기</button>
        </div>
      )}
      {panel === "link" && (
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-200 bg-gray-50 text-xs">
          <input
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === "Enter") { e.preventDefault(); applyLink(linkUrl) }
              if (e.key === "Escape") { e.stopPropagation(); setPanel(null) }
            }}
            placeholder="https://"
            className="flex-1 min-w-0 px-2 py-1 border border-gray-300 rounded bg-white text-gray-900 focus:outline-none focus:border-blue-400"
          />
          <button type="button" onClick={() => applyLink(linkUrl)} className="text-blue-600 hover:text-blue-800">적용</button>
          {active?.link !== undefined && (
            <button type="button" onClick={() => applyLink("")} className="text-gray-500 hover:text-gray-800">링크 해제</button>
          )}
        </div>
      )}

      <EditorContent editor={editor} />

      <p className="px-3 pb-1.5 text-[10px] text-gray-400">이미지는 Ctrl+V로 붙여넣기, 클릭 후 오른쪽 아래 모서리를 끌어 크기 조절 · 들여쓰기 Tab / 내어쓰기 Shift+Tab</p>
    </div>
  )
}

function Divider() {
  return <div className="w-px bg-gray-200 mx-1" />
}

function ToolBtn({
  children,
  active,
  onClick,
  title,
}: {
  children: React.ReactNode
  active?: boolean
  onClick: () => void
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`w-7 h-7 text-xs rounded flex items-center justify-center transition-colors ${
        active ? "bg-blue-100 text-blue-600" : "text-gray-500 hover:bg-gray-200"
      }`}
    >
      {children}
    </button>
  )
}
