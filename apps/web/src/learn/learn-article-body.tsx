import ReactMarkdown from "react-markdown";

/**
 * One renderer for the public article page and the admin preview (spec 0069).
 * react-markdown escapes raw HTML by default and no rehype-raw is added, so
 * the preview needs no sanitizer.
 */
export function LearnArticleBody({ markdown }: { markdown: string }) {
  return (
    <div className="learn-article-body flex flex-col gap-three text-text">
      <ReactMarkdown>{markdown}</ReactMarkdown>
    </div>
  );
}
