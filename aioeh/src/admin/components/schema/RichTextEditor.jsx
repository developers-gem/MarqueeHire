'use client';
import { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { Bold, Italic, Heading2, Heading3, List, ListOrdered, Quote, Link2, Undo2, Redo2, Unlink } from 'lucide-react';
import { cn } from '../ui/index.jsx';

/** Rich text limited to the tags the API sanitiser allows (headings, lists, quotes, bold/italic, links). */
export function RichTextEditor({ id, value, onChange, invalid }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, code: false, codeBlock: false, horizontalRule: false, strike: false, link: false, underline: false }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ['mailto', 'tel'], HTMLAttributes: { rel: null, target: null } }),
    ],
    content: value || '',
    editorProps: { attributes: { class: 'prose-editor', id, role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
    immediatelyRender: false,
  });
  useEffect(() => {
    if (editor && !editor.isFocused && value !== editor.getHTML() && !(editor.isEmpty && !value)) editor.commands.setContent(value || '', { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return <div className="input min-h-40" />;
  const B = ({ on, active, label, children, disabled }) => (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={on} disabled={disabled} aria-label={label} aria-pressed={active} title={label}
      className={cn('grid h-8 w-8 place-items-center rounded transition disabled:opacity-30', active ? 'bg-brand-100 text-brand-800' : 'text-slate-600 hover:bg-slate-100')}>{children}</button>
  );
  const setLink = () => {
    const prev = editor.getAttributes('link').href || '';
    const url = window.prompt('Link URL (e.g. /contact-us/ or https://…)', prev);
    if (url === null) return;
    if (!url) return editor.chain().focus().unsetLink().run();
    if (!/^(\/|https?:\/\/|mailto:|tel:)/.test(url)) return window.alert('Links must start with /, https://, mailto: or tel:');
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };
  return (
    <div className={cn('overflow-hidden rounded-lg border bg-white focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100', invalid ? 'border-red-500' : 'border-slate-300')}>
      <div className="flex flex-wrap gap-0.5 border-b border-slate-200 bg-slate-50 p-1" role="toolbar" aria-label="Formatting">
        <B label="Bold" active={editor.isActive('bold')} on={() => editor.chain().focus().toggleBold().run()}><Bold size={15} /></B>
        <B label="Italic" active={editor.isActive('italic')} on={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} /></B>
        <B label="Heading" active={editor.isActive('heading', { level: 2 })} on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={15} /></B>
        <B label="Subheading" active={editor.isActive('heading', { level: 3 })} on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={15} /></B>
        <B label="Bullet list" active={editor.isActive('bulletList')} on={() => editor.chain().focus().toggleBulletList().run()}><List size={15} /></B>
        <B label="Numbered list" active={editor.isActive('orderedList')} on={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15} /></B>
        <B label="Quote" active={editor.isActive('blockquote')} on={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={15} /></B>
        <B label="Link" active={editor.isActive('link')} on={setLink}><Link2 size={15} /></B>
        <B label="Remove link" disabled={!editor.isActive('link')} on={() => editor.chain().focus().unsetLink().run()}><Unlink size={15} /></B>
        <span className="mx-1 w-px bg-slate-200" />
        <B label="Undo" disabled={!editor.can().undo()} on={() => editor.chain().focus().undo().run()}><Undo2 size={15} /></B>
        <B label="Redo" disabled={!editor.can().redo()} on={() => editor.chain().focus().redo().run()}><Redo2 size={15} /></B>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
