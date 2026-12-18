import { generateStaticParamsFor, importPage } from 'nextra/pages'
import { useMDXComponents as getMDXComponents } from '../../mdx-components'
import { Landing } from '../landing'
import { basePath } from '../../site/config.mjs'

export const generateStaticParams = generateStaticParamsFor('mdxPath')

export async function generateMetadata(props) {
  const params = await props.params
  const { metadata } = await importPage(params.mdxPath)
  const urlPath = params.mdxPath?.join('/') ?? ''
  const markdownUrl = `${basePath}/${urlPath ? `${urlPath}.md` : 'index.md'}`
  return { ...metadata, alternates: { types: { 'text/markdown': markdownUrl } } }
}

const Wrapper = getMDXComponents().wrapper

export default async function Page(props) {
  const params = await props.params
  const { default: MDXContent, toc, metadata, sourceCode } = await importPage(params.mdxPath)
  const isOverview = !params.mdxPath?.length
  return (
    <Wrapper toc={toc} metadata={metadata} sourceCode={sourceCode}>
      {isOverview ? <Landing /> : null}
      <MDXContent {...props} params={params} />
    </Wrapper>
  )
}
