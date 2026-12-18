import { useMDXComponents as getThemeComponents } from 'nextra-theme-docs'
import { Callout } from 'nextra/components'
import { LinkCard, LinkCards } from './app/link-cards'

export function useMDXComponents(components) {
  return getThemeComponents({ Callout, LinkCards, LinkCard, ...components })
}
