import { useMemo, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizeUrl, isExternalUrl } from '../../utils/sanitize.jsx';
import './editor.css';

/**
 * Markdown preview that renders [[wiki links]] as clickable elements
 * and #tags as styled badges.
 */
export default function MarkdownPreview({ body = '', onLinkClick }) {
  // Pre-process body to convert [[wiki links]] and #tags to markdown-compatible format
  const processedBody = useMemo(() => {
    if (!body) return '';

    let result = body;

    // Convert [[Title|alias]] to a clickable span (using custom HTML that ReactMarkdown will pass through)
    // We'll handle this in the component renderer instead
    return result;
  }, [body]);

  // Custom renderer for text nodes — transforms [[links]] and #tags
  const renderText = useCallback(({ children }) => {
    if (typeof children !== 'string') return children;

    const parts = [];
    let remaining = children;
    let key = 0;

    while (remaining.length > 0) {
      // Find next [[ or #
      const linkMatch = remaining.match(/\[\[([^\[\]\n]+(?:\[[^\[\]\n]*\][^\[\]\n]*)*)\]\]/);
      const tagMatch = remaining.match(/(?:^|(?<=[\s,;:!?.()\[\]{}]))#([a-zA-Z][a-zA-Z0-9_-]*)/);

      let nextMatch = null;
      let matchType = null;

      if (linkMatch && tagMatch) {
        if (linkMatch.index <= tagMatch.index) {
          nextMatch = linkMatch;
          matchType = 'link';
        } else {
          nextMatch = tagMatch;
          matchType = 'tag';
        }
      } else if (linkMatch) {
        nextMatch = linkMatch;
        matchType = 'link';
      } else if (tagMatch) {
        nextMatch = tagMatch;
        matchType = 'tag';
      }

      if (!nextMatch) {
        parts.push(remaining);
        break;
      }

      // Add text before match
      if (nextMatch.index > 0) {
        parts.push(remaining.substring(0, nextMatch.index));
      }

      if (matchType === 'link') {
        const fullMatch = nextMatch[0];
        const target = nextMatch[1];
        const pipeIndex = target.indexOf('|');
        const title = pipeIndex >= 0 ? target.substring(0, pipeIndex).trim() : target.trim();
        const display = pipeIndex >= 0 ? target.substring(pipeIndex + 1).trim() : target.trim();

        parts.push(
          <button
            key={key++}
            className="wiki-link"
            onClick={() => onLinkClick?.(title)}
            title={`Go to: ${title}`}
          >
            {display}
          </button>
        );
        remaining = remaining.substring(nextMatch.index + fullMatch.length);
      } else {
        const fullMatch = nextMatch[0];
        const tag = nextMatch[1];
        // Include any prefix character that was part of the lookbehind
        const prefixLen = fullMatch.length - tag.length - 1; // -1 for #
        if (prefixLen > 0) {
          parts.push(fullMatch.substring(0, prefixLen));
        }
        parts.push(
          <span key={key++} className="tag-badge">#{tag}</span>
        );
        remaining = remaining.substring(nextMatch.index + fullMatch.length);
      }
    }

    return parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : <>{parts}</>;
  }, [onLinkClick]);

  return (
    <div className="markdown-preview" dir="auto">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => sanitizeUrl(url) || ''}
        components={{
          // Block dangerous schemes (javascript:, data:, vbscript:) & harden external links
          a: ({ href, children, ...props }) => {
            const safeHref = sanitizeUrl(href);
            if (!safeHref) {
              return (
                <span className="blocked-link" title="Unsafe link blocked">
                  {children}
                </span>
              );
            }
            const externalProps = isExternalUrl(safeHref)
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {};
            return (
              <a href={safeHref} {...externalProps} {...props}>
                {children}
              </a>
            );
          },
          img: ({ src, alt, ...props }) => {
            const safeSrc = sanitizeUrl(src);
            if (!safeSrc) {
              return <span className="blocked-image">{alt || '[blocked image]'}</span>;
            }
            return <img src={safeSrc} alt={alt || ''} {...props} />;
          },
          // Override text rendering to handle wiki links and tags
          p: ({ children, ...props }) => (
            <p {...props}>
              {Array.isArray(children)
                ? children.map((child, i) =>
                    typeof child === 'string' ? <TextWithLinks key={i} text={child} onLinkClick={onLinkClick} /> : child
                  )
                : typeof children === 'string'
                  ? <TextWithLinks text={children} onLinkClick={onLinkClick} />
                  : children}
            </p>
          ),
          li: ({ children, ...props }) => (
            <li {...props}>
              {Array.isArray(children)
                ? children.map((child, i) =>
                    typeof child === 'string' ? <TextWithLinks key={i} text={child} onLinkClick={onLinkClick} /> : child
                  )
                : typeof children === 'string'
                  ? <TextWithLinks text={children} onLinkClick={onLinkClick} />
                  : children}
            </li>
          ),
        }}
      >
        {processedBody}
      </ReactMarkdown>
    </div>
  );
}

/**
 * Renders text with [[wiki links]] and #tags replaced by interactive elements.
 */
function TextWithLinks({ text, onLinkClick }) {
  if (!text) return null;

  const parts = [];
  let remaining = text;
  let key = 0;

  while (remaining.length > 0) {
    const linkMatch = remaining.match(/\[\[([^\[\]\n]+(?:\[[^\[\]\n]*\][^\[\]\n]*)*)\]\]/);
    const tagMatch = remaining.match(/(?:^|[\s,;:!?.])#([a-zA-Z][a-zA-Z0-9_-]*)/);

    let nextMatch = null;
    let matchType = null;

    if (linkMatch && tagMatch) {
      nextMatch = linkMatch.index <= tagMatch.index ? linkMatch : tagMatch;
      matchType = linkMatch.index <= tagMatch.index ? 'link' : 'tag';
    } else if (linkMatch) {
      nextMatch = linkMatch;
      matchType = 'link';
    } else if (tagMatch) {
      nextMatch = tagMatch;
      matchType = 'tag';
    }

    if (!nextMatch) {
      parts.push(remaining);
      break;
    }

    if (nextMatch.index > 0) {
      parts.push(remaining.substring(0, nextMatch.index));
    }

    if (matchType === 'link') {
      const target = nextMatch[1];
      const pipeIdx = target.indexOf('|');
      const title = pipeIdx >= 0 ? target.substring(0, pipeIdx).trim() : target.trim();
      const display = pipeIdx >= 0 ? target.substring(pipeIdx + 1).trim() : target.trim();
      parts.push(
        <button key={key++} className="wiki-link" onClick={() => onLinkClick?.(title)} title={`Go to: ${title}`}>
          {display}
        </button>
      );
      remaining = remaining.substring(nextMatch.index + nextMatch[0].length);
    } else {
      const fullMatch = nextMatch[0];
      const tag = nextMatch[1];
      const prefixLen = fullMatch.length - tag.length - 1;
      if (prefixLen > 0) parts.push(fullMatch.substring(0, prefixLen));
      parts.push(<span key={key++} className="tag-badge">#{tag}</span>);
      remaining = remaining.substring(nextMatch.index + fullMatch.length);
    }
  }

  return <>{parts}</>;
}
