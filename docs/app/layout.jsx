import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from 'next/font/google'
import { Head, Search } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import './theme.css'
import { basePath, repositoryUrl, siteDescription, siteTitle } from '../site/config.mjs'

const bodyFont = Instrument_Sans({ subsets: ['latin'], variable: '--font-body', display: 'swap' })
const displayFont = Bricolage_Grotesque({ subsets: ['latin'], axes: ['opsz'], variable: '--font-display', display: 'swap' })
const monoFont = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata = {
  title: {
    default: siteTitle,
    template: `%s - ${siteTitle}`
  },
  description: siteDescription
}

const navbar = (
  <Navbar
    logo={
      <span className="sq-brand">
        <img src={`${basePath}/squirrel.png`} alt="" width={28} height={28} />
        <b>{siteTitle}</b>
      </span>
    }
    projectLink={repositoryUrl}
  />
)
const footer = (
  <Footer>
    <span className="sq-footer">
      <span>Squirrel contributors {new Date().getFullYear()}</span>
      <a href={`${basePath}/llms.txt`}>llms.txt</a>
      <a href={`${basePath}/llms-full.txt`}>llms-full.txt</a>
    </span>
  </Footer>
)

export default async function RootLayout({ children }) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${bodyFont.variable} ${displayFont.variable} ${monoFont.variable}`}
    >
      <Head
        color={{
          hue: { light: 174, dark: 262 },
          saturation: { light: 100, dark: 100 },
          lightness: { light: 21, dark: 80 }
        }}
        backgroundColor={{ light: '#ffffff', dark: '#09060f' }}
      />
      <body>
        <Layout
          navbar={navbar}
          footer={footer}
          pageMap={await getPageMap()}
          search={<Search placeholder="Search documentation" />}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
