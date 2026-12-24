'use client';

import React, { type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useLookup } from './LookupContext';

interface MarkdownContentProps {
  content: string;
  compact?: boolean;
}

const WORD_TOKEN_RE = /^([^A-Za-z0-9]*)([A-Za-z][A-Za-z0-9'-]*)([^A-Za-z0-9]*)$/;

function extractPlainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join('');
  if (React.isValidElement<{ children?: ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return '';
}

function renderTappableChildren(
  children: ReactNode,
  contextText: string,
  lookupWord: (word: string, context?: string) => void
): ReactNode {
  return React.Children.map(children, (child, childIdx) => {
    if (typeof child !== 'string') {
      return child;
    }

    const tokens = child.split(/(\s+)/);
    return tokens.map((token, tokIdx) => {
      if (!token || /^\s+$/.test(token)) {
        return token;
      }
      const match = token.match(WORD_TOKEN_RE);
      if (!match) {
        return token;
      }
      const [, leading, word, trailing] = match;
      return (
        <React.Fragment key={`${childIdx}-${tokIdx}`}>
          {leading}
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              lookupWord(word, contextText);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                lookupWord(word, contextText);
              }
            }}
            className="cursor-pointer rounded-[3px] border-b border-dotted border-amber-400/55 transition hover:bg-amber-400/15 active:bg-amber-400/25"
          >
            {word}
          </span>
          {trailing}
        </React.Fragment>
      );
    });
  });
}

export function MarkdownContent({
  content,
  compact = false,
}: MarkdownContentProps) {
  const { enabled: lookupEnabled, lookupWord } = useLookup();

  const wrap = (children: ReactNode): ReactNode => {
    if (!lookupEnabled) return children;
    const contextText = extractPlainText(children).trim();
    return renderTappableChildren(children, contextText, lookupWord);
  };

  return (
    <div
      className={`space-y-3 text-slate-200 ${
        compact ? 'text-[14px] leading-relaxed' : 'text-[15px] leading-7'
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="pt-1 text-lg font-semibold tracking-tight text-slate-100">
              {wrap(children)}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="pt-2 text-base font-semibold tracking-tight text-slate-100">
              {wrap(children)}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="pt-1 text-sm font-semibold text-amber-300">
              {wrap(children)}
            </h3>
          ),
          p: ({ children }) => <p className="text-slate-200">{wrap(children)}</p>,
          ul: ({ children }) => (
            <ul className="list-disc space-y-1.5 pl-5 text-slate-200 marker:text-amber-400/70">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1.5 pl-5 text-slate-200 marker:text-amber-400/80">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-0.5">{wrap(children)}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-slate-50">
              {wrap(children)}
            </strong>
          ),
          em: ({ children }) => (
            <em className="italic text-slate-300">{wrap(children)}</em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="rounded-r-xl border-l-2 border-amber-400/60 bg-amber-500/[0.06] px-4 py-2.5 text-sm italic text-slate-300">
              {children}
            </blockquote>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className?.includes('language-'));
            if (isBlock) {
              return (
                <code className="block font-mono text-[12.5px] leading-relaxed text-slate-100">
                  {children}
                </code>
              );
            }
            return (
              <code className="rounded-md border border-white/[0.08] bg-[#0B0F17] px-1.5 py-0.5 font-mono text-[12.5px] text-amber-200">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0B0F17] p-3.5 text-left">
              {children}
            </pre>
          ),
          hr: () => <hr className="border-white/[0.08]" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
