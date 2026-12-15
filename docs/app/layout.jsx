import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { DM_Mono, Figtree, Young_Serif } from 'next/font/google'
import { Head, Search } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import './theme.css'
import { basePath, repositoryUrl, siteDescription, siteTitle } from '../site/config.mjs'

const bodyFont = Figtree({ subsets: ['latin'], variable: '--font-body', display: 'swap' })
const displayFont = Young_Serif({ subsets: ['latin'], weight: '400', variable: '--font-display', display: 'swap' })
const monoFont = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' })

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
const footer = <Footer>Squirrel contributors {new Date().getFullYear()}</Footer>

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
          hue: { light: 174, dark: 170 },
          saturation: { light: 85, dark: 80 },
          lightness: { light: 33, dark: 60 }
        }}
        backgroundColor={{ light: '#f8fbf9', dark: '#0a1412' }}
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
