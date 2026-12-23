import hljs from 'highlight.js';
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({
  linkify: true,
  highlight: (code, language) =>
    language && hljs.getLanguage(language)
      ? hljs.highlight(code, { language, ignoreIllegals: true }).value
      : '',
});

/**
 * Lesson Markdown as HTML: the whole lesson if `full`, otherwise only its first paragraph.
 * Raw HTML in the source is escaped (`html: false`).
 */
export function renderLesson(content: string, full: boolean): string {
  const tokens = markdown.parse(content, {});
  if (full) return markdown.renderer.render(tokens, markdown.options, {});
  const start = tokens.findIndex((token) => token.type === 'paragraph_open');
  if (start === -1) return '';
  const end = tokens.findIndex((token, i) => i > start && token.type === 'paragraph_close');
  return markdown.renderer.render(tokens.slice(start, end + 1), markdown.options, {});
}
