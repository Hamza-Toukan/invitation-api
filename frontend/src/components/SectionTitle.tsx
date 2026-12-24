import { createElement, type HTMLAttributes } from 'react';

type Props = HTMLAttributes<HTMLHeadingElement> & {
  text: string;
  as?: 'h1' | 'h2' | 'h3';
};

/** Keep headings readable immediately; the section owns its reveal animation. */
export function SectionTitle({ text, as = 'h2', ...props }: Props) {
  return createElement(as, props, text);
}
